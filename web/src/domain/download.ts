// Browser-only helpers to hand a Blob to the user (CSV and PNG). No network, no dependency.

/** Downloads `blob` as `name` through a temporary link. Returns false where there is no DOM. */
export function downloadBlob(blob: Blob, name: string): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** CSV text (already starting with the BOM) as a UTF-8 file. */
export const downloadCsv = (name: string, text: string): boolean => downloadBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), name);

export type ShareResult = 'shared' | 'downloaded' | 'cancelled' | 'failed';

/** Web Share API with a file when the browser supports it; otherwise the file is downloaded. */
export async function shareOrDownload(blob: Blob, name: string, title: string, text?: string): Promise<ShareResult> {
  const file = typeof File === 'function' ? new File([blob], name, { type: blob.type }) : null;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (file && nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title, text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // any other failure: fall back to the download below
    }
  }
  return downloadBlob(blob, name) ? 'downloaded' : 'failed';
}
