import { httpApi } from './http';
import { mockApi } from './mock';
import type { XiManagerApi } from './types';

export const MOCK = import.meta.env.VITE_MOCK === '1';

/** The app talks to this single object: real BFF client, or the fixture-backed mock when VITE_MOCK=1. */
export const api: XiManagerApi = MOCK ? mockApi : httpApi;

export { ApiError, onUnauthorized } from './http';
export * from './types';
