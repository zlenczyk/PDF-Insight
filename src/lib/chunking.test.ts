import { describe, expect, it } from 'vitest';
import { invoiceOutput, contractOutput } from './__fixtures__/modelOutputs';
import { buildOverviewText, mergeOutputs, splitIntoChunks } from './chunking';

const page = (n: number, chars: number) => `[page ${n}]\n${'a'.repeat(chars)}`;

describe('splitIntoChunks', () => {
  it('does not split a short text', () => {
    const text = [page(1, 10), page(2, 10)].join('\n\n');
    expect(splitIntoChunks(text, 100)).toEqual([text]);
  });

  it('splits at page boundaries within the limit', () => {
    const text = [1, 2, 3, 4, 5].map((n) => page(n, 40)).join('\n\n');
    const chunks = splitIntoChunks(text, 100);
    expect(chunks.every((c) => c.length <= 100)).toBe(true);
    expect(chunks.every((c) => c.startsWith('[page '))).toBe(true);
    expect(chunks.join('\n\n')).toBe(text);
  });

  it('cuts a page longer than the limit into fixed-size pieces', () => {
    const chunks = splitIntoChunks(page(1, 250), 100);
    expect(chunks).toHaveLength(3);
    expect(chunks.join('')).toBe(page(1, 250));
  });
});

describe('mergeOutputs', () => {
  const overview = { ...invoiceOutput, summary: 'Całość. Dwa zdania.' };

  it('takes the summary from the merge call and merges lists without duplicates', () => {
    const merged = mergeOutputs([contractOutput, contractOutput], overview);
    expect(merged.summary).toBe('Całość. Dwa zdania.');
    expect(merged.keyPoints).toEqual(invoiceOutput.keyPoints);
    expect(merged.document).toEqual(contractOutput.document);
    expect(merged.entities.people).toEqual(contractOutput.entities.people);
    expect(merged.dates).toEqual(contractOutput.dates);
    expect(merged.amounts).toHaveLength(contractOutput.amounts.length * 2);
  });

  it('takes the title and date from the first part that has them', () => {
    const noMeta = {
      ...contractOutput,
      document: { ...contractOutput.document, title: null, date: null },
    };
    const merged = mergeOutputs([noMeta, contractOutput], overview);
    expect(merged.document.title).toBe(contractOutput.document.title);
    expect(merged.document.date).toBe(contractOutput.document.date);
  });
});

describe('buildOverviewText', () => {
  it('contains the summaries and key points of the parts', () => {
    const text = buildOverviewText([contractOutput, invoiceOutput]);
    expect(text).toContain('[part 2 of 2]');
    expect(text).toContain(contractOutput.summary);
    expect(text).toContain(`- ${invoiceOutput.keyPoints[0]}`);
  });
});
