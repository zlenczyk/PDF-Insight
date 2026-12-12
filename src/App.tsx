import { useState } from 'react';
import { requestAnalysis } from './api/client';
import { FileDropzone } from './components/FileDropzone';
import { HistoryList } from './components/HistoryList';
import { JsonPreview } from './components/JsonPreview';
import { PageNotice } from './components/PageNotice';
import { ResultView } from './components/ResultView';
import { analyzeDocument } from './lib/analyze';
import { AppError } from './lib/errors';
import { extractPageTexts } from './lib/pdf';
import { MAX_OCR_PAGES, recognizePages } from './lib/ocr';
import { hasText, toDocumentText } from './lib/pages';
import { addToHistory, clearHistory, loadHistory, removeFromHistory } from './lib/history';
import { errorMessage, isRetryable } from './lib/messages';
import type { AnalysisResult } from './lib/schema';
import { validateFile } from './lib/validateFile';

type State =
  | { kind: 'idle' }
  | { kind: 'working'; step: string }
  /**
   * seconds: czas analizy; file: plik do OCR stron bez tekstu (brak dla wyniku z historii);
   * ocrPages: strony odczytane przez OCR.
   */
  | { kind: 'done'; result: AnalysisResult; seconds?: number; file?: File; ocrPages?: number[] }
  /** retryFile: plik do ponowienia bez ponownego wyboru (null, gdy ponawianie nie ma sensu). */
  | { kind: 'error'; message: string; retryFile: File | null };

export default function App() {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [history, setHistory] = useState(() => loadHistory());
  /** withOcr: rozpoznaj strony bez tekstu (przycisk przy częściowym skanie). */
  async function analyze(file: File, withOcr = false) {
    const started = performance.now();
    try {
      setState({ kind: 'working', step: 'Sprawdzam plik…' });
      await validateFile(file);
      setState({ kind: 'working', step: 'Odczytuję tekst z PDF…' });
      const pageTexts = await extractPageTexts(file);
      const emptyPages = pageTexts.flatMap((text, i) => (hasText(text) ? [] : [i + 1]));
      // OCR automatycznie tylko dla PDF-a w całości bez tekstu; przy częściowym — na żądanie.
      const ocrPages: number[] = [];
      if (emptyPages.length && (withOcr || emptyPages.length === pageTexts.length)) {
        const recognized = await recognizePages(file, emptyPages, (done, total) =>
          setState({
            kind: 'working',
            step: `Rozpoznaję tekst ze skanu (OCR), strona ${done} z ${total}… Pierwsze uruchomienie pobiera ok. 10 MB danych.`,
          }),
        );
        for (const [n, text] of recognized) {
          if (!hasText(text)) continue;
          pageTexts[n - 1] = text;
          ocrPages.push(n);
        }
      }
      const extracted = toDocumentText(pageTexts, ocrPages);
      // Skan bez rozpoznanego tekstu: nie wysyłamy pustego dokumentu do AI.
      if (extracted.pagesWithoutText.length === extracted.pages) throw new AppError('PDF_NO_TEXT');
      setState({ kind: 'working', step: 'Analizuję dokument z pomocą AI…' });
      const result = await analyzeDocument(
        { ...extracted, fileName: file.name },
        {
          request: requestAnalysis,
          onProgress: (progress) =>
            setState({
              kind: 'working',
              step:
                progress.kind === 'retry'
                  ? 'Odpowiedź AI była niepoprawna. Ponawiam analizę (próba 2 z 2)…'
                  : progress.kind === 'parts'
                    ? `Długi dokument: analizuję ${progress.total} części równolegle…`
                    : 'Łączę wyniki części w jedno podsumowanie…',
            }),
        },
      );
      setState({
        kind: 'done',
        result,
        seconds: (performance.now() - started) / 1000,
        file,
        ocrPages,
      });
      setHistory(addToHistory(result));
    } catch (e) {
      setState({
        kind: 'error',
        message: errorMessage(e),
        retryFile: isRetryable(e) ? file : null,
      });
    }
  }

  const busy = state.kind === 'working';

  return (
    <main className="app">
      <header>
        <h1>PDF Insight</h1>
        <p className="lead">
          Wgraj PDF (umowę, fakturę, ofertę, raport), a dostaniesz krótkie podsumowanie i dane w
          formacie JSON.
        </p>
      </header>

      <FileDropzone onFile={analyze} disabled={busy} />
      <p className="hint">
        Plik jest czytany w przeglądarce. Do analizy trafia tylko wyodrębniony tekst: jest wysyłany
        do modelu AI w Cloudflare Workers AI i nie jest zapisywany na serwerze.
      </p>

      <div aria-live="polite">
        {state.kind === 'working' && (
          <p className="status" role="status">
            <span className="spinner" aria-hidden="true" />
            {state.step}
            <span className="muted"> Zwykle trwa to 10–30 s.</span>
          </p>
        )}
        {state.kind === 'done' && state.seconds !== undefined && (
          <p className="status" role="status">
            Gotowe w {state.seconds.toFixed(1)} s.
          </p>
        )}
      </div>

      {state.kind === 'error' && (
        <div className="error" role="alert">
          <p>{state.message}</p>
          {state.retryFile && (
            <button type="button" onClick={() => state.retryFile && analyze(state.retryFile)}>
              Spróbuj ponownie
            </button>
          )}
        </div>
      )}

      {state.kind === 'idle' && (
        <p className="empty">Nie wybrano jeszcze pliku. Wynik analizy pojawi się tutaj.</p>
      )}

      {state.kind === 'done' && (
        <>
          <PageNotice
            pages={state.result.document.pagesWithoutText}
            ocrPages={state.ocrPages ?? []}
            maxOcrPages={MAX_OCR_PAGES}
            onOcr={
              state.file && !state.ocrPages?.length
                ? () => state.file && analyze(state.file, true)
                : undefined
            }
          />
          <ResultView result={state.result} />
          <JsonPreview result={state.result} />
        </>
      )}

      <HistoryList
        entries={history}
        onOpen={(entry) => {
          setState({ kind: 'done', result: entry.result });
          window.scrollTo({ top: 0 });
        }}
        onRemove={(id) => setHistory(removeFromHistory(id))}
        onClear={() => {
          clearHistory();
          setHistory([]);
        }}
      />
    </main>
  );
}
