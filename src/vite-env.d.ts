/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public Worker URL; it ends up in the bundle, so it is not a secret. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
