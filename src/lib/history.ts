import { HistoryEntrySchema, type AnalysisResult, type HistoryEntry } from './schema';

/** Versioned key: a later format change will not break reading old entries. */
export const HISTORY_KEY = 'pdf-insight:history:v1';
export const HISTORY_LIMIT = 10;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Used when the browser blocks localStorage (accessing it then throws a SecurityError). */
const noStore: Store = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

function browserStore(): Store {
  try {
    return window.localStorage;
  } catch {
    return noStore;
  }
}

/** Entries are validated on read; broken or edited ones are skipped. */
export function loadHistory(store: Store = browserStore()): HistoryEntry[] {
  let raw: unknown;
  try {
    raw = JSON.parse(store.getItem(HISTORY_KEY) ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const parsed = HistoryEntrySchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * On QuotaExceededError the oldest entries are dropped; if not even one fits, history is not
 * saved and the app keeps working.
 */
function persist(entries: HistoryEntry[], store: Store): HistoryEntry[] {
  for (let n = entries.length; n > 0; n--) {
    try {
      store.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, n)));
      return entries.slice(0, n);
    } catch {
      // Storage full: try again with fewer entries.
    }
  }
  store.removeItem(HISTORY_KEY);
  return [];
}

export function addToHistory(
  result: AnalysisResult,
  store: Store = browserStore(),
  now = new Date(),
): HistoryEntry[] {
  const entry: HistoryEntry = { id: crypto.randomUUID(), savedAt: now.toISOString(), result };
  return persist([entry, ...loadHistory(store)].slice(0, HISTORY_LIMIT), store);
}

export function removeFromHistory(id: string, store: Store = browserStore()): HistoryEntry[] {
  return persist(
    loadHistory(store).filter((entry) => entry.id !== id),
    store,
  );
}

export function clearHistory(store: Store = browserStore()): void {
  store.removeItem(HISTORY_KEY);
}
