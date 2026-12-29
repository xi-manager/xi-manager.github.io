// Tiny registry of "this screen has unsaved edits" so the global Refresh button can ask before it discards them.
const dirty = new Set<symbol>();

/** Marks/unmarks one owner (a SaveBar instance). */
export function markDirty(owner: symbol, isDirty: boolean): void {
  if (isDirty) dirty.add(owner);
  else dirty.delete(owner);
}

export const hasUnsaved = (): boolean => dirty.size > 0;
