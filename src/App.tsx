import { useState, type ChangeEvent } from 'react';
import { extractText } from './lib/extractText';
import { requestAnalysis, ApiError } from './api/client';

type State =
  | { kind: 'idle' }
  | { kind: 'working'; step: string }
  | { kind: 'done'; output: string; ms: number }
  | { kind: 'error'; message: string };

/** Szkielet M1: wybór PDF → tekst (pdf.js) → Worker → surowa odpowiedź modelu. */
export default function App() {
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const started = performance.now();
    try {
      setState({ kind: 'working', step: 'Odczytuję tekst z PDF…' });
      const { text } = await extractText(file);
      setState({ kind: 'working', step: 'Analizuję dokument… (to może potrwać do 30 s)' });
      const content = await requestAnalysis(text);
      let output = content;
      try {
        output = JSON.stringify(JSON.parse(content), null, 2);
      } catch {
        // M1: pokazujemy surową treść; parsowanie i walidacja Zod dochodzą w M2.
      }
      setState({ kind: 'done', output, ms: Math.round(performance.now() - started) });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'UNKNOWN';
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
          <pre className="json">{state.output}</pre>
        </>
      )}
    </main>
  );
}
