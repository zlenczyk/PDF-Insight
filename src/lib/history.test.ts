import { describe, expect, it } from 'vitest';
import { umowaOutput } from './__fixtures__/modelOutputs';
import {
  addToHistory,
  clearHistory,
  HISTORY_KEY,
  HISTORY_LIMIT,
  loadHistory,
  removeFromHistory,
} from './history';
import { ResultSchema } from './schema';

const result = ResultSchema.parse({
  ...umowaOutput,
  document: { ...umowaOutput.document, fileName: 'umowa.pdf', pages: 12, pagesWithoutText: [] },
});

function memoryStore(quotaChars = Infinity) {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > quotaChars) throw new DOMException('full', 'QuotaExceededError');
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key),
  };
}

describe('history', () => {
  it('zapisuje i odczytuje wpisy, najnowszy pierwszy', () => {
    const store = memoryStore();
    addToHistory(result, store);
    addToHistory({ ...result, summary: 'Druga analiza. Ma dwa zdania.' }, store);
    const entries = loadHistory(store);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.result.summary).toBe('Druga analiza. Ma dwa zdania.');
  });

  it(`trzyma maks. ${HISTORY_LIMIT} wpisów`, () => {
    const store = memoryStore();
    for (let i = 0; i < HISTORY_LIMIT + 3; i++) addToHistory(result, store);
    expect(loadHistory(store)).toHaveLength(HISTORY_LIMIT);
  });

  it('pomija uszkodzone wpisy i niepoprawny JSON', () => {
    const store = memoryStore();
    const [good] = addToHistory(result, store);
    store.data.set(HISTORY_KEY, JSON.stringify([good, { id: 'x', result: { summary: 1 } }, 42]));
    expect(loadHistory(store)).toEqual([good]);
    store.data.set(HISTORY_KEY, '{nie json');
    expect(loadHistory(store)).toEqual([]);
  });

  it('przy braku miejsca usuwa najstarsze wpisy zamiast rzucać błąd', () => {
    const oneEntry = JSON.stringify(addToHistory(result, memoryStore())).length;
    const store = memoryStore(oneEntry * 2.5);
    for (let i = 0; i < 5; i++) addToHistory(result, store);
    expect(loadHistory(store)).toHaveLength(2);
  });

  it('usuwa pojedynczy wpis i czyści historię', () => {
    const store = memoryStore();
    addToHistory(result, store);
    const [newest] = addToHistory(result, store);
    expect(removeFromHistory(newest?.id ?? '', store)).toHaveLength(1);
    clearHistory(store);
    expect(loadHistory(store)).toEqual([]);
  });
});
