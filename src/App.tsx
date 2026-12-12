import { useState } from 'react';
import { FileDropzone } from './components/FileDropzone';
import { analyzeDocument } from './lib/analyze';
import { AppError } from './lib/errors';
import { extractText } from './lib/extractText';
import { errorMessage } from './lib/messages';
import type { AnalysisResult } from './lib/schema';
import { validateFile } from './lib/validateFile';
import { requestAnalysis } from './api/client';

type State =
  | { kind: 'idle' }
  | { kind: 'working'; step: string }
  | { kind: 'done'; result: AnalysisResult; ms: number }
  | { kind: 'error'; message: string };

/** M4: walidacja pliku → tekst → analiza z walidacją Zod → wynik JSON. Pełny UI w M5. */
export default function App() {
  const [state, setState] = useState<State>({ kind: 'idle' });

  async function handleFile(file: File) {
    const started = performance.now();
    try {
      setState({ kind: 'working', step: 'Sprawdzam plik…' });
      await validateFile(file);
      setState({ kind: 'working', step: 'Odczytuję tekst z PDF…' });
      const extracted = await extractText(file);
      // Skan bez warstwy tekstowej: nie wysyłamy pustego dokumentu do AI.
      if (extracted.pagesWithoutText.length === extracted.pages) throw new AppError('PDF_NO_TEXT');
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
      setState({ kind: 'error', message: errorMessage(e) });
    }
  }

  return (
    <main className="app">
      <h1>PDF Insight</h1>
      <FileDropzone onFile={handleFile} disabled={state.kind === 'working'} />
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
