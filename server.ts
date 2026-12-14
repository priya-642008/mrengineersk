import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import type { BookingStatus, ServiceDivision } from './src/types/domain.ts';
import {
  createRateLimiter,
  generateAntiSpamChallenge,
  getClientIp,
  isValidBookingDate,
  isValidIndianMobile,
  MAX_REVIEW_IMAGE_BYTES,
  sanitizeText,
  securityHeadersMiddleware,
  validateStrongPassword,
  verifyAdminSessionToken,
  verifyAntiSpamSubmission,
  verifyImageMagicBytes,
  issueAdminSessionToken,
  type AdminTokenPayload,
} from './server/security.ts';
import {
  adminAddBlockedDate,
  adminListAuditLogs,
  adminListBookings,
  adminListReviews,
  adminListSlotsAndBlocks,
  adminRemoveBlockedDate,
  adminToggleLocalMfa,
  adminUpdateBookingStatus,
  adminUpdateReview,
  adminUpdateSlot,
  adminUpdateWarrantySettings,
  adminUpsertCategory,
  adminUpsertService,
  authenticateOwnerAdmin,
  claimInitialOwnerAdmin,
  createBooking,
  createCustomerReview,
  getAdminBootstrapState,
  getApprovedReviews,
  getPrivateReviewPhotoStream,
  getPublicCatalog,
  getSlotAvailabilityForDate,
  getSystemHealth,
  logAdminAction,
} from './server/store.ts';

interface AuthenticatedRequest extends Request {
  admin?: AdminTokenPayload;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_REVIEW_IMAGE_BYTES,
    files: 1,
  },
});

const bookingRateLimiter = createRateLimiter({
  keyPrefix: 'booking',
  windowMs: 15 * 60 * 1000,
  maxRequests: 6,
  blockDurationMs: 10 * 60 * 1000,
});

const reviewRateLimiter = createRateLimiter({
  keyPrefix: 'review',
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  blockDurationMs: 10 * 60 * 1000,
});

const adminLoginRateLimiter = createRateLimiter({
  keyPrefix: 'admin_login',
  windowMs: 15 * 60 * 1000,
  maxRequests: 8,
  blockDurationMs: 15 * 60 * 1000,
});

function requireOwnerAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const token = bearerToken || queryToken;

  if (!token) {
    res.status(401).json({ error: 'Owner administrator sign-in required.' });
    return;
  }

  const verified = verifyAdminSessionToken(token);
  if (!verified || verified.role !== 'owner') {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  req.admin = verified;
  next();
}

