/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SCANNER_URL?: string;
  readonly VITE_SCANNER_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
