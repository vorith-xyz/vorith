"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { storageKey } from "@/config/storage";
import { addEntry, attachTx, decide, type Entry } from "./queue";

/* The review queue in this browser's localStorage (a per-visitor convenience: it is not shared and not on chain). */

const KEY = storageKey("queue", "v1");
const EVT = "vr-queue";

function raw(): string {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return memory;
  }
}
let memory = "[]";

function parse(text: string): Entry[] {
  try {
    const list = JSON.parse(text) as Entry[];
    return Array.isArray(list) ? list.filter((e) => e && typeof e.id === "string" && e.tx && typeof e.tx.to === "string") : [];
  } catch {
    return [];
  }
}

function save(list: Entry[]) {
  const text = JSON.stringify(list);
  memory = text;
  try {
    localStorage.setItem(KEY, text);
  } catch {
    // storage refused (private mode): the queue lives in memory for this page only
  }
  window.dispatchEvent(new Event(EVT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useQueue() {
  const text = useSyncExternalStore(subscribe, raw, () => null);
  const list = useMemo(() => (text === null ? [] : parse(text)), [text]);
  const add = useCallback((e: Entry) => save(addEntry(parse(raw()), e)), []);
  const settle = useCallback((id: string, d: Parameters<typeof decide>[2]) => save(decide(parse(raw()), id, d)), []);
  const pend = useCallback((id: string, hash: string, route: Entry["route"]) => save(attachTx(parse(raw()), id, hash, route)), []);
  const remove = useCallback((id: string) => save(parse(raw()).filter((e) => e.id !== id)), []);
  const clear = useCallback(() => save([]), []);
  return { list, ready: text !== null, add, settle, pend, remove, clear };
}
