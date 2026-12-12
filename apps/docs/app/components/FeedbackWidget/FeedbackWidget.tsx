"use client";

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import FeedbackModal from './FeedbackModal';
import styles from './FeedbackWidget.module.css';

export default function FeedbackWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();

  return (
    <>
      <button
        type="button"
        className={styles.fab}
        onClick={() => setIsOpen(true)}
        aria-label="Send feedback"
        title="Send feedback"
      >
        <span className={styles.fabIcon}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        </span>
        <span className={styles.fabLabel}>Feedback</span>
      </button>

      <FeedbackModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        pageUrl={pathname}
      />
    </>
  );
}

