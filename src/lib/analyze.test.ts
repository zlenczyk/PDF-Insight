import { describe, expect, it, vi } from 'vitest';
import {
  analyzeDocument,
  dedupeAmounts,
  InvalidAiResponseError,
  type DocumentInput,
} from './analyze';
import { contractOutput } from './__fixtures__/modelOutputs';
import { CHUNK_MAX_CHARS, SINGLE_CALL_MAX_CHARS } from './chunking';
import { FIELD_PATH } from './schema';

const input: DocumentInput = {
  text: '[page 1]\nTreść umowy',
  fileName: 'umowa.pdf',
  pages: 12,
  pagesWithoutText: [11],
};
const valid = JSON.stringify(contractOutput);
const invalid = JSON.stringify({ ...contractOutput, keyPoints: [] });

describe('analyzeDocument', () => {
  it('calls the API once for a valid answer and fills in the client fields', async () => {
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

  it('retries exactly once after an invalid answer, with the validation errors', async () => {
    const request = vi.fn().mockResolvedValueOnce(invalid).mockResolvedValueOnce(valid);
    const onProgress = vi.fn();
    const result = await analyzeDocument(input, { request, onProgress });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1]?.[1]).toEqual(['keyPoints']);
    expect(onProgress.mock.calls).toEqual([[{ kind: 'retry' }]]);
    expect(result.document.type).toBe('umowa');
  });

  it('throws InvalidAiResponseError after two invalid answers', async () => {
    const request = vi.fn().mockResolvedValue('to nie jest JSON');
    await expect(analyzeDocument(input, { request })).rejects.toBeInstanceOf(
      InvalidAiResponseError,
    );
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('does not retry network or API errors (the UI retry button handles them)', async () => {
    const request = vi.fn().mockRejectedValue(new Error('NETWORK'));
    await expect(analyzeDocument(input, { request })).rejects.toThrow('NETWORK');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('sends back only field paths (no error text), at most 20', async () => {
    const manyErrors = JSON.stringify({
      ...contractOutput,
      // The list is trimmed to 15 items, each with 2 errors = 30 paths.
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

describe('analyzeDocument: long document', () => {
  // Pages almost as long as a part, so each page becomes its own part.
  const pages = (count: number) =>
    Array.from(
      { length: count },
      (_, i) => `[page ${i + 1}]\n${'x'.repeat(CHUNK_MAX_CHARS - 20)}`,
    ).join('\n\n');
  const longText = pages(3);

  it('sends the whole text at once up to the single-call limit', async () => {
    const request = vi.fn().mockResolvedValue(valid);
    await analyzeDocument({ ...input, text: 'x'.repeat(SINGLE_CALL_MAX_CHARS) }, { request });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('above the single-call limit analyses parts in parallel and merges them with a summary call', async () => {
    const request = vi.fn().mockResolvedValue(valid);
    const onProgress = vi.fn();
    const result = await analyzeDocument({ ...input, text: longText }, { request, onProgress });
    // 3 parts + 1 merge call
    expect(request).toHaveBeenCalledTimes(4);
    expect(request.mock.calls[0]?.[0]).toMatch(/^\[part 1 of 3 of a longer document\]/);
    expect(request.mock.calls[3]?.[0]).toMatch(/^\[part 1 of 3\]\nTitle:/);
    expect(onProgress.mock.calls).toEqual([[{ kind: 'parts', total: 3 }], [{ kind: 'merge' }]]);
    expect(result.summary).toBe(contractOutput.summary);
  });

  it('rejects a document longer than 3 parts without calling the API', async () => {
    const request = vi.fn();
    const tooLong = pages(4);
    await expect(analyzeDocument({ ...input, text: tooLong }, { request })).rejects.toMatchObject({
      code: 'DOC_TOO_LONG',
    });
    expect(request).not.toHaveBeenCalled();
  });
});

describe('dedupeAmounts', () => {
  it('merges the same value and currency, keeping the contexts', () => {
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

  it('does not merge the same value in different currencies', () => {
    const result = dedupeAmounts([
      { value: 40, currency: 'EUR', context: 'a' },
      { value: 40, currency: 'PLN', context: 'b' },
    ]);
    expect(result).toHaveLength(2);
  });
});
