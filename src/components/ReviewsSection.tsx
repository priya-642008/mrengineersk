import { useEffect, useState } from 'react';
import { CheckCircle2, ImagePlus, RefreshCw, Star, X } from 'lucide-react';
import {
  fetchApprovedReviews,
  fetchChallenge,
  submitCustomerReview,
  type ChallengeResponse,
} from '../lib/api';
import type { CustomerReview, ServiceDivision } from '../types/domain';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 3 * 1024 * 1024;

export function ReviewsSection() {
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [loading, setLoading] = useState(true);

  const [displayName, setDisplayName] = useState('');
  const [locality, setLocality] = useState('Tiruppur');
  const [division, setDivision] = useState<ServiceDivision>('mobile_care');
  const [serviceName, setServiceName] = useState('');
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');

  const [challenge, setChallenge] = useState<ChallengeResponse | null>(null);
  const [challengeAnswer, setChallengeAnswer] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const loadReviews = async () => {
    setLoading(true);
    try {
      const data = await fetchApprovedReviews();
      setReviews(data.reviews);
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  };

  const refreshChallenge = async () => {
    try {
      const c = await fetchChallenge();
      setChallenge(c);
      setChallengeAnswer('');
    } catch {
      // Retry on submit
    }
  };

  useEffect(() => {
    loadReviews();
    refreshChallenge();
  }, []);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0] || null;
    if (!file) {
      setPhotoFile(null);
      setPhotoPreviewUrl(null);
      return;
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Only JPG, PNG, or WebP images are accepted.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('Photo size must be 3 MB or smaller.');
      e.target.value = '';
      return;
    }
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');

    if (!consentGiven) {
      setError('Please confirm customer consent before submitting your feedback.');
      return;
    }
    if (!challenge) {
      await refreshChallenge();
      setError('Please answer the verification question and retry.');
      return;
    }

    const formData = new FormData();
    formData.append('display_name', displayName);
    formData.append('locality', locality);
    formData.append('division', division);
    if (serviceName.trim()) formData.append('service_name', serviceName.trim());
    formData.append('rating', String(rating));
    formData.append('feedback', feedback);
    formData.append('consent_given', 'true');
    formData.append('challenge_token', challenge.token);
    formData.append('challenge_answer', challengeAnswer);
    if (honeypot) formData.append('website', honeypot);
    if (photoFile) formData.append('photo', photoFile);

    setSubmitting(true);
    try {
      const res = await submitCustomerReview(formData);
      setSuccessMessage(res.message);
      setDisplayName('');
      setLocality('Tiruppur');
      setServiceName('');
      setRating(5);
      setFeedback('');
      setConsentGiven(false);
      setPhotoFile(null);
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      setPhotoPreviewUrl(null);
      refreshChallenge();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit feedback.');
      refreshChallenge();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="reviews" className="bg-white py-14 sm:py-16 border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Approved Customer Reviews List */}
          <div className="lg:col-span-7 space-y-6">
            <div>
              <p className="text-sm font-semibold text-orange-600 mb-2">
                Verified Customer Feedback · Tiruppur
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0B1F3A]">
                Approved Reviews &amp; Service Photos
              </h2>
              <p className="text-slate-600 text-base mt-2">
                Only customer-consented reviews approved by the MR ENGINEER owner appear here.
                Phone numbers and addresses are never published.
              </p>
            </div>

            {loading ? (
              <div className="space-y-4">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-32 rounded-xl border border-slate-200 bg-slate-100 animate-pulse"
                  />
                ))}
              </div>
            ) : reviews.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-8">
                <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                  No Published Reviews Yet
                </h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Be the first Tiruppur customer to share your experience after a doorstep
                  Mobile Care or Home Care repair. Submitted reviews remain private until
                  reviewed and approved by the business owner.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {reviews.map((review) => (
                  <article
                    key={review.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                          {review.display_name}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {review.locality}
                          {review.service_name ? ` · ${review.service_name}` : ''}
                        </p>
                      </div>
                      <div
                        className="flex items-center gap-0.5 text-orange-500"
                        aria-label={`${review.rating} out of 5 stars`}
                      >
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-4 h-4 ${
                              star <= review.rating ? 'fill-orange-500 text-orange-500' : 'text-slate-300'
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    <p className="text-sm text-slate-700 leading-relaxed">{review.feedback}</p>

                    {review.photo_url && (
                      <div className="pt-1">
                        <img
                          src={review.photo_url}
                          alt={`Customer service photo shared by ${review.display_name}`}
                          referrerPolicy="no-referrer"
                          className="max-h-56 rounded-lg border border-slate-200 object-cover"
                        />
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Submit Feedback & Optional Photo Form */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleSubmit}
              className="rounded-xl border border-slate-200 bg-slate-50 p-6 space-y-4"
            >
              <div>
                <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
                  Share Your Service Feedback
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  New submissions are held pending approval. Photos are stored in a private bucket.
                </p>
              </div>

              <div className="hidden" aria-hidden="true">
                <label htmlFor="review-website">Website</label>
                <input
                  id="review-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="review-name"
                    className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                  >
                    Your Name <span className="text-orange-600">*</span>
                  </label>
                  <input
                    id="review-name"
                    type="text"
                    required
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="First name or initials"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="review-locality"
                    className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                  >
                    Area in Tiruppur
                  </label>
                  <input
                    id="review-locality"
                    type="text"
                    maxLength={80}
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    placeholder="e.g., Avinashi Road"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="review-division"
                    className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                  >
                    Service Division
                  </label>
                  <select
                    id="review-division"
                    value={division}
                    onChange={(e) => setDivision(e.target.value as ServiceDivision)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  >
                    <option value="mobile_care">Mobile Care</option>
                    <option value="home_care">Home Care</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="review-service"
                    className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                  >
                    Service Received (Optional)
                  </label>
                  <input
                    id="review-service"
                    type="text"
                    maxLength={100}
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    placeholder="e.g., AC Deep Servicing"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                  Star Rating <span className="text-orange-600">*</span>
                </span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRating(value)}
                      aria-label={`Rate ${value} out of 5 stars`}
                      className="p-1.5 rounded-md hover:bg-slate-200/70 cursor-pointer"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          value <= rating
                            ? 'fill-orange-500 text-orange-500'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="text-xs font-mono tabular-nums text-slate-600 ml-2">
                    {rating}/5
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="review-feedback"
                  className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                >
                  Written Feedback <span className="text-orange-600">*</span>
                </label>
                <textarea
                  id="review-feedback"
                  rows={3}
                  required
                  maxLength={1000}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Describe your experience with the MR ENGINEER technician (do not include your phone number or home address)."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="review-photo"
                  className="block text-xs font-semibold text-[#0B1F3A] mb-1"
                >
                  Optional Repair Photo (JPG, PNG, WebP · max 3 MB)
                </label>
                <div className="flex items-center gap-3">
                  <label
                    htmlFor="review-photo"
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4 text-orange-600" />
                    Choose Photo
                  </label>
                  <input
                    id="review-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                  {photoFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoFile(null);
                        if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
                        setPhotoPreviewUrl(null);
                      }}
                      className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
                {photoPreviewUrl && (
                  <img
                    src={photoPreviewUrl}
                    alt="Selected feedback photo preview"
                    className="mt-2.5 max-h-36 rounded-lg border border-slate-200 object-cover"
                  />
                )}
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => setConsentGiven(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-600"
                />
                <span>
                  I consent to MR ENGINEER publishing my display name, rating, written feedback,
                  and optional photo on this website after owner review.
                </span>
              </label>

              <div className="rounded-lg border border-slate-200 bg-white p-3 flex items-center justify-between gap-2">
                <div className="text-xs text-slate-700">
                  <span className="font-semibold text-[#0B1F3A] block">Human Check</span>
                  <span>{challenge ? challenge.question : 'Loading...'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    aria-label="Review spam check answer"
                    value={challengeAnswer}
                    onChange={(e) => setChallengeAnswer(e.target.value)}
                    placeholder="Ans"
                    className="w-16 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-mono tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={refreshChallenge}
                    aria-label="Refresh review challenge"
                    className="p-1.5 rounded-lg border border-slate-300 text-slate-600 hover:text-[#0B1F3A] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  {error}
                </div>
              )}

              {successMessage && (
                <div
                  role="status"
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{successMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B1F3A] hover:bg-[#143058] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                {submitting ? 'Submitting Review...' : 'Submit Review for Approval'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
