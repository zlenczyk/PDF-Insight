import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { InvalidAiResponseError } from './analyze';
import { AppError } from './errors';
import { errorMessage, isRetryable } from './messages';

describe('errorMessage', () => {
  it.each([
    [new AppError('FILE_NOT_PDF'), /nie jest plik PDF/],
    [new AppError('FILE_TOO_LARGE'), /10 MB/],
    [new ApiError('RATE_LIMITED', 429), /Odczekaj minutę/],
    [new ApiError('DAILY_LIMIT', 429), /dzienny limit/],
    [new InvalidAiResponseError([]), /drugiej próbie/],
    [new ApiError('SOMETHING_NEW', 500), /nieoczekiwany błąd/],
    [new Error('raw stack trace'), /nieoczekiwany błąd/],
  ])('%s', (error, expected) => {
    expect(errorMessage(error)).toMatch(expected);
  });
});

describe('isRetryable', () => {
  it('offers no retry for a bad file or the daily limit', () => {
    expect(isRetryable(new AppError('PDF_PASSWORD'))).toBe(false);
    expect(isRetryable(new ApiError('DAILY_LIMIT', 429))).toBe(false);
  });

  it('offers a retry after network, timeout and AI errors', () => {
    expect(isRetryable(new ApiError('NETWORK', 0))).toBe(true);
    expect(isRetryable(new ApiError('AI_TIMEOUT', 504))).toBe(true);
    expect(isRetryable(new InvalidAiResponseError([]))).toBe(true);
  });
});
