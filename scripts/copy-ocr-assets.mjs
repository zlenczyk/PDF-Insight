// Copies the OCR engine and language data from the pinned npm packages into public/ocr, so the
// app serves them from its own origin instead of a CDN. Runs before `dev` and `build`.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const OUT = 'public/ocr';
// createWorker() defaults to the LSTM-only engine; the worker picks one core by CPU features.
const CORES = [
  'tesseract-core-relaxedsimd-lstm',
  'tesseract-core-simd-lstm',
  'tesseract-core-lstm',
];
const LANGUAGES = ['pol', 'eng'];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/core`, { recursive: true });
mkdirSync(`${OUT}/lang`, { recursive: true });

cpSync('node_modules/tesseract.js/dist/worker.min.js', `${OUT}/worker.min.js`);
for (const core of CORES) {
  cpSync(`node_modules/tesseract.js-core/${core}.wasm.js`, `${OUT}/core/${core}.wasm.js`);
}
// "best_int" is the data set that tesseract.js uses for the LSTM-only engine.
for (const lang of LANGUAGES) {
  cpSync(
    `node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,
    `${OUT}/lang/${lang}.traineddata.gz`,
  );
}
