import type { FileEntry } from "./api";

export const SORT_KEYS = ["name", "modified", "size", "type"] as const;
export type SortKey = typeof SORT_KEYS[number];
export type SortOptions = { key: SortKey; ascending: boolean; foldersFirst: boolean };
export const DEFAULT_SORT: SortOptions = { key: "name", ascending: true, foldersFirst: true };
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function readSort(raw: string | null): SortOptions {
  try {
    const data = JSON.parse(raw ?? "null");
    if (data && SORT_KEYS.includes(data.key) &&
        typeof data.ascending === "boolean" && typeof data.foldersFirst === "boolean") {
      return { key: data.key, ascending: data.ascending, foldersFirst: data.foldersFirst };
    }
  } catch { /* invalid saved preference */ }
  return { ...DEFAULT_SORT };
}

export function sortStorageKey(pane: "left" | "right"): string {
  return "nkf_sort_" + pane;
}

export function fileType(entry: FileEntry): string {
  return entry.is_dir ? "Folder" : entry.extension ? entry.extension.toUpperCase() : "File";
}

export function sortEntries(entries: readonly FileEntry[], options: SortOptions): FileEntry[] {
  return [...entries].sort((a, b) => {
    if (options.foldersFirst && a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
    // Directory size is not recursively calculated; unknown sizes/dates are last.
    if (options.key === "size" && a.is_dir !== b.is_dir) return a.is_dir ? 1 : -1;
    if (options.key === "modified" && Boolean(a.modified_ms) !== Boolean(b.modified_ms))
      return a.modified_ms ? -1 : 1;
    const byName = natural.compare(a.name, b.name);
    let primary = 0;
    switch (options.key) {
      case "name": primary = byName; break;
      case "size": primary = a.size - b.size; break;
      case "modified": primary = a.modified_ms - b.modified_ms; break;
      case "type": primary = natural.compare(fileType(a), fileType(b)); break;
    }
    return (options.ascending ? primary : -primary) || byName ||
      (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  });
}
