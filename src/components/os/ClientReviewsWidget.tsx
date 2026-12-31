import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquareQuote, SlidersHorizontal, Star, X } from 'lucide-react';
import { useContent } from '../../cms/ContentContext';
import { ClientReviewRecord } from '../../cms/schema';

interface ClientReviewsWidgetProps {
  surfaceClass?: string;
  onOpenSettings: () => void;
}

export interface ReviewStarsProps {
  rating: number;
  size?: number;
}

export const ReviewStars: React.FC<ReviewStarsProps> = ({ rating, size = 12 }) => (
  <span
    className="inline-flex items-center gap-0.5 text-amber-500"
    aria-label={`Rated ${rating} out of 5`}
  >
    {Array.from({ length: 5 }).map((_, index) => (
      <Star
        key={index}
        size={size}
        aria-hidden="true"
        className={index < rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300/80'}
      />
    ))}
  </span>
);

export function formatReviewAttributionMeta(review: ClientReviewRecord): string {
  return [review.organisation, review.serviceOrProject].filter(Boolean).join(' · ');
}

export function handleNavigateToReview(
  event: React.MouseEvent<HTMLAnchorElement>,
  onAfter?: () => void
) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  event.preventDefault();
  onAfter?.();
  if (typeof window !== 'undefined') {
    window.history.pushState({}, '', '/review');
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

interface ClientReviewsModalProps {
  open: boolean;
  reviews: ClientReviewRecord[];
  onClose: () => void;
  titleId?: string;
}

export const ClientReviewsModal: React.FC<ClientReviewsModalProps> = ({
  open,
  reviews,
  onClose,
  titleId = 'client-reviews-modal-title',
}) => {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[82vh] flex flex-col rounded-2xl border border-white/80 bg-white/95 backdrop-blur-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquareQuote size={17} className="text-[#2563EB] shrink-0" aria-hidden="true" />
            <h2
              id={titleId}
              className="font-display text-base font-semibold text-[#0F172A] truncate"
            >
              Client Reviews
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close reviews"
            className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-[#0F172A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/45"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto os-scroll space-y-3.5 select-text">
          {reviews.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">
              No client reviews published yet.
            </p>
          ) : (
            reviews.map((review) => {
              const meta = formatReviewAttributionMeta(review);
              return (
                <article
                  key={review.id}
                  className="p-4 rounded-xl border border-slate-200/80 bg-white shadow-sm space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A]">
                        {review.clientName}
                      </div>
                      {meta && <div className="text-xs text-slate-500 mt-0.5">{meta}</div>}
                    </div>
                    {typeof review.rating === 'number' &&
                      review.rating >= 1 &&
                      review.rating <= 5 && (
                        <div className="shrink-0">
                          <ReviewStars rating={review.rating} size={13} />
                        </div>
                      )}
                  </div>
                  <blockquote className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    “{review.reviewText}”
                  </blockquote>
                </article>
              );
            })
          )}
        </div>
        <div className="px-5 py-3 border-t border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500">Worked together recently?</span>
          <a
            href="/review"
            onClick={(e) => handleNavigateToReview(e, onClose)}
            className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/45 rounded"
          >
            Share your feedback
          </a>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const ClientReviewsWidget: React.FC<ClientReviewsWidgetProps> = ({
  surfaceClass = 'bg-white/76 backdrop-blur-xl',
  onOpenSettings,
}) => {
  const { repository } = useContent();
  const [modalOpen, setModalOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const reviews = useMemo(() => repository.getReviews(), [repository]);
  const featured = useMemo(() => repository.getFeaturedReview(), [repository]);

  const closeModal = () => {
    setModalOpen(false);
    window.setTimeout(() => {
      triggerRef.current?.focus();
    }, 0);
  };

  const attributionMeta = featured ? formatReviewAttributionMeta(featured) : '';

  return (
    <>
      <section
        aria-label="Client Reviews Widget"
        className={`os-density-widget-card p-3.5 rounded-2xl border border-white/80 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.14)] ${surfaceClass}`}
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <MessageSquareQuote size={14} className="text-[#2563EB] shrink-0" aria-hidden="true" />
            <h2 className="text-xs font-semibold tracking-tight text-[#0F172A] truncate">
              Client Reviews
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Configure widgets"
            title="Configure widgets"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#2563EB] hover:bg-white/70 transition-colors shrink-0"
          >
            <SlidersHorizontal size={13} />
          </button>
        </div>

        {!featured ? (
          <div className="px-3 py-3 rounded-xl bg-white/50 border border-dashed border-slate-300/80 text-center space-y-1.5">
            <p className="text-xs font-medium text-[#0F172A]">No client reviews published yet</p>
            <p className="text-[11px] text-slate-500 leading-snug">
              Verified feedback from clients will appear here once approved.
            </p>
            <a
              href="/review"
              onClick={(e) => handleNavigateToReview(e)}
              className="inline-block text-[11px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline"
            >
              Leave a review
            </a>
          </div>
        ) : (
          <div className="space-y-2">
            {typeof featured.rating === 'number' &&
              featured.rating >= 1 &&
              featured.rating <= 5 && (
                <div>
                  <ReviewStars rating={featured.rating} size={12} />
                </div>
              )}

            <blockquote className="text-xs text-slate-700 leading-relaxed line-clamp-3">
              “{featured.reviewText}”
            </blockquote>

            <div className="pt-1 flex items-end justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0F172A] truncate">
                  {featured.clientName}
                </div>
                {attributionMeta && (
                  <div className="text-[11px] text-slate-500 truncate">{attributionMeta}</div>
                )}
              </div>

              <button
                ref={triggerRef}
                type="button"
                onClick={() => setModalOpen(true)}
                className="text-[11px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
              >
                {reviews.length > 1 ? `View all (${reviews.length})` : 'View review'}
              </button>
            </div>
          </div>
        )}
      </section>

      <ClientReviewsModal open={modalOpen} reviews={reviews} onClose={closeModal} />
    </>
  );
};
