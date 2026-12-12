import { useState, type ChangeEvent } from 'react';
import { extractText } from './lib/extractText';
import { analyzeDocument, InvalidAiResponseError } from './lib/analyze';
import type { AnalysisResult } from './lib/schema';
import { requestAnalysis, ApiError } from './api/client';

type State =
  | { kind: 'idle' }
  | { kind: 'working'; step: string }
  | { kind: 'done'; result: AnalysisResult; ms: number }
  | { kind: 'error'; message: string };

/** Szkielet (M1–M2): wybór PDF → tekst → analiza z walidacją Zod → wynik JSON. Pełny UI w M5. */
export default function App() {
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const started = performance.now();
    try {
      setState({ kind: 'working', step: 'Odczytuję tekst z PDF…' });
      const extracted = await extractText(file);
      const result = await analyzeDocument(
        { ...extracted, fileName: file.name },
        {
          request: requestAnalysis,
          onAttempt: (attempt) =>
            setState({
              kind: 'working',
              step:
                attempt === 1
                  ? 'Analizuję dokument… (to może potrwać do 30 s)'
                  : 'Poprawiam odpowiedź AI (próba 2 z 2)…',
            }),
        },
      );
      setState({ kind: 'done', result, ms: Math.round(performance.now() - started) });
    } catch (e) {
      const code =
        e instanceof ApiError
          ? e.code
          : e instanceof InvalidAiResponseError
            ? e.message
            : 'UNKNOWN';
      setState({ kind: 'error', message: `Nie udało się przeanalizować pliku (${code}).` });
    }
  }

  return (
    <main className="app">
      <h1>PDF Insight</h1>
      <p>Wybierz plik PDF. Tekst z pliku zostanie wysłany do modelu AI (Cloudflare Workers AI).</p>
      <input
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleFile}
        disabled={state.kind === 'working'}
      />
      {state.kind === 'working' && <p role="status">{state.step}</p>}
      {state.kind === 'error' && <p role="alert">{state.message}</p>}
      {state.kind === 'done' && (
        <>
          <p role="status">Gotowe w {(state.ms / 1000).toFixed(1)} s.</p>
          <pre className="json">{JSON.stringify(state.result, null, 2)}</pre>
        </>
      )}
    </main>
  );
}
