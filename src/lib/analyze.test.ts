import { describe, expect, it, vi } from 'vitest';
import {
  analyzeDocument,
  dedupeAmounts,
  InvalidAiResponseError,
  type DocumentInput,
} from './analyze';
import { umowaOutput } from './__fixtures__/modelOutputs';
import { FIELD_PATH } from './schema';

const input: DocumentInput = {
  text: '[page 1]\nTreść umowy',
  fileName: 'umowa.pdf',
  pages: 12,
  pagesWithoutText: [11],
};
const valid = JSON.stringify(umowaOutput);
const invalid = JSON.stringify({ ...umowaOutput, keyPoints: [] });

describe('analyzeDocument', () => {
  it('przy poprawnej odpowiedzi wywołuje API raz i uzupełnia pola klienta', async () => {
    const request = vi.fn().mockResolvedValue(valid);
    const result = await analyzeDocument(input, { request });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(input.text, undefined);
    expect(result.document).toMatchObject({
      fileName: 'umowa.pdf',
      pages: 12,
      pagesWithoutText: [11],
    });
  });

  it('po błędnej odpowiedzi ponawia dokładnie raz, z listą błędów walidacji', async () => {
    const request = vi.fn().mockResolvedValueOnce(invalid).mockResolvedValueOnce(valid);
    const onAttempt = vi.fn();
    const result = await analyzeDocument(input, { request, onAttempt });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1]?.[1]).toEqual(['keyPoints']);
    expect(onAttempt.mock.calls).toEqual([[1], [2]]);
    expect(result.document.type).toBe('umowa');
  });

  it('po dwóch błędnych odpowiedziach rzuca InvalidAiResponseError', async () => {
    const request = vi.fn().mockResolvedValue('to nie jest JSON');
    await expect(analyzeDocument(input, { request })).rejects.toBeInstanceOf(
      InvalidAiResponseError,
    );
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('nie ponawia przy błędzie sieci/API (to obsługuje przycisk „Spróbuj ponownie”)', async () => {
    const request = vi.fn().mockRejectedValue(new Error('NETWORK'));
    await expect(analyzeDocument(input, { request })).rejects.toThrow('NETWORK');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('odsyła tylko ścieżki pól (bez treści błędów), maks. 20', async () => {
    const manyErrors = JSON.stringify({
      ...umowaOutput,
      // Lista przycięta do 15 pozycji, każda z 2 błędami = 30 ścieżek.
      amounts: Array(30).fill({ value: 'x', currency: 'zł', context: 'y' }),
    });
    const request = vi.fn().mockResolvedValueOnce(manyErrors).mockResolvedValueOnce(valid);
    await analyzeDocument(input, { request });
    const retryFields = request.mock.calls[1]?.[1] as string[];
    expect(retryFields).toHaveLength(20);
    expect(retryFields.slice(0, 2)).toEqual(['amounts.0.value', 'amounts.0.currency']);
    expect(retryFields.every((f) => FIELD_PATH.test(f))).toBe(true);
  });
});

describe('dedupeAmounts', () => {
  it('łączy tę samą wartość i walutę, zachowując konteksty', () => {
    const result = dedupeAmounts([
      { value: 7000, currency: 'EUR', context: 'Subtotal' },
      { value: 350, currency: 'USD', context: 'Cloud hosting' },
      { value: 7000, currency: 'EUR', context: 'Total due' },
      { value: 350, currency: 'USD', context: 'Cloud hosting' },
    ]);
    expect(result).toEqual([
      { value: 7000, currency: 'EUR', context: 'Subtotal; Total due' },
      { value: 350, currency: 'USD', context: 'Cloud hosting' },
    ]);
  });

  it('nie łączy tej samej wartości w różnych walutach', () => {
    const result = dedupeAmounts([
      { value: 40, currency: 'EUR', context: 'a' },
      { value: 40, currency: 'PLN', context: 'b' },
    ]);
    expect(result).toHaveLength(2);
  });
});
