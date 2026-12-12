import { AppError } from './errors';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Specyfikacja PDF dopuszcza nagłówek %PDF- w pierwszych 1024 bajtach. */
const SIGNATURE_WINDOW = 1024;
const ACCEPTED_TYPES = ['', 'application/pdf', 'application/x-pdf'];

/**
 * Sprawdza plik przed odczytem: rozszerzenie, typ MIME, rozmiar i sygnaturę %PDF-.
 * Rzuca AppError; nic nie jest wysyłane do API, dopóki plik nie przejdzie kontroli.
 */
export async function validateFile(file: File): Promise<void> {
  if (!file.name.toLowerCase().endsWith('.pdf') || !ACCEPTED_TYPES.includes(file.type)) {
    throw new AppError('FILE_NOT_PDF');
  }
  if (file.size === 0) throw new AppError('FILE_EMPTY');
  if (file.size > MAX_FILE_BYTES) throw new AppError('FILE_TOO_LARGE');

  const head = new Uint8Array(await file.slice(0, SIGNATURE_WINDOW).arrayBuffer());
  const text = String.fromCharCode(...head);
  // Nagłówek z numerem wersji (np. %PDF-1.7), nie samo wystąpienie napisu w treści.
  if (!/%PDF-\d\.\d/.test(text)) throw new AppError('FILE_NOT_PDF');
}
