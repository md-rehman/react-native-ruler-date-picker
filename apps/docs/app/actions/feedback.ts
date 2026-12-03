'use server';

export type FeedbackCategory = 'general' | 'bug' | 'docs' | 'feature_request';

export interface FeedbackPayload {
  rating: number;
  feedback?: string;
  email?: string;
  category?: FeedbackCategory;
  pageUrl?: string;
  libraryVersion?: string;
  metadata?: {
    userAgent?: string;
    screenWidth?: number;
    screenHeight?: number;
    theme?: string;
    [key: string]: unknown;
  };
  _hp?: string; // honeypot
}

export interface FeedbackResponse {
  success: boolean;
  message?: string;
  error?: string;
}

const FEEDBACK_API_URL = 'https://md-rehman.dev/api/react-native-ruler-date-picker/feedback';

export async function submitFeedbackAction(payload: FeedbackPayload): Promise<FeedbackResponse> {
  try {
    // 1. Bot prevention via honeypot: if filled, drop silently with fake success
    if (payload._hp && payload._hp.trim().length > 0) {
      return { success: true, message: 'Feedback received.' };
    }

    // 2. Validate rating (required: 1 to 5)
    const rating = Number(payload.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return { success: false, error: 'Please select a rating between 1 and 5 stars.' };
    }

    // 3. Validate text bounds
    if (payload.feedback && payload.feedback.length > 5000) {
      return { success: false, error: 'Feedback message cannot exceed 5000 characters.' };
    }

    // 4. Validate email format if provided
    if (payload.email && payload.email.trim().length > 0) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(payload.email.trim())) {
        return { success: false, error: 'Please enter a valid email address.' };
      }
    }

    // 5. Clean and prepare request data
    const requestData = {
      rating,
      feedback: payload.feedback?.trim() || null,
      email: payload.email?.trim() || null,
      category: payload.category || 'general',
      pageUrl: payload.pageUrl || '/',
      libraryVersion: payload.libraryVersion || '0.2.1',
      metadata: payload.metadata || {},
      _hp: '', // ensure honeypot is empty
    };

    // 6. Forward to private backend endpoint
    const response = await fetch(FEEDBACK_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'ruler-date-picker-docs-server-action',
      },
      body: JSON.stringify(requestData),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      let errorMsg = 'Failed to submit feedback. Please try again later.';
      try {
        const errorJson = JSON.parse(errorText);
        if (errorJson.error || errorJson.message) {
          errorMsg = errorJson.error || errorJson.message;
        }
      } catch {
        if (errorText && errorText.length < 150) {
          errorMsg = errorText;
        }
      }
      return { success: false, error: errorMsg };
    }

    return {
      success: true,
      message: 'Thank you for your feedback!',
    };
  } catch (error: unknown) {
    console.error('Error submitting feedback:', error);
    const message = error instanceof Error ? error.message : 'An unexpected error occurred.';
    return {
      success: false,
      error: message.includes('abort') || message.includes('timeout')
        ? 'Request timed out. Please try again.'
        : 'Unable to send feedback at this time. Please try again later.',
    };
  }
}

