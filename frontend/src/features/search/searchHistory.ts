// The user's recent searches, newest first, kept in this browser's localStorage (like the cart, it needs
// no account). The header search shows them when it opens, and marks suggestions the user searched before.
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "keyhub.recent-searches";
const MAX_ENTRIES = 8;

let entries: string[] = load();
const listeners = new Set<() => void>();

function load(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string" && v.trim() !== "") : [];
  } catch {
    return [];
  }
}

function save(next: string[]) {
  entries = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or disabled: history still works until the tab closes.
  }
  listeners.forEach((notify) => notify());
}

window.addEventListener("storage", (e) => {
  if (e.key === STORAGE_KEY) {
    entries = load();
    listeners.forEach((notify) => notify());
  }
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Recent searches, most recent first. */
export function useSearchHistory(): string[] {
  return useSyncExternalStore(subscribe, () => entries);
}

/** Records a search. Searching the same thing again moves it to the top instead of adding a copy. */
export function addToHistory(term: string) {
  const trimmed = term.trim();
  if (!trimmed) return;
  const key = foldForMatch(trimmed);
  save([trimmed, ...entries.filter((e) => foldForMatch(e) !== key)].slice(0, MAX_ENTRIES));
}

export function removeFromHistory(term: string) {
  save(entries.filter((e) => e !== term));
}

export function clearHistory() {
  save([]);
}

/** "  Pokémon   Scarlet " → "pokemon scarlet": what two searches are compared by (like the API's search). */
export function foldForMatch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // drop accents
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}
