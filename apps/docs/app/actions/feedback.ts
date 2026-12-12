'use server';

import { headers } from 'next/headers';

export type FeedbackCategory = 'general' | 'bug' | 'docs' | 'feature_request';
export type FeedbackEnv = 'local' | 'prod';

export interface FeedbackPayload {
  rating: number;
  feedback?: string;
  email?: string;
  category?: FeedbackCategory;
  env?: FeedbackEnv;
  page_url?: string;
  /** @deprecated Use `page_url` */
  pageUrl?: string;
  library_version?: string;
  /** @deprecated Use `library_version` */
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

interface FeedbackApiResponse {
  ok?: boolean;
  error?: string;
  message?: string;
}

const DEFAULT_FEEDBACK_API_BASE_URL = 'https://md-rehman.dev';
const FEEDBACK_ENDPOINT_PATH = '/api/react-native-ruler-date-picker/feedback/add';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_FEEDBACK_LENGTH = 5000;
const MAX_EMAIL_LENGTH = 254;
const MAX_URL_LENGTH = 2048;

function getFeedbackApiUrl(): string {
  const baseUrl = (process.env.FEEDBACK_API_BASE_URL || DEFAULT_FEEDBACK_API_BASE_URL).replace(
    /\/+$/,
    '',
  );
  return `${baseUrl}${FEEDBACK_ENDPOINT_PATH}`;
}

function isLocalHostOrUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return false;

  let hostname = '';
  if (trimmed.includes('://')) {
    try {
      hostname = new URL(trimmed).hostname.toLowerCase();
    } catch {
      return false;
    }
  } else {
    const first = trimmed.split(',')[0]?.trim() ?? '';
    if (first.startsWith('[')) {
      hostname = first.slice(0, first.indexOf(']') + 1);
    } else {
      hostname = first.split(':')[0] ?? '';
    }
  }

  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.local')
  );
}

function resolveRequestEnv(headerStore: ReturnType<typeof headers>): FeedbackEnv {
  if (process.env.NODE_ENV !== 'production') {
    return 'local';
  }

  const candidates = [
    headerStore.get('origin'),
    headerStore.get('referer'),
    headerStore.get('x-forwarded-host'),
    headerStore.get('host'),
  ];
  if (candidates.some((value) => isLocalHostOrUrl(value))) {
    return 'local';
  }

  return 'prod';
}

function normalizePageUrl(rawUrl: string | undefined): string {
  const candidate = rawUrl?.trim();
  if (!candidate) return '/';
  if (candidate.startsWith('/') || candidate.startsWith('http://') || candidate.startsWith('https://')) {
    return candidate.slice(0, MAX_URL_LENGTH);
  }
  return '/';
}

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
    if (payload.feedback && payload.feedback.trim().length > MAX_FEEDBACK_LENGTH) {
      return {
        success: false,
        error: `Feedback message cannot exceed ${MAX_FEEDBACK_LENGTH} characters.`,
      };
    }

    // 4. Validate email format and length if provided
    const trimmedEmail = payload.email?.trim() || null;
    if (trimmedEmail) {
      if (trimmedEmail.length > MAX_EMAIL_LENGTH) {
        return {
          success: false,
          error: `Email address must be at most ${MAX_EMAIL_LENGTH} characters.`,
        };
      }
      if (!EMAIL_REGEX.test(trimmedEmail)) {
        return { success: false, error: 'Please enter a valid email address.' };
      }
    }

    const headerStore = headers();
    const env = payload.env ?? resolveRequestEnv(headerStore);
    const pageUrl = normalizePageUrl(payload.page_url ?? payload.pageUrl);
    const libraryVersion = (payload.library_version ?? payload.libraryVersion ?? '0.2.2').trim() || '0.2.2';

    // 5. Prepare payload matching md-rehman.dev /api/[app]/feedback/add contract
    const requestData = {
      env,
      rating,
      feedback: payload.feedback?.trim() || null,
      email: trimmedEmail,
      category: payload.category || 'general',
      page_url: pageUrl,
      library_version: libraryVersion,
      metadata: payload.metadata || {},
      _hp: '',
    };

    const forwardHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'ruler-date-picker-docs-server-action',
    };
    const forwardedFor = headerStore.get('x-forwarded-for');
    const realIp = headerStore.get('x-real-ip');
    if (forwardedFor) forwardHeaders['x-forwarded-for'] = forwardedFor;
    if (realIp) forwardHeaders['x-real-ip'] = realIp;

    // 6. Forward to md-rehman.dev feedback API
    const response = await fetch(getFeedbackApiUrl(), {
      method: 'POST',
      headers: forwardHeaders,
      body: JSON.stringify(requestData),
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    const rawText = await response.text().catch(() => '');
    let parsed: FeedbackApiResponse | null = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as FeedbackApiResponse;
      } catch {
        parsed = null;
      }
    }

    if (!response.ok || parsed?.ok === false) {
      console.error('Feedback API rejected request:', {
        status: response.status,
        body: rawText.slice(0, 300),
      });
      const errorMsg =
        parsed?.error ||
        parsed?.message ||
        'Failed to submit feedback. Please try again later.';
      return { success: false, error: errorMsg };
    }

    return {
      success: true,
      message: parsed?.message || 'Thank you for your feedback!',
    };
  } catch (error: unknown) {
    console.error('Error submitting feedback:', error);
    const message = error instanceof Error ? error.message : 'An unexpected error occurred.';
    return {
      success: false,
      error:
        message.includes('abort') || message.includes('timeout')
          ? 'Request timed out. Please try again.'
          : 'Unable to send feedback at this time. Please try again later.',
    };
  }
}
