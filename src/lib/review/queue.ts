import type { DraftTx } from "./decode";

/*
 * The review queue: every draft that reached the diff, with its decision. Pure functions here; the browser keeps the list in
 * localStorage (src/lib/review/useQueue.ts). Statuses:
 *   Pending   reviewed, no decision yet
 *   Approved  signed in the wallet (direct send or vault queue), with the tx hash
 *   Rejected  turned down by the person (with the reason they picked)
 *   Failed    signed, but the transaction reverted on chain (never counts as a trusted recipient)
 *   Expired   left Pending past PENDING_TTL: a stale draft must be reviewed again (chain state moves on)
 */

export const PENDING_TTL_MS = 30 * 60 * 1000;
export const MAX_ENTRIES = 200;

export type Source = "built-in" | "pasted" | "sample" | "link";
export type Decision = "Pending" | "Approved" | "Rejected" | "Failed";
export type Status = Decision | "Expired";

export type Entry = {
  id: string;
  createdAt: number;
  ask: string;
  tx: DraftTx;
  source: Source;
  mismatches: number;
  dangers: number;
  summary: string;
  decision: Decision;
  decidedAt: number | null;
  /** Approved: how it was signed and the transaction hash. */
  route: "direct" | "vault" | "practice-vault" | null;
  txHash: string | null;
  /** Pending with a transaction sent but no receipt yet (wallet signed, wait timed out). */
  pendingTx?: string | null;
  /** Rejected / Failed: the reason. */
  reason: string | null;
  /** Sample data (practice) entries are never mixed up with signed ones. */
  practice: boolean;
};

// A Pending entry with a sent transaction never expires on its own: its outcome is on chain and must be looked up.
export const statusOf = (e: Entry, now = Date.now()): Status => (e.decision === "Pending" && !e.pendingTx && now - e.createdAt > PENDING_TTL_MS ? "Expired" : e.decision);

export function addEntry(list: Entry[], e: Entry): Entry[] {
  // The same ask + tx reviewed again replaces its Pending twin instead of piling up.
  const twin = list.findIndex((x) => x.decision === "Pending" && x.ask === e.ask && x.tx.to === e.tx.to && x.tx.data === e.tx.data && x.tx.value === e.tx.value && x.tx.chainId === e.tx.chainId);
  const rest = twin >= 0 ? list.filter((_, i) => i !== twin) : list;
  return [e, ...rest].slice(0, MAX_ENTRIES);
}

/** Records a sent transaction whose receipt did not arrive in time: the entry stays Pending with the hash shown. */
export function attachTx(list: Entry[], id: string, txHash: string, route: Entry["route"]): Entry[] {
  return list.map((e) => (e.id === id && e.decision === "Pending" ? { ...e, pendingTx: txHash, route } : e));
}

export function decide(list: Entry[], id: string, d: { decision: "Approved" | "Rejected" | "Failed"; route?: Entry["route"]; txHash?: string | null; reason?: string | null }, now = Date.now()): Entry[] {
  return list.map((e) => {
    if (e.id !== id) return e;
    if (statusOf(e, now) !== "Pending") return e; // decisions are final; an expired draft must be reviewed again
    return { ...e, decision: d.decision, decidedAt: now, route: d.route ?? null, txHash: d.txHash ?? null, reason: d.reason ?? null };
  });
}

export function counts(list: Entry[], now = Date.now()): Record<Status, number> {
  const c: Record<Status, number> = { Pending: 0, Approved: 0, Rejected: 0, Failed: 0, Expired: 0 };
  for (const e of list) c[statusOf(e, now)] += 1;
  return c;
}

/**
 * Recipients this browser has really paid (lower case): a second, local signal for "first time to this address". Only direct
 * sends that were Approved with a successful receipt count. Failed, Pending (incl. timed-out), practice and vault entries do
 * not (a vault draft can still be cancelled; the vault's own knownRecipient covers executed ones).
 */
export function approvedRecipients(list: Entry[], counterparty: (e: Entry) => string | null): Set<string> {
  const s = new Set<string>();
  for (const e of list) if (e.decision === "Approved" && e.route === "direct" && e.txHash && !e.practice) {
    const c = counterparty(e);
    if (c) s.add(c.toLowerCase());
  }
  return s;
}

export const REJECT_REASONS = ["Amount is wrong", "Recipient is wrong", "Wrong asset or network", "I did not ask for this", "Changed my mind"] as const;

export function newId(now = Date.now()) {
  return `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
