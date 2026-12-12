import { AppError } from './errors';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** The PDF specification allows the %PDF- header anywhere in the first 1024 bytes. */
const SIGNATURE_WINDOW = 1024;
const ACCEPTED_TYPES = ['', 'application/pdf', 'application/x-pdf'];

/** Runs before the file is read, so nothing is sent to the API for a rejected file. */
export async function validateFile(file: File): Promise<void> {
  if (!file.name.toLowerCase().endsWith('.pdf') || !ACCEPTED_TYPES.includes(file.type)) {
    throw new AppError('FILE_NOT_PDF');
  }
  if (file.size === 0) throw new AppError('FILE_EMPTY');
  if (file.size > MAX_FILE_BYTES) throw new AppError('FILE_TOO_LARGE');

  const head = new Uint8Array(await file.slice(0, SIGNATURE_WINDOW).arrayBuffer());
  const text = String.fromCharCode(...head);
  // Require a version (e.g. %PDF-1.7), not just the text "%PDF-" somewhere in the content.
  if (!/%PDF-\d\.\d/.test(text)) throw new AppError('FILE_NOT_PDF');
}