function containsProhibitedPricing(text: string): boolean {
  return /(₹|rs\.?\s*\d|\$\s*\d|\binr\b|\bprice\b|\bfee\b|\bcharge\b)/i.test(text);
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '64kb' }));

  // ---------------------------------------------------------------------------
  // Public Health, Anti-Spam Challenge, Catalog & Slot Availability
  // ---------------------------------------------------------------------------

  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      const health = await getSystemHealth();
      res.json(health);
    } catch {
      res.status(500).json({ ok: false, message: 'Health check error.' });
    }
  });

  app.get('/api/challenge', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(generateAntiSpamChallenge());
  });

  app.get('/api/catalog', async (_req: Request, res: Response) => {
    try {
      const catalog = await getPublicCatalog(false);
      res.json(catalog);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load catalog.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/slots', async (req: Request, res: Response) => {
    const dateStr = sanitizeText(req.query.date, 12);
    if (!isValidBookingDate(dateStr)) {
      res.status(400).json({
        error: 'Please select a valid appointment date within the next 30 days.',
      });
      return;
    }
    try {
      const slots = await getSlotAvailabilityForDate(dateStr);
      res.json({ date: dateStr, slots });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to check slot availability.';
      res.status(500).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // Public Booking Submission (COD Only, Rate-Limited, Anti-Spam Protected)
  // ---------------------------------------------------------------------------

  app.post('/api/bookings', bookingRateLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const ip = getClientIp(req);

    const spamCheck = await verifyAntiSpamSubmission({
      challengeToken: typeof body.challenge_token === 'string' ? body.challenge_token : undefined,
      challengeAnswer: typeof body.challenge_answer === 'string' ? body.challenge_answer : undefined,
      honeypot: typeof body.website === 'string' ? body.website : undefined,
      turnstileToken: typeof body.turnstile_token === 'string' ? body.turnstile_token : undefined,
      remoteIp: ip,
    });
    if (!spamCheck.ok) {
      res.status(400).json({ error: spamCheck.error });
      return;
    }

    const customerName = sanitizeText(body.customer_name, 100);
    const phone = sanitizeText(body.phone, 15).replace(/\D/g, '');
    const address = sanitizeText(body.address, 400);
    const categoryId = sanitizeText(body.category_id, 64);
    const serviceId = sanitizeText(body.service_id, 64);
    const appointmentDate = sanitizeText(body.appointment_date, 12);
    const slotId = sanitizeText(body.slot_id, 64);
    const notes = sanitizeText(body.notes, 240);

    if (customerName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (minimum 2 characters).' });
      return;
    }
    if (!isValidIndianMobile(phone)) {
      res.status(400).json({
        error: 'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
      });
      return;
    }
    if (address.length < 10) {
      res.status(400).json({
        error: 'Please enter your complete doorstep address in Tiruppur (house/flat, street, landmark).',
      });
      return;
    }
    if (!categoryId || !serviceId) {
      res.status(400).json({ error: 'Please select both a service category and a specific service.' });
      return;
    }
    if (!isValidBookingDate(appointmentDate)) {
      res.status(400).json({ error: 'Selected appointment date is out of the booking window.' });
      return;
    }
    if (!slotId) {
      res.status(400).json({ error: 'Please choose an available appointment time slot.' });
      return;
    }

    try {
      const confirmation = await createBooking({
        customer_name: customerName,
        phone,
        address,
        category_id: categoryId,
        service_id: serviceId,
        appointment_date: appointmentDate,
        slot_id: slotId,
        notes: notes || undefined,
      });
      res.status(201).json({
        message: 'Your MR ENGINEER doorstep service booking is confirmed (Cash on Delivery).',
        booking: confirmation,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to submit booking.';
      res.status(400).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // Public Customer Reviews (Approved Only) & Moderated Submission + Upload
  // ---------------------------------------------------------------------------

  app.get('/api/reviews', async (_req: Request, res: Response) => {
    try {
      const reviews = await getApprovedReviews();
      res.json({ reviews });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load customer reviews.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/reviews/photo/:reviewId', async (req: Request, res: Response) => {
    const reviewId = sanitizeText(req.params.reviewId, 64);
    try {
      const file = await getPrivateReviewPhotoStream(reviewId, true);
      if (!file) {
        res.status(404).send('Not found');
        return;
      }
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(file.buffer);
    } catch {
      res.status(404).send('Not found');
    }
  });

  app.post(
    '/api/reviews',
    reviewRateLimiter,
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('photo')(req, res, (err: unknown) => {
        if (err) {
          const msg =
            err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
              ? 'Photo must be 3 MB or smaller.'
              : 'Invalid file upload.';
          res.status(400).json({ error: msg });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const ip = getClientIp(req);

      const spamCheck = await verifyAntiSpamSubmission({
        challengeToken: typeof body.challenge_token === 'string' ? body.challenge_token : undefined,
        challengeAnswer:
          typeof body.challenge_answer === 'string' ? body.challenge_answer : undefined,
        honeypot: typeof body.website === 'string' ? body.website : undefined,
        turnstileToken:
          typeof body.turnstile_token === 'string' ? body.turnstile_token : undefined,
        remoteIp: ip,
      });
      if (!spamCheck.ok) {
        res.status(400).json({ error: spamCheck.error });
        return;
      }

      const displayName = sanitizeText(body.display_name, 80);
      const locality = sanitizeText(body.locality, 80) || 'Tiruppur';
      const divisionRaw = sanitizeText(body.division, 20);
      const division: ServiceDivision | null =
        divisionRaw === 'mobile_care' || divisionRaw === 'home_care' ? divisionRaw : null;
      const serviceName = sanitizeText(body.service_name, 100) || null;
      const rating = Number.parseInt(String(body.rating || ''), 10);
      const feedback = sanitizeText(body.feedback, 1000);
      const consentGiven =
        body.consent_given === true ||
        body.consent_given === 'true' ||
        body.consent_given === 'on';

      if (displayName.length < 2) {
        res.status(400).json({ error: 'Please provide your display name (minimum 2 characters).' });
        return;
      }
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        res.status(400).json({ error: 'Please select a star rating from 1 to 5.' });
        return;
      }
      if (feedback.length < 10) {
        res.status(400).json({ error: 'Please write at least 10 characters of feedback.' });
        return;
      }
      if (!consentGiven) {
        res.status(400).json({
          error: 'Customer consent is required before submitting feedback and optional photos for review.',
        });
        return;
      }

      let verifiedPhoto:
        | {
            buffer: Buffer;
            mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
            extension: 'jpg' | 'png' | 'webp';
          }
        | undefined;

      if (req.file) {
        const check = verifyImageMagicBytes(req.file.buffer, req.file.mimetype);
        if (!check.valid || !check.mimeType || !check.extension) {
          res.status(400).json({ error: check.error || 'Unsupported photo file.' });
          return;
        }
        verifiedPhoto = {
          buffer: req.file.buffer,
          mimeType: check.mimeType,
          extension: check.extension,
        };
      }

      try {
        await createCustomerReview({
          display_name: displayName,
          locality,
          division,
          service_name: serviceName,
          rating,
          feedback,
          consent_given: consentGiven,
          photo: verifiedPhoto,
        });
        res.status(201).json({
          message:
            'Thank you for your feedback! Your review has been received and will appear publicly after MR ENGINEER owner approval.',
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to save review.';
        res.status(400).json({ error: message });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Owner-Only Admin Bootstrap & Authentication (No Public Admin Registration)
  // ---------------------------------------------------------------------------

  app.get('/api/admin/bootstrap-status', async (_req: Request, res: Response) => {
    try {
      const state = await getAdminBootstrapState();
      res.json(state);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to check admin setup state.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/admin/bootstrap-claim', adminLoginRateLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const email = sanitizeText(body.email, 120).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const enableMfa = Boolean(body.enable_mfa);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid owner email address.' });
      return;
    }
    const pwCheck = validateStrongPassword(password);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }

    try {
      const claimed = await claimInitialOwnerAdmin({ email, password, enableMfa });
      res.status(201).json({
        message: 'Owner administrator account claimed and locked.',
        ...claimed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to claim owner account.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/admin/login', adminLoginRateLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const email = sanitizeText(body.email, 120).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const totpCode = sanitizeText(body.totp_code, 10);
    const ip = getClientIp(req);

    if (!email || !password) {
      res.status(400).json({ error: 'Owner email and password are required.' });
      return;
    }

    try {
      const result = await authenticateOwnerAdmin({
        email,
        password,
        totpCode: totpCode || undefined,
      });
      if (!result.ok || !result.email) {
        res.status(result.mfaRequired ? 403 : 401).json({
          error: result.error || 'Authentication failed.',
          mfaRequired: Boolean(result.mfaRequired),
        });
        return;
      }

      const token = issueAdminSessionToken({
        email: result.email,
        role: 'owner',
        mode: result.mode,
        mfaVerified: result.mfaVerified,
        supabaseUserId: result.supabaseUserId,
      });

      await logAdminAction({
        adminEmail: result.email,
        action: 'OWNER_LOGIN',
        targetType: 'session',
        details: { mode: result.mode, mfa_verified: result.mfaVerified },
        ipAddress: ip,
      });

      res.json({
        token,
        admin: {
          email: result.email,
          role: 'owner',
          mode: result.mode,
          mfaVerified: result.mfaVerified,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in failed.';
      res.status(500).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // Protected Owner Admin API Routes
  // ---------------------------------------------------------------------------

  app.get('/api/admin/me', requireOwnerAdmin, (req: AuthenticatedRequest, res: Response) => {
    res.json({ admin: req.admin });
  });

  app.get('/api/admin/bookings', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const search = sanitizeText(req.query.search, 40);
    try {
      const bookings = await adminListBookings(search || undefined);
      res.json({ bookings });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load bookings.';
      res.status(500).json({ error: message });
    }
  });

  app.patch(
    '/api/admin/bookings/:id/status',
    requireOwnerAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const id = sanitizeText(req.params.id, 64);
      const status = sanitizeText(req.body?.status, 24) as BookingStatus;
      const validStatuses: BookingStatus[] = [
        'pending',
        'confirmed',
        'in_progress',
        'completed',
        'cancelled',
      ];
      if (!validStatuses.includes(status)) {
        res.status(400).json({ error: 'Invalid booking status.' });
        return;
      }
      try {
        const updated = await adminUpdateBookingStatus(id, status);
        await logAdminAction({
          adminEmail: req.admin!.email,
          action: 'BOOKING_STATUS_UPDATED',
          targetType: 'booking',
          targetId: updated.booking_code,
          details: { status },
          ipAddress: getClientIp(req),
        });
        res.json({ booking: updated });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update booking.';
        res.status(400).json({ error: message });
      }
    }
  );

  app.get('/api/admin/catalog', requireOwnerAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const catalog = await getPublicCatalog(true);
      res.json(catalog);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load catalog.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/admin/categories', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const division = sanitizeText(body.division, 20) as ServiceDivision;
    const name = sanitizeText(body.name, 80);
    const description = sanitizeText(body.description, 400);
    const sortOrder = Number.parseInt(String(body.sort_order ?? 0), 10) || 0;
    const isActive = body.is_active !== false;

    if (division !== 'mobile_care' && division !== 'home_care') {
      res.status(400).json({ error: 'Invalid division.' });
      return;
    }
    if (name.length < 2 || description.length < 5) {
      res.status(400).json({ error: 'Category name and description are required.' });
      return;
    }
    if (containsProhibitedPricing(`${name} ${description}`)) {
      res.status(400).json({ error: 'Pricing or currency symbols are prohibited by MR ENGINEER policy.' });
      return;
    }

    try {
      const category = await adminUpsertCategory({
        division,
        name,
        description,
        sort_order: sortOrder,
        is_active: isActive,
      });
      await logAdminAction({
        adminEmail: req.admin!.email,
        action: 'CATEGORY_CREATED',
        targetType: 'service_category',
        targetId: category.id,
        details: { name: category.name, division: category.division },
        ipAddress: getClientIp(req),
      });
      res.status(201).json({ category });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create category.' });
    }
  });

  app.put('/api/admin/categories/:id', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = sanitizeText(req.params.id, 64);
    const body = (req.body || {}) as Record<string, unknown>;
    const division = sanitizeText(body.division, 20) as ServiceDivision;
    const name = sanitizeText(body.name, 80);
    const description = sanitizeText(body.description, 400);
    const sortOrder = Number.parseInt(String(body.sort_order ?? 0), 10) || 0;
    const isActive = body.is_active !== false;

    if (division !== 'mobile_care' && division !== 'home_care') {
      res.status(400).json({ error: 'Invalid division.' });
      return;
    }
    if (containsProhibitedPricing(`${name} ${description}`)) {
      res.status(400).json({ error: 'Pricing or currency symbols are prohibited by MR ENGINEER policy.' });
      return;
    }

    try {
      const category = await adminUpsertCategory({
        id,
        division,
        name,
        description,
        sort_order: sortOrder,
        is_active: isActive,
      });
      await logAdminAction({
        adminEmail: req.admin!.email,
        action: 'CATEGORY_UPDATED',
        targetType: 'service_category',
        targetId: id,
        details: { name: category.name, is_active: category.is_active },
        ipAddress: getClientIp(req),
      });
      res.json({ category });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update category.' });
    }
  });

  app.post('/api/admin/services', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const categoryId = sanitizeText(body.category_id, 64);
    const name = sanitizeText(body.name, 100);
    const shortDescription = sanitizeText(body.short_description, 600);
    const includesRaw = Array.isArray(body.includes) ? body.includes : [];
    const includes = includesRaw.map((i) => sanitizeText(i, 160)).filter(Boolean);
    const warrantyDuration = sanitizeText(body.warranty_duration, 120);
    const warrantyCoverage = sanitizeText(body.warranty_coverage, 300);
    const warrantyConditions = sanitizeText(body.warranty_conditions, 300);
    const imageKey = sanitizeText(body.image_key, 40) || null;
    const sortOrder = Number.parseInt(String(body.sort_order ?? 0), 10) || 0;
    const isActive = body.is_active !== false;

    if (!categoryId || name.length < 2 || shortDescription.length < 10) {
      res.status(400).json({ error: 'Category, service name, and description are required.' });
      return;
    }
    if (!warrantyDuration || !warrantyCoverage || !warrantyConditions) {
      res.status(400).json({
        error: 'Warranty duration, coverage, and conditions are required for every service.',
      });
      return;
    }
    if (
      containsProhibitedPricing(
        `${name} ${shortDescription} ${includes.join(' ')} ${warrantyDuration} ${warrantyCoverage}`
      )
    ) {
      res.status(400).json({ error: 'Pricing or currency symbols are prohibited by MR ENGINEER policy.' });
      return;
    }

    try {
      const service = await adminUpsertService({
        category_id: categoryId,
        name,
        short_description: shortDescription,
        includes,
        warranty_duration: warrantyDuration,
        warranty_coverage: warrantyCoverage,
        warranty_conditions: warrantyConditions,
        image_key: imageKey,
        sort_order: sortOrder,
        is_active: isActive,
      });
      await logAdminAction({
        adminEmail: req.admin!.email,
        action: 'SERVICE_CREATED',
        targetType: 'service',
        targetId: service.id,
        details: { name: service.name },
        ipAddress: getClientIp(req),
      });
      res.status(201).json({ service });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create service.' });
    }
  });

  app.put('/api/admin/services/:id', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = sanitizeText(req.params.id, 64);
    const body = (req.body || {}) as Record<string, unknown>;
    const categoryId = sanitizeText(body.category_id, 64);
    const name = sanitizeText(body.name, 100);
    const shortDescription = sanitizeText(body.short_description, 600);
    const includesRaw = Array.isArray(body.includes) ? body.includes : [];
    const includes = includesRaw.map((i) => sanitizeText(i, 160)).filter(Boolean);
    const warrantyDuration = sanitizeText(body.warranty_duration, 120);
    const warrantyCoverage = sanitizeText(body.warranty_coverage, 300);
    const warrantyConditions = sanitizeText(body.warranty_conditions, 300);
    const imageKey = sanitizeText(body.image_key, 40) || null;
    const sortOrder = Number.parseInt(String(body.sort_order ?? 0), 10) || 0;
    const isActive = body.is_active !== false;

    if (!categoryId || name.length < 2 || shortDescription.length < 10) {
      res.status(400).json({ error: 'Category, service name, and description are required.' });
      return;
    }
    if (!warrantyDuration || !warrantyCoverage || !warrantyConditions) {
      res.status(400).json({
        error: 'Warranty duration, coverage, and conditions are required for every service.',
      });
      return;
    }
    if (
      containsProhibitedPricing(
        `${name} ${shortDescription} ${includes.join(' ')} ${warrantyDuration} ${warrantyCoverage}`
      )
    ) {
      res.status(400).json({ error: 'Pricing or currency symbols are prohibited by MR ENGINEER policy.' });
      return;
    }

    try {
      const service = await adminUpsertService({
        id,
        category_id: categoryId,
        name,
        short_description: shortDescription,
        includes,
        warranty_duration: warrantyDuration,
        warranty_coverage: warrantyCoverage,
        warranty_conditions: warrantyConditions,
        image_key: imageKey,
        sort_order: sortOrder,
        is_active: isActive,
      });
      await logAdminAction({
        adminEmail: req.admin!.email,
        action: 'SERVICE_UPDATED',
        targetType: 'service',
        targetId: id,
        details: { name: service.name, is_active: service.is_active },
        ipAddress: getClientIp(req),
      });
      res.json({ service });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update service.' });
    }
  });

  app.put('/api/admin/warranty', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const headline = sanitizeText(body.headline, 120);
    const summary = sanitizeText(body.summary, 500);
    const generalTerms = sanitizeText(body.general_terms, 800);
    const claimProcess = sanitizeText(body.claim_process, 500);

    if (!headline || !summary || !generalTerms || !claimProcess) {
      res.status(400).json({ error: 'All global warranty policy fields are required.' });
      return;
    }
    try {
      const updated = await adminUpdateWarrantySettings({
        headline,
        summary,
        general_terms: generalTerms,
        claim_process: claimProcess,
      });
      await logAdminAction({
        adminEmail: req.admin!.email,
        action: 'WARRANTY_SETTINGS_UPDATED',
        targetType: 'warranty_settings',
        targetId: '1',
        details: { headline },
        ipAddress: getClientIp(req),
      });
      res.json({ warrantySettings: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update warranty settings.' });
    }
  });

  app.get('/api/admin/slots', requireOwnerAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const data = await adminListSlotsAndBlocks();
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load slots.' });
    }
  });

  app.patch('/api/admin/slots/:id', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = sanitizeText(req.params.id, 64);
    const maxBookings = Number.parseInt(String(req.body?.max_bookings_per_day ?? 4), 10);
    const isActive = Boolean(req.body?.is_active);

    if (!Number.isInteger(maxBookings) || maxBookings < 1 || maxBookings > 25) {
      res.status(400).json({ error: 'Max bookings per day must be between 1 and 25.' });
      return;
    }
    try {
      await adminUpdateSlot(id, { max_bookings_per_day: maxBookings, is_active: isActive });
      await logAdminAction({
        adminEmail: req.admin!.email,
        action: 'APPOINTMENT_SLOT_UPDATED',
        targetType: 'appointment_slot',
        targetId: id,
        details: { max_bookings_per_day: maxBookings, is_active: isActive },
        ipAddress: getClientIp(req),
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update slot.' });
    }
  });

  app.post('/api/admin/blocked-dates', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const blockedDate = sanitizeText(req.body?.blocked_date, 12);
    const slotId = sanitizeText(req.body?.slot_id, 64) || null;
    const reason = sanitizeText(req.body?.reason, 160) || null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(blockedDate)) {
      res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
      return;
    }
    try {
      const created = await adminAddBlockedDate({
        blocked_date: blockedDate,
        slot_id: slotId,
        reason,
      });
      await logAdminAction({
        adminEmail: req.admin!.email,
        action: 'SLOT_DATE_BLOCKED',
        targetType: 'blocked_slot_date',
        targetId: created.id,
        details: { blocked_date: blockedDate, slot_id: slotId, reason },
        ipAddress: getClientIp(req),
      });
      res.status(201).json({ blockedDate: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to block date.' });
    }
  });

  app.delete('/api/admin/blocked-dates/:id', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = sanitizeText(req.params.id, 64);
    try {
      await adminRemoveBlockedDate(id);
      await logAdminAction({
        adminEmail: req.admin!.email,
        action: 'SLOT_DATE_UNBLOCKED',
        targetType: 'blocked_slot_date',
        targetId: id,
        ipAddress: getClientIp(req),
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to unblock date.' });
    }
  });

  app.get('/api/admin/reviews', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    try {
      const reviews = await adminListReviews(token);
      res.json({ reviews });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load reviews.' });
    }
  });

  app.get('/api/admin/reviews/:id/photo', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = sanitizeText(req.params.id, 64);
    try {
      const file = await getPrivateReviewPhotoStream(id, false);
      if (!file) {
        res.status(404).send('Not found');
        return;
      }
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Cache-Control', 'no-store');
      res.send(file.buffer);
    } catch {
      res.status(404).send('Not found');
    }
  });

  app.patch('/api/admin/reviews/:id', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const id = sanitizeText(req.params.id, 64);
    const action = sanitizeText(req.body?.action, 20);
    if (!['approve', 'hide', 'remove_photo', 'delete'].includes(action)) {
      res.status(400).json({ error: 'Invalid review moderation action.' });
      return;
    }
    try {
      await adminUpdateReview(id, action as 'approve' | 'hide' | 'remove_photo' | 'delete');
      await logAdminAction({
        adminEmail: req.admin!.email,
        action: `REVIEW_${action.toUpperCase()}`,
        targetType: 'customer_review',
        targetId: id,
        ipAddress: getClientIp(req),
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update review.' });
    }
  });

  app.get('/api/admin/audit-logs', requireOwnerAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const logs = await adminListAuditLogs();
      res.json({ logs });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load audit logs.' });
    }
  });

  app.post('/api/admin/mfa/toggle', requireOwnerAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const enable = Boolean(req.body?.enable);
    try {
      const result = await adminToggleLocalMfa(req.admin!.email, enable);
      await logAdminAction({
        adminEmail: req.admin!.email,
        action: enable ? 'MFA_ENABLED' : 'MFA_DISABLED',
        targetType: 'owner_admin',
        details: { totpEnabled: result.totpEnabled },
        ipAddress: getClientIp(req),
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update MFA.' });
    }
  });

  app.get('/api/admin/migrations', requireOwnerAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
    try {
      const files = ['001_mr_engineer_schema.sql', '002_rls_and_storage_policies.sql', '003_seed_services_and_slots.sql'];
      const payload = files.map((file) => {
        const full = path.resolve(migrationsDir, file);
        const content = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
        return { filename: file, sql: content };
      });
      res.json({ migrations: payload });
    } catch {
      res.status(500).json({ error: 'Unable to read SQL migrations.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Frontend Mounting (Vite Middleware in Dev, Static dist/ in Prod)
  // ---------------------------------------------------------------------------

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`MR ENGINEER server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
