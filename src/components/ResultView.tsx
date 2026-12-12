import type { AnalysisResult } from '../lib/schema';
import { formatAmount, formatDate } from '../lib/format';

/** Lista albo informacja o braku danych (brief: brak danych to [] / null, nie zgadywanie). */
function List({ items, empty = 'Brak w dokumencie.' }: { items: string[]; empty?: string }) {
  if (!items.length) return <p className="muted">{empty}</p>;
  return (
    <ul>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

export function ResultView({ result }: { result: AnalysisResult }) {
  const { document: doc } = result;
  return (
    <article className="result" aria-labelledby="result-title">
      <header>
        <h2 id="result-title">{doc.title ?? doc.fileName}</h2>
        <dl className="meta">
          <div>
            <dt>Typ</dt>
            <dd>{doc.type}</dd>
          </div>
          <div>
            <dt>Data</dt>
            <dd>{doc.date ? formatDate(doc.date) : 'brak'}</dd>
          </div>
          <div>
            <dt>Język</dt>
            <dd>{doc.language}</dd>
          </div>
          <div>
            <dt>Strony</dt>
            <dd>{doc.pages}</dd>
          </div>
          <div>
            <dt>Plik</dt>
            <dd className="break">{doc.fileName}</dd>
          </div>
        </dl>
      </header>

      {result.warnings.length > 0 && (
        <section className="warning" aria-labelledby="warnings-title">
          <h3 id="warnings-title">Uwaga: dokument zawiera instrukcje dla AI</h3>
          <p>Model ich nie wykonał. Sprawdź ten fragment dokumentu:</p>
          <List items={result.warnings} />
        </section>
      )}

      <section>
        <h3>Podsumowanie</h3>
        <p>{result.summary}</p>
      </section>

      <section>
        <h3>Najważniejsze punkty</h3>
        <List items={result.keyPoints} />
      </section>

      <div className="columns">
        <section>
          <h3>Organizacje</h3>
          <List items={result.entities.organizations} />
        </section>
        <section>
          <h3>Osoby</h3>
          <List items={result.entities.people} />
        </section>
      </div>

      <section>
        <h3>Kwoty</h3>
        {result.amounts.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Kwota</th>
                  <th scope="col">Kontekst</th>
                </tr>
              </thead>
              <tbody>
                {result.amounts.map((a, i) => (
                  <tr key={i}>
                    <td className="nowrap">{formatAmount(a.value, a.currency)}</td>
                    <td>{a.context}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">Brak w dokumencie.</p>
        )}
      </section>

      <section>
        <h3>Daty</h3>
        {result.dates.length ? (
          <ul>
            {result.dates.map((d, i) => (
              <li key={i}>
                <time dateTime={d.date}>{formatDate(d.date)}</time>: {d.context}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Brak w dokumencie.</p>
        )}
      </section>

      <section>
        <h3>Słowa kluczowe</h3>
        {result.keywords.length ? (
          <ul className="tags">
            {result.keywords.map((k, i) => (
              <li key={i}>{k}</li>
            ))}
          </ul>
        ) : (
          <p className="muted">Brak.</p>
        )}
      </section>
    </article>
  );
}
