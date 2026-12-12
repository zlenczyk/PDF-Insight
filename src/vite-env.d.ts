/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Publiczny adres Workera (np. https://pdf-insight-api.<subdomena>.workers.dev). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
