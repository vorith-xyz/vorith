import { LIMITS, N_FIRST_TIME, Q_REFUSALS } from "./bits";

/*
 * Practice vault: the same rules as VorithReviewVault (windows, first-time recipients, max per draft, cooldown, loosening that
 * waits, execute only between readyAt and expiresAt, cancel any time while queued) on play money with a practice clock that
 * can be moved forward. practice.test.ts runs the same scenarios the forge tests run. Sample data: nothing here is on chain.
 */

export type PDraft = { id: number; token: string; to: string; amount: bigint; draftHash: string; queuedAt: number; window: number; readyAt: number; expiresAt: number; firstTime: boolean; status: "Queued" | "Executed" | "Cancelled"; closedAt: number | null };
export type PRule = { maxPerDraft: bigint; cooldown: number };
export type PPending<T> = (T & { effectiveAt: number }) | null;

export type PState = {
  now: number;
  balances: Record<string, bigint>;
  allowance: Record<string, bigint>;
  held: Record<string, bigint>;
  drafts: PDraft[];
  known: string[];
  lastQueuedAt: Record<string, number>;
  windows: { known: number; fresh: number } | null;
  pendingWindows: PPending<{ known: number; fresh: number }>;
  rules: Record<string, PRule>;
  pendingRules: Record<string, PPending<PRule>>;
  received: Record<string, bigint>;
};

export const PRACTICE_TOKEN = "USDG";

export function freshState(now = Math.floor(Date.now() / 1000)): PState {
  return { now, balances: { [PRACTICE_TOKEN]: 1_000n * 10n ** 6n }, allowance: { [PRACTICE_TOKEN]: 0n }, held: {}, drafts: [], known: [], lastQueuedAt: {}, windows: null, pendingWindows: null, rules: {}, pendingRules: {}, received: {} };
}

export function effectiveWindows(s: PState) {
  if (s.pendingWindows && s.pendingWindows.effectiveAt <= s.now) return { known: s.pendingWindows.known, fresh: s.pendingWindows.fresh };
  return s.windows ?? { known: LIMITS.DEFAULT_KNOWN_WINDOW, fresh: LIMITS.DEFAULT_NEW_WINDOW };
}

export function effectiveRule(s: PState, token: string): PRule {
  const p = s.pendingRules[token];
  if (p && p.effectiveAt <= s.now) return { maxPerDraft: p.maxPerDraft, cooldown: p.cooldown };
  return s.rules[token] ?? { maxPerDraft: 0n, cooldown: 0 };
}

const openCount = (s: PState) => s.drafts.filter((d) => d.status === "Queued").length;

export function checkQueue(s: PState, token: string, to: string, amount: bigint, draftHash: string): { bits: number; window: number } {
  let bits = 0;
  if (amount === 0n) bits |= 1 << 0;
  if (amount > 2n ** 128n - 1n) bits |= 1 << 9;
  if (!/^0x[0-9a-f]{40}$/i.test(to) || /^0x0{40}$/i.test(to)) bits |= 1 << 1;
  if (!draftHash || /^0x0{64}$/.test(draftHash)) bits |= 1 << 10;
  const r = effectiveRule(s, token);
  if (r.maxPerDraft !== 0n && amount > r.maxPerDraft) bits |= 1 << 4;
  const last = s.lastQueuedAt[token] ?? 0;
  if (last !== 0 && r.cooldown !== 0 && s.now < last + r.cooldown) bits |= 1 << 5;
  if (openCount(s) >= LIMITS.MAX_OPEN) bits |= 1 << 8;
  if ((s.allowance[token] ?? 0n) < amount) bits |= 1 << 6;
  if ((s.balances[token] ?? 0n) < amount) bits |= 1 << 7;
  const first = !s.known.includes(to.toLowerCase());
  if (first) bits |= N_FIRST_TIME;
  const w = effectiveWindows(s);
  return { bits, window: first ? w.fresh : w.known };
}

function settle(s: PState, token: string | null): PState {
  const out = { ...s, pendingRules: { ...s.pendingRules }, rules: { ...s.rules } };
  if (out.pendingWindows && out.pendingWindows.effectiveAt <= out.now) {
    out.windows = { known: out.pendingWindows.known, fresh: out.pendingWindows.fresh };
    out.pendingWindows = null;
  }
  if (token) {
    const p = out.pendingRules[token];
    if (p && p.effectiveAt <= out.now) {
      out.rules[token] = { maxPerDraft: p.maxPerDraft, cooldown: p.cooldown };
      out.pendingRules[token] = null;
    }
  }
  return out;
}

export function approve(s: PState, token: string, amount: bigint): PState {
  return { ...s, allowance: { ...s.allowance, [token]: amount } };
}

