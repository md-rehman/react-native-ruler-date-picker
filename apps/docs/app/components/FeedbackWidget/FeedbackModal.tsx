"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { submitFeedbackAction, FeedbackCategory } from '../../actions/feedback';
import styles from './FeedbackWidget.module.css';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  pageUrl?: string;
}

const CATEGORIES: { id: FeedbackCategory; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'docs', label: 'Docs' },
  { id: 'bug', label: 'Bug Report' },
  { id: 'feature_request', label: 'Feature Request' },
];

const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Loved it! ⭐',
};

export default function FeedbackModal({ isOpen, onClose, pageUrl }: FeedbackModalProps) {
  const [rating, setRating] = useState<number>(0);
  const [hoveredRating, setHoveredRating] = useState<number>(0);
  const [category, setCategory] = useState<FeedbackCategory>('general');
  const [feedback, setFeedback] = useState('');
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
  }, []);

  const resetForm = useCallback(() => {
    setRating(0);
    setHoveredRating(0);
    setCategory('general');
    setFeedback('');
    setEmail('');
    setHoneypot('');
    setIsSubmitting(false);
    setIsSuccess(false);
    setErrorMessage(null);
  }, []);

  // Reset states when closed
  const handleClose = useCallback(() => {
    clearTimers();
    onClose();
    resetTimerRef.current = setTimeout(resetForm, 250);
  }, [clearTimers, onClose, resetForm]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;

    clearTimers();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, handleClose, clearTimers]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === 0) {
      setErrorMessage('Please select a star rating.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const clientMetadata = {
      userAgent: typeof window !== 'undefined' ? window.navigator.userAgent : '',
      screenWidth: typeof window !== 'undefined' ? window.innerWidth : 0,
      screenHeight: typeof window !== 'undefined' ? window.innerHeight : 0,
      theme: typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') || 'system' : 'unknown',
    };

    try {
      const result = await submitFeedbackAction({
        rating,
        category,
        feedback: feedback.trim() || undefined,
        email: email.trim() || undefined,
        page_url: pageUrl || (typeof window !== 'undefined' ? window.location.pathname : '/'),
        library_version: '0.2.2',
        metadata: clientMetadata,
        _hp: honeypot,
      });

      if (result.success) {
        setIsSuccess(true);
        autoCloseTimerRef.current = setTimeout(() => {
          handleClose();
        }, 3200);
      } else {
        setErrorMessage(result.error || 'Failed to submit feedback. Please try again.');
      }
    } catch {
      setErrorMessage('Network error occurred. Please try again later.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className={styles.backdrop}
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
    >
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.iconWrapper}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <div className={styles.headerTitles}>
              <h3 id="feedback-modal-title" className={styles.title}>
                Share Feedback
                <span className={styles.badge}>v0.2.2</span>
              </h3>
              <span className={styles.subtitle}>Help improve react-native-ruler-date-picker</span>
            </div>
          </div>

          <div className={styles.headerRight}>
            <span className={styles.escBadge}>ESC</span>
            <button
              type="button"
              className={styles.closeButton}
              onClick={handleClose}
              aria-label="Close modal"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Content */}
        {isSuccess ? (
          <div className={styles.successContainer}>
            <div className={styles.successIcon}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <h4 className={styles.successTitle}>Thank You!</h4>
            <p className={styles.successMessage}>
              Your feedback has been received. Thank you for helping make this library better!
            </p>
            <button
              type="button"
              className={styles.cancelButton}
              onClick={handleClose}
              style={{ marginTop: 12 }}
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className={styles.body}>
              {/* Error Banner */}
              {errorMessage && (
                <div className={styles.errorBanner} role="alert">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* 1. Rating (Required) */}
              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel}>
                  How would you rate your experience? <span className={styles.requiredMark}>*</span>
                </label>
                <div className={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((star) => {
                    const isFilled = (hoveredRating || rating) >= star;
                    return (
                      <button
                        key={star}
                        type="button"
                        className={`${styles.starButton} ${isFilled ? styles.starFilled : ''}`}
                        onMouseEnter={() => setHoveredRating(star)}
                        onMouseLeave={() => setHoveredRating(0)}
                        onClick={() => {
                          setRating(star);
                          if (errorMessage) setErrorMessage(null);
                        }}
                        aria-label={`${star} star${star > 1 ? 's' : ''}`}
                      >
                        <svg width="26" height="26" viewBox="0 0 24 24" fill={isFilled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                        </svg>
                      </button>
                    );
                  })}
                </div>
                <span className={styles.ratingLabel}>
                  {RATING_LABELS[hoveredRating || rating] || ''}
                </span>
              </div>

              {/* 2. Category Selection */}
              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel}>Category</label>
                <div className={styles.chipsRow}>
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`${styles.chip} ${category === cat.id ? styles.chipActive : ''}`}
                      onClick={() => setCategory(cat.id)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Feedback Textarea (Optional) */}
              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel}>
                  Comments or Suggestions
                </label>
                <textarea
                  className={styles.textarea}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  maxLength={5000}
                  placeholder="What's working well? What needs improvement? Any bugs or feature requests?"
                  rows={4}
                />
                <div className={styles.charCount}>
                  {feedback.length} / 5000
                </div>
              </div>

              {/* 4. Optional Email */}
              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel}>
                  Email (optional)
                </label>
                <input
                  type="email"
                  className={styles.input}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={254}
                  placeholder="you@example.com (only if you'd like a reply)"
                />
              </div>

              {/* Invisible Honeypot Field for Bot Mitigation */}
              <input
                type="text"
                name="_hp"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                style={{ display: 'none' }}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
              />
            </div>

            {/* Footer */}
            <div className={styles.footer}>
              <button
                type="button"
                className={styles.cancelButton}
                onClick={handleClose}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.submitButton}
                disabled={isSubmitting || rating === 0}
              >
                {isSubmitting ? (
                  <>
                    <span className={styles.spinner} />
                    <span>Submitting...</span>
                  </>
                ) : (
                  <>
                    <span>Submit</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="22" y1="2" x2="11" y2="13" />
                      <polygon points="22 2 15 22 11 13 2 9 22 2" />
                    </svg>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

