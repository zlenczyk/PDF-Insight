import { HistoryEntrySchema, type AnalysisResult, type HistoryEntry } from './schema';

/** Wersja w kluczu: zmiana formatu wpisów nie psuje odczytu starych danych. */
export const HISTORY_KEY = 'pdf-insight:history:v1';
export const HISTORY_LIMIT = 10;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Pusta pamięć, gdy przeglądarka blokuje localStorage (sam dostęp rzuca wtedy SecurityError). */
const noStore: Store = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

function browserStore(): Store {
  try {
    return window.localStorage;
  } catch {
    return noStore;
  }
}

/** Odczyt historii; uszkodzone albo niepasujące do schematu wpisy są pomijane. */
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
 * Zapisuje listę. Przy przekroczeniu limitu pamięci (QuotaExceededError) usuwa najstarsze wpisy;
 * jeśli nawet jeden się nie mieści, historia nie jest zapisywana (aplikacja działa dalej).
 */
function persist(entries: HistoryEntry[], store: Store): HistoryEntry[] {
  for (let n = entries.length; n > 0; n--) {
    try {
      store.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, n)));
      return entries.slice(0, n);
    } catch {
      // Za mało miejsca: próbujemy z mniejszą liczbą wpisów.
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
