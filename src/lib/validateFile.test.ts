import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, validateFile } from './validateFile';

const pdf = (name = 'plik.pdf', type = 'application/pdf', content = '%PDF-1.7\n...') =>
  new File([content], name, { type });

describe('validateFile', () => {
  it.each([
    ['valid PDF', pdf()],
    ['PDF without a MIME type', pdf('plik.PDF', '')],
    ['header after a few junk bytes', pdf('a.pdf', 'application/pdf', '﻿\n%PDF-1.4')],
  ])('accepts: %s', async (_, file) => {
    await expect(validateFile(file)).resolves.toBeUndefined();
  });

  it.each([
    ['other extension', pdf('plik.docx'), 'FILE_NOT_PDF'],
    ['other MIME type', pdf('plik.pdf', 'text/plain'), 'FILE_NOT_PDF'],
    [
      'no %PDF- signature',
      pdf('not-a-pdf.pdf', 'application/pdf', 'To nie jest PDF'),
      'FILE_NOT_PDF',
    ],
    [
      '%PDF- in the content instead of the header',
      pdf('a.pdf', 'application/pdf', 'Ten plik nie zaczyna się od sygnatury %PDF-.'),
      'FILE_NOT_PDF',
    ],
    ['empty file', pdf('plik.pdf', 'application/pdf', ''), 'FILE_EMPTY'],
    [
      'file > 10 MB',
      new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'duzy.pdf', { type: 'application/pdf' }),
      'FILE_TOO_LARGE',
    ],
  ])('rejects: %s', async (_, file, code) => {
    await expect(validateFile(file)).rejects.toMatchObject({ code });
  });
});
