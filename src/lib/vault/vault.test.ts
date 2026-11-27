import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTION_BITS, LIMITS, NOTE_BITS, POLICY_BITS, QUEUE_BITS, VIEW, N_FIRST_TIME } from "./bits";
import * as P from "./practice";

const MATH = readFileSync(new URL("../../../contracts/src/VorithPolicyMath.sol", import.meta.url), "utf8");
const VAULT = readFileSync(new URL("../../../contracts/src/VorithReviewVault.sol", import.meta.url), "utf8");

test("every reason bit matches the Solidity constant", () => {
  const consts = new Map<string, number>();
  for (const m of MATH.matchAll(/uint256 internal constant (\w+) = 1 << (\d+);/g)) consts.set(m[1], Number(m[2]));
  const all = [...QUEUE_BITS, ...NOTE_BITS, ...ACTION_BITS, ...POLICY_BITS];
  assert.equal(all.length, consts.size);
  for (const w of all) assert.equal(consts.get(w.key), w.bit, w.key);
});

test("limits match the Solidity constants", () => {
  const unit: Record<string, number> = { minutes: 60, hours: 3600, days: 86400 };
  for (const [k, v] of Object.entries(LIMITS)) {
    const m = new RegExp(`constant ${k} = (\\d+)(?: (minutes|hours|days))?;`).exec(MATH);
    assert.ok(m, k);
    assert.equal(Number(m[1]) * (m[2] ? unit[m[2]] : 1), v, k);
  }
});

test("view names follow the enum order", () => {
  const body = VAULT.match(/enum View \{([^}]+)\}/)?.[1] ?? "";
  const names = body.split(",").map((s) => s.trim()).filter(Boolean);
  assert.deepEqual(names.map((n) => n.replace("InReview", "In review")), [...VIEW]);
});

const A = "0x1111222233334444555566667777888899990000";
const H = "0x" + "ab".repeat(32);
const T = P.PRACTICE_TOKEN;

test("practice vault: first-time window, execute after it, then the short window", () => {
  let s = P.approve(P.freshState(1_800_000_000), T, 100n);
  const q = P.queue(s, T, A, 25n, H);
  assert.equal(q.bits, 0);
  s = q.state;
  const d = s.drafts[0];
  assert.equal(d.window, LIMITS.DEFAULT_NEW_WINDOW);
  assert.equal(P.execute(s, 1).bits, 1 << 3);
  s = P.advance(s, LIMITS.DEFAULT_NEW_WINDOW);
  s = P.execute(s, 1).state;
  assert.equal(s.received[A], 25n);
  const q2 = P.queue(s, T, A, 1n, H);
  assert.equal(q2.state.drafts[1].window, LIMITS.DEFAULT_KNOWN_WINDOW);
});

test("practice vault: cancel returns funds, expired can only be cancelled, nobody double-closes", () => {
  let s = P.approve(P.freshState(1_800_000_000), T, 100n);
  const before = s.balances[T];
  s = P.queue(s, T, A, 25n, H).state;
  s = P.advance(s, LIMITS.DEFAULT_NEW_WINDOW + LIMITS.EXECUTE_GRACE);
  assert.equal(P.viewOf(s, s.drafts[0]), "Expired");
  assert.equal(P.execute(s, 1).bits, 1 << 4);
  s = P.cancel(s, 1).state;
  assert.equal(s.balances[T], before);
  assert.equal(P.cancel(s, 1).bits, 1 << 2);
  assert.equal(P.cancel(s, 9).bits, 1);
});

test("practice vault: refusals match the contract (allowance, cap, cooldown) and loosening waits", () => {
  let s = P.freshState(1_800_000_000);
  const r0 = P.checkQueue(s, T, A, 5n, H);
  assert.equal(r0.bits & ~N_FIRST_TIME, 1 << 6);
  s = P.approve(s, T, 10n ** 12n);
  s = P.setRule(s, T, { maxPerDraft: 100n, cooldown: 3600 }).state;
  assert.equal(P.queue(s, T, A, 101n, H).bits, 1 << 4);
  s = P.queue(s, T, A, 100n, H).state;
  assert.equal(P.queue(s, T, A, 1n, H).bits, 1 << 5);
  const loose = P.setRule(s, T, { maxPerDraft: 0n, cooldown: 0 });
  assert.equal(loose.scheduledAt, s.now + LIMITS.DEFAULT_NEW_WINDOW);
  assert.equal(P.effectiveRule(loose.state, T).maxPerDraft, 100n);
  assert.equal(P.effectiveRule(P.advance(loose.state, LIMITS.DEFAULT_NEW_WINDOW), T).maxPerDraft, 0n);
  assert.equal(P.setWindows(s, 60, 3600).bits, 1);
  assert.equal(P.setWindows(s, 1800, 600).bits, 2 | 4);
  const longer = P.setWindows(s, 3600, 3 * 86400);
  assert.equal(longer.scheduledAt, null);
  const shorter = P.setWindows(longer.state, 300, 3600);
  assert.equal(shorter.scheduledAt, s.now + 3 * 86400);
});

test("practice state survives a storage round trip", () => {
  const s = P.queue(P.approve(P.freshState(1), T, 5n), T, A, 5n, H).state;
  assert.deepEqual(P.deserialize(P.serialize(s)), s);
});
