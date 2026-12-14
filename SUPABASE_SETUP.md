# MR ENGINEER — Supabase Connection, Security & Owner Admin Setup Guide

This guide explains how to connect **MR ENGINEER** to your Supabase project, deploy the PostgreSQL schema and Row Level Security (RLS) policies, create the **single owner-only administrator account with MFA**, and verify security.

---

## 1. Where Customer Data Is Stored

When connected to Supabase, all private customer records live strictly inside your **Supabase PostgreSQL** database and **private Supabase Storage** bucket:

- `public.bookings` — Customer name, 10-digit mobile number, Tiruppur doorstep address, selected service & category, appointment date & slot, unique `booking_code`, warranty snapshot, COD payment indicator, and status.
- `public.customer_reviews` — Public display name, locality, rating, written feedback, consent flag, approval status (`is_approved` defaults to `false`), and private `photo_path`.
- `storage` bucket `review-photos` — **Private** bucket (`public = false`) storing optional review photos (JPEG/PNG/WebP, max 3 MB). Photos are never directly public; the backend serves time-limited signed URLs only for approved reviews.
- `public.admin_audit_logs` — Immutable record of owner actions (status updates, service edits, slot changes, review approvals).

> **Important:** The browser frontend **never** receives `SUPABASE_SERVICE_ROLE_KEY`. All booking submissions, rate limiting, anti-spam verification, image validation, and private reads run exclusively on the Express backend (`server.ts`).

---

## 2. Step-by-Step Supabase Setup

### Step A — Run SQL Migrations
1. Open your **Supabase Dashboard** → **SQL Editor**.
2. Run the three migration files in exact order:
   - `supabase/migrations/001_mr_engineer_schema.sql`
   - `supabase/migrations/002_rls_and_storage_policies.sql`
   - `supabase/migrations/003_seed_services_and_slots.sql`

### Step B — Create the Single Owner-Only Admin Account (No Public Signup)
1. In Supabase Dashboard → **Authentication** → **Providers** → **Email**:
   - **Disable** "Enable Sign Ups" (or disable public registration in Auth settings) so no public user can register an admin account.
   - Enable **TOTP Multi-Factor Authentication (MFA)** under **Authentication** → **Multi-Factor Authentication**.
2. Go to **Authentication** → **Users** → **Add user** → **Create new user**:
   - Enter the owner email (e.g., `owner@mrengineer.in`) and a strong password (minimum 12 characters, mixed upper/lower/number/symbol).
   - Copy the generated **User UID**.
3. Run this SQL in **SQL Editor** (replacing `PASTE_OWNER_UUID` and `owner@mrengineer.in`):
   ```sql
   INSERT INTO public.admin_users (id, email, role, singleton_lock)
   VALUES ('PASTE_OWNER_UUID', 'owner@mrengineer.in', 'owner', true);
   ```
   *(The `singleton_lock` unique constraint guarantees only **one** owner account can ever exist in `admin_users`.)*

### Step C — Configure Environment Variables (Secrets Panel)
Add these server-side environment variables in your deployment Secrets panel (never expose `SUPABASE_SERVICE_ROLE_KEY` with a `VITE_` prefix):

```env
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
ADMIN_EMAIL=owner@mrengineer.in
```

Optional Cloudflare Turnstile CAPTCHA keys (recommended for production):
```env
TURNSTILE_SECRET_KEY=your_turnstile_secret_key
VITE_TURNSTILE_SITE_KEY=your_turnstile_site_key
```

---

## 3. Backups, HTTPS & Remaining Production Requirements

- **HTTPS:** Always deploy behind TLS/HTTPS (Cloud Run / reverse proxy enforces HTTPS; Express sets `trust proxy` and strict security headers).
- **Automated Backups:** Enable **Daily Backups** (and Point-in-Time Recovery on Supabase Pro if required) inside **Supabase Dashboard → Database → Backups**.
- **Security Testing Checklist:**
  1. Confirm `GET /api/health` shows `databaseConnected: true` and `storageMode: "supabase"`.
  2. Query `/rest/v1/bookings` with your `SUPABASE_ANON_KEY` in curl/Postman — it must return `[]` or `401/403` (zero customer records exposed publicly).
  3. Attempt `GET /api/admin/bookings` without an `Authorization: Bearer <token>` header — it must return `401 Unauthorized`.
  4. Verify uploading a `.txt` or `.exe` renamed to `.jpg` via `/api/reviews` is rejected by server magic-byte inspection.
  5. Test booking submission rate limiting and invalid phone/address rejection.
