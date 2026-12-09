/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** «1» para servir los glifos del mapa como JSON en base64 (alojamientos sin .pbf). */
  readonly VITE_GLYPHS_AS_JSON?: string;
}
