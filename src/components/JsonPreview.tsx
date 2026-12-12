import { insightFileName } from '../lib/format';
import type { AnalysisResult } from '../lib/schema';

/** Podgląd JSON jako zwykły tekst (bez HTML z modelu) i pobranie pliku. */
export function JsonPreview({ result }: { result: AnalysisResult }) {
  const json = JSON.stringify(result, null, 2);

  function download() {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = insightFileName(result.document.fileName);
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-labelledby="json-title">
      <div className="row">
        <h3 id="json-title">JSON</h3>
        <button type="button" onClick={download}>
          Pobierz JSON
        </button>
      </div>
      <pre className="json" tabIndex={0} aria-label="Wynik analizy w formacie JSON">
        {json}
      </pre>
    </section>
  );
}
