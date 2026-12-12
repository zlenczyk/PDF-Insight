import { describe, expect, it } from 'vitest';
import { invoiceOutput, umowaOutput } from './__fixtures__/modelOutputs';
import { buildOverviewText, mergeOutputs, splitIntoChunks } from './chunking';

const page = (n: number, chars: number) => `[page ${n}]\n${'a'.repeat(chars)}`;

describe('splitIntoChunks', () => {
  it('nie dzieli krótkiego tekstu', () => {
    const text = [page(1, 10), page(2, 10)].join('\n\n');
    expect(splitIntoChunks(text, 100)).toEqual([text]);
  });

  it('dzieli po granicach stron i nie przekracza limitu', () => {
    const text = [1, 2, 3, 4, 5].map((n) => page(n, 40)).join('\n\n');
    const chunks = splitIntoChunks(text, 100);
    expect(chunks.every((c) => c.length <= 100)).toBe(true);
    expect(chunks.every((c) => c.startsWith('[page '))).toBe(true);
    expect(chunks.join('\n\n')).toBe(text);
  });

  it('dzieli na sztywno stronę dłuższą niż limit', () => {
    const chunks = splitIntoChunks(page(1, 250), 100);
    expect(chunks).toHaveLength(3);
    expect(chunks.join('')).toBe(page(1, 250));
  });
});

describe('mergeOutputs', () => {
  const overview = { ...invoiceOutput, summary: 'Całość. Dwa zdania.' };

  it('bierze podsumowanie z wywołania scalającego i łączy listy bez duplikatów', () => {
    const merged = mergeOutputs([umowaOutput, umowaOutput], overview);
    expect(merged.summary).toBe('Całość. Dwa zdania.');
    expect(merged.keyPoints).toEqual(invoiceOutput.keyPoints);
    expect(merged.document).toEqual(umowaOutput.document);
    expect(merged.entities.people).toEqual(umowaOutput.entities.people);
    expect(merged.dates).toEqual(umowaOutput.dates);
    expect(merged.amounts).toHaveLength(umowaOutput.amounts.length * 2);
  });

  it('bierze tytuł i datę z pierwszej części, która je ma', () => {
    const noMeta = {
      ...umowaOutput,
      document: { ...umowaOutput.document, title: null, date: null },
    };
    const merged = mergeOutputs([noMeta, umowaOutput], overview);
    expect(merged.document.title).toBe(umowaOutput.document.title);
    expect(merged.document.date).toBe(umowaOutput.document.date);
  });
});

describe('buildOverviewText', () => {
  it('zawiera streszczenia i punkty kolejnych części', () => {
    const text = buildOverviewText([umowaOutput, invoiceOutput]);
    expect(text).toContain('[part 2 of 2]');
    expect(text).toContain(umowaOutput.summary);
    expect(text).toContain(`- ${invoiceOutput.keyPoints[0]}`);
  });
});
