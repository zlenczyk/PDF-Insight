import { describe, expect, it, vi } from 'vitest';
import {
  analyzeDocument,
  dedupeAmounts,
  InvalidAiResponseError,
  type DocumentInput,
} from './analyze';
import { umowaOutput } from './__fixtures__/modelOutputs';
import { CHUNK_MAX_CHARS, SINGLE_CALL_MAX_CHARS } from './chunking';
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
    const onProgress = vi.fn();
    const result = await analyzeDocument(input, { request, onProgress });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1]?.[1]).toEqual(['keyPoints']);
    expect(onProgress.mock.calls).toEqual([[{ kind: 'retry' }]]);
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

describe('analyzeDocument: długi dokument', () => {
  // Strony prawie tak długie jak część: każda strona to osobna część.
  const pages = (count: number) =>
    Array.from(
      { length: count },
      (_, i) => `[page ${i + 1}]\n${'x'.repeat(CHUNK_MAX_CHARS - 20)}`,
    ).join('\n\n');
  const longText = pages(3);

  it('do limitu jednego wywołania wysyła cały tekst naraz', async () => {
    const request = vi.fn().mockResolvedValue(valid);
    await analyzeDocument({ ...input, text: 'x'.repeat(SINGLE_CALL_MAX_CHARS) }, { request });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('powyżej limitu jednego wywołania analizuje części równolegle i scala wynik z wywołaniem podsumowującym', async () => {
    const request = vi.fn().mockResolvedValue(valid);
    const onProgress = vi.fn();
    const result = await analyzeDocument({ ...input, text: longText }, { request, onProgress });
    // 3 części + 1 scalenie
    expect(request).toHaveBeenCalledTimes(4);
    expect(request.mock.calls[0]?.[0]).toMatch(/^\[part 1 of 3 of a longer document\]/);
    expect(request.mock.calls[3]?.[0]).toMatch(/^\[part 1 of 3\]\nTitle:/);
    expect(onProgress.mock.calls).toEqual([[{ kind: 'parts', total: 3 }], [{ kind: 'merge' }]]);
    expect(result.summary).toBe(umowaOutput.summary);
  });

  it('odrzuca dokument dłuższy niż 3 części bez wywołania API', async () => {
    const request = vi.fn();
    const tooLong = pages(4);
    await expect(analyzeDocument({ ...input, text: tooLong }, { request })).rejects.toMatchObject({
      code: 'DOC_TOO_LONG',
    });
    expect(request).not.toHaveBeenCalled();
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
