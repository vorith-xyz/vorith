import { readDraftJson, type DraftTx } from "./decode";

/*
 * Review links: /review#d=<base64url JSON> with { v: 1, ask, tx: { to, data, value, chainId } }. The draft rides in the URL
 * fragment, which browsers do not send to the server, so a link built by an assistant opens straight into the diff without the
 * site storing anything. Strict on the way in: unknown version, oversize or malformed payloads are refused.
 */

export const MAX_LINK_BYTES = 6_000;

const b64url = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
};

export function encodeReview(ask: string, tx: DraftTx): string {
  return `d=${b64url(JSON.stringify({ v: 1, ask: ask.slice(0, 400), tx }))}`;
}

export function reviewPath(ask: string, tx: DraftTx) {
  return `/review#${encodeReview(ask, tx)}`;
}

export function decodeReview(fragment: string): { ask: string; tx: DraftTx } | { error: string } {
  const f = fragment.replace(/^#/, "");
  const m = /^d=([A-Za-z0-9_-]+)$/.exec(f);
  if (!m) return { error: "The link does not carry a draft." };
  if (m[1].length > MAX_LINK_BYTES) return { error: "The link is too long to be a single send or approval." };
  let o: { v?: unknown; ask?: unknown; tx?: unknown };
  try {
    o = JSON.parse(unb64url(m[1])) as typeof o;
  } catch {
    return { error: "The link is damaged (not valid base64url JSON)." };
  }
  if (o.v !== 1) return { error: "Unknown link version." };
  if (typeof o.ask !== "string") return { error: "The link has no request text." };
  const r = readDraftJson(JSON.stringify(o.tx ?? null));
  if (!r.tx) return { error: r.error ?? "The link's transaction is malformed." };
  return { ask: o.ask.slice(0, 400), tx: r.tx };
}
