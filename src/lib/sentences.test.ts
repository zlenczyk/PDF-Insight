import { describe, expect, it } from 'vitest';
import { countSentences } from './sentences';
import { contractOutput } from './__fixtures__/modelOutputs';

describe('countSentences', () => {
  it.each([
    ['Jedno zdanie.', 1],
    ['Pierwsze zdanie. Drugie zdanie! Trzecie?', 3],
    ['Umowa między Nordwave Logistics sp. z o.o. a Kwadrat Software S.A. dotyczy CRM.', 1],
    ['Umowa obowiązuje od 1 kwietnia 2026 r. do 31 marca 2028 r. i może być przedłużona.', 1],
    ['Dostępność wynosi 99.5% miesięcznie. Termin to 12.03.2026.', 2],
    ['Podpisał A. Kowalczyk w imieniu spółki. Umowę zawarto w Gdańsku.', 2],
    ['Invoice No. INV-1 was issued by Brightline Ltd. to Nordwave. The total is EUR 7,000.00.', 2],
    ['', 0],
  ])('%s → %i', (text, expected) => {
    expect(countSentences(text)).toBe(expected);
  });

  it('counts 4 sentences in the expected contract summary (a naive split gives more than 8)', () => {
    expect(countSentences(contractOutput.summary)).toBe(4);
  });
});
