import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, validateFile } from './validateFile';

const pdf = (name = 'plik.pdf', type = 'application/pdf', content = '%PDF-1.7\n...') =>
  new File([content], name, { type });

describe('validateFile', () => {
  it.each([
    ['poprawny PDF', pdf()],
    ['PDF bez typu MIME', pdf('plik.PDF', '')],
    ['nagłówek po kilku bajtach śmieci', pdf('a.pdf', 'application/pdf', '﻿\n%PDF-1.4')],
  ])('przyjmuje: %s', async (_, file) => {
    await expect(validateFile(file)).resolves.toBeUndefined();
  });

  it.each([
    ['inne rozszerzenie', pdf('plik.docx'), 'FILE_NOT_PDF'],
    ['inny typ MIME', pdf('plik.pdf', 'text/plain'), 'FILE_NOT_PDF'],
    [
      'brak sygnatury %PDF-',
      pdf('not-a-pdf.pdf', 'application/pdf', 'To nie jest PDF'),
      'FILE_NOT_PDF',
    ],
    [
      'napis %PDF- w treści zamiast nagłówka',
      pdf('a.pdf', 'application/pdf', 'Ten plik nie zaczyna się od sygnatury %PDF-.'),
      'FILE_NOT_PDF',
    ],
    ['pusty plik', pdf('plik.pdf', 'application/pdf', ''), 'FILE_EMPTY'],
    [
      'plik > 10 MB',
      new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'duzy.pdf', { type: 'application/pdf' }),
      'FILE_TOO_LARGE',
    ],
  ])('odrzuca: %s', async (_, file, code) => {
    await expect(validateFile(file)).rejects.toMatchObject({ code });
  });
});
