// How the app's own `/api/*` calls leave the app. Default: the browser's fetch (a server answers them, "BFF mode").
// Direct mode (no server) replaces it with the in-browser core (see ../direct/install.ts). One seam, no patching of window.fetch.
export type Transport = (input: string, init?: RequestInit) => Promise<Response>;

let current: Transport = (input, init) => fetch(input, init);

export const transport: Transport = (input, init) => current(input, init);
export const setTransport = (t: Transport): void => {
  current = t;
};
export const resetTransport = (): void => {
  current = (input, init) => fetch(input, init);
};
