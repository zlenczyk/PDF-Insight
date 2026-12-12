import type { HistoryEntry } from '../lib/schema';

interface Props {
  entries: HistoryEntry[];
  onOpen: (entry: HistoryEntry) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

const savedAtFormat = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'short',
  timeStyle: 'short',
});

/** Ostatnie analizy zapisane w tej przeglądarce (localStorage). */
export function HistoryList({ entries, onOpen, onRemove, onClear }: Props) {
  if (!entries.length) return null;
  return (
    <section className="history" aria-labelledby="history-title">
      <div className="row">
        <h2 id="history-title">Ostatnie analizy</h2>
        <button type="button" className="secondary" onClick={onClear}>
          Wyczyść historię
        </button>
      </div>
      <p className="hint">Zapisane tylko w tej przeglądarce.</p>
      <ul>
        {entries.map((entry) => {
          const doc = entry.result.document;
          return (
            <li key={entry.id}>
              <button type="button" className="link" onClick={() => onOpen(entry)}>
                {doc.title ?? doc.fileName}
              </button>{' '}
              <span className="muted">
                ({doc.fileName}, {savedAtFormat.format(new Date(entry.savedAt))})
              </span>{' '}
              <button
                type="button"
                className="secondary"
                onClick={() => onRemove(entry.id)}
                aria-label={`Usuń z historii: ${doc.fileName}`}
              >
                Usuń
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
