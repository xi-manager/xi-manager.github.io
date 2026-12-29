export interface VirtualRequest { method: string; url: string; headers: Record<string, string>; bodyText?: string }
export interface VirtualResult { status: number; body: string; type: string; extra: Record<string, string> }
export interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export interface CoreOptions { storage: StorageLike; sessionStorage?: StorageLike; onLogin?: () => void; fetch?: typeof fetch; upstream?: string; clientName?: string; version?: string; repoUrl?: string }
export function createCore(opts: CoreOptions): { handle(req: VirtualRequest): Promise<VirtualResult>; startBackground(): void; stopBackground(): void; _state(): unknown };
