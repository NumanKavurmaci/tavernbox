/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Address of the game server, e.g. the tunnel URL. Empty means "same origin". */
  readonly VITE_SERVER_URL?: string;
  /** Set for the shared website, whose directory (api/where) knows the server of each table. */
  readonly VITE_DIRECTORY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
