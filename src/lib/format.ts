const dateFormat = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'long', timeZone: 'UTC' });

/** "2026-03-12" → "12 marca 2026". */
export function formatDate(isoDate: string): string {
  return dateFormat.format(new Date(`${isoDate}T00:00:00Z`));
}

/** 184500, "PLN" → "184 500,00 zł"; an unknown currency code falls back to number + code. */
export function formatAmount(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('pl-PL', { style: 'currency', currency }).format(value);
  } catch {
    return `${new Intl.NumberFormat('pl-PL').format(value)} ${currency}`;
  }
}

/** "Umowa 14.pdf" → "Umowa 14.insight.json". */
export function insightFileName(fileName: string): string {
  return `${fileName.replace(/\.pdf$/i, '') || 'dokument'}.insight.json`;
}

/** [11] → "Strona 11", [3, 4] → "Strony 3, 4". */
export function pagesLabel(pages: number[]): string {
  return `${pages.length === 1 ? 'Strona' : 'Strony'} ${pages.join(', ')}`;
}