export function queue(s0: PState, token: string, to: string, amount: bigint, draftHash: string): { state: PState; bits: number; id: number | null } {
  const { bits, window } = checkQueue(s0, token, to, amount, draftHash);
  if (bits & Q_REFUSALS) return { state: s0, bits: bits & Q_REFUSALS, id: null };
  const s = settle(s0, token);
  const id = s.drafts.length + 1;
  const d: PDraft = { id, token, to: to.toLowerCase(), amount, draftHash, queuedAt: s.now, window, readyAt: s.now + window, expiresAt: s.now + window + LIMITS.EXECUTE_GRACE, firstTime: (bits & N_FIRST_TIME) !== 0, status: "Queued", closedAt: null };
  return {
    id,
    bits: 0,
    state: {
      ...s,
      drafts: [...s.drafts, d],
      balances: { ...s.balances, [token]: (s.balances[token] ?? 0n) - amount },
      allowance: { ...s.allowance, [token]: (s.allowance[token] ?? 0n) - amount },
      held: { ...s.held, [token]: (s.held[token] ?? 0n) + amount },
      lastQueuedAt: { ...s.lastQueuedAt, [token]: s.now },
    },
  };
}

export function actionBits(s: PState, id: number, execute: boolean): number {
  const d = s.drafts.find((x) => x.id === id);
  if (!d) return 1 << 0;
  let bits = 0;
  if (d.status !== "Queued") bits |= 1 << 2;
  if (execute && d.status === "Queued") {
    if (s.now < d.readyAt) bits |= 1 << 3;
    if (s.now >= d.expiresAt) bits |= 1 << 4;
  }
  return bits;
}

export function execute(s: PState, id: number): { state: PState; bits: number } {
  const bits = actionBits(s, id, true);
  if (bits) return { state: s, bits };
  const d = s.drafts.find((x) => x.id === id)!;
  return {
    bits: 0,
    state: {
      ...s,
      drafts: s.drafts.map((x) => (x.id === id ? { ...x, status: "Executed", closedAt: s.now } : x)),
      held: { ...s.held, [d.token]: s.held[d.token] - d.amount },
      known: s.known.includes(d.to) ? s.known : [...s.known, d.to],
      received: { ...s.received, [d.to]: (s.received[d.to] ?? 0n) + d.amount },
    },
  };
}

export function cancel(s: PState, id: number): { state: PState; bits: number } {
  const bits = actionBits(s, id, false);
  if (bits) return { state: s, bits };
  const d = s.drafts.find((x) => x.id === id)!;
  return {
    bits: 0,
    state: {
      ...s,
      drafts: s.drafts.map((x) => (x.id === id ? { ...x, status: "Cancelled", closedAt: s.now } : x)),
      held: { ...s.held, [d.token]: s.held[d.token] - d.amount },
      balances: { ...s.balances, [d.token]: (s.balances[d.token] ?? 0n) + d.amount },
    },
  };
}

export function viewOf(s: PState, d: PDraft): "In review" | "Ready" | "Expired" | "Executed" | "Cancelled" {
  if (d.status === "Executed") return "Executed";
  if (d.status === "Cancelled") return "Cancelled";
  if (s.now >= d.expiresAt) return "Expired";
  if (s.now >= d.readyAt) return "Ready";
  return "In review";
}

export function windowBits(known: number, fresh: number) {
  let b = 0;
  if (known < LIMITS.MIN_KNOWN_WINDOW || known > LIMITS.MAX_WINDOW) b |= 1;
  if (fresh < LIMITS.MIN_NEW_WINDOW || fresh > LIMITS.MAX_WINDOW) b |= 2;
  if (fresh < known) b |= 4;
  return b;
}

export const ruleLoosens = (a: PRule, b: PRule) => (a.maxPerDraft !== 0n && (b.maxPerDraft === 0n || b.maxPerDraft > a.maxPerDraft)) || b.cooldown < a.cooldown;

export function setWindows(s0: PState, known: number, fresh: number): { state: PState; bits: number; scheduledAt: number | null } {
  const bits = windowBits(known, fresh);
  if (bits) return { state: s0, bits, scheduledAt: null };
  const s = settle(s0, null);
  const cur = effectiveWindows(s);
  if (known < cur.known || fresh < cur.fresh) {
    const at = s.now + cur.fresh;
    return { state: { ...s, pendingWindows: { known, fresh, effectiveAt: at } }, bits: 0, scheduledAt: at };
  }
  return { state: { ...s, windows: { known, fresh }, pendingWindows: null }, bits: 0, scheduledAt: null };
}

export function setRule(s0: PState, token: string, rule: PRule): { state: PState; bits: number; scheduledAt: number | null } {
  if (rule.cooldown > LIMITS.MAX_COOLDOWN) return { state: s0, bits: 8, scheduledAt: null };
  const s = settle(s0, token);
  const cur = s.rules[token] ?? { maxPerDraft: 0n, cooldown: 0 };
  if (ruleLoosens(cur, rule)) {
    const at = s.now + effectiveWindows(s).fresh;
    return { state: { ...s, pendingRules: { ...s.pendingRules, [token]: { ...rule, effectiveAt: at } } }, bits: 0, scheduledAt: at };
  }
  return { state: { ...s, rules: { ...s.rules, [token]: rule }, pendingRules: { ...s.pendingRules, [token]: null } }, bits: 0, scheduledAt: null };
}

export const advance = (s: PState, seconds: number): PState => ({ ...s, now: s.now + seconds });

/** JSON-safe form for localStorage (bigints as strings). */
export const serialize = (s: PState) => JSON.stringify(s, (_, v) => (typeof v === "bigint" ? `${v.toString()}n` : v));
export const deserialize = (t: string): PState => JSON.parse(t, (_, v) => (typeof v === "string" && /^\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v)) as PState;
