import { test } from "node:test";
import assert from "node:assert/strict";
import { addEntry, attachTx, counts, decide, statusOf, PENDING_TTL_MS, MAX_ENTRIES, approvedRecipients, type Entry } from "./queue";

const tx = { to: "0x1111222233334444555566667777888899990000", data: "0x", value: "1", chainId: 4663 };
const mk = (id: string, createdAt: number, over: Partial<Entry> = {}): Entry => ({ id, createdAt, ask: "send", tx, source: "built-in", mismatches: 0, dangers: 0, summary: "", decision: "Pending", decidedAt: null, route: null, txHash: null, reason: null, practice: false, ...over });

test("pending expires after the TTL and cannot be decided any more", () => {
  const e = mk("a", 0);
  assert.equal(statusOf(e, PENDING_TTL_MS), "Pending");
  assert.equal(statusOf(e, PENDING_TTL_MS + 1), "Expired");
  const after = decide([e], "a", { decision: "Approved", txHash: "0x1" }, PENDING_TTL_MS + 1);
  assert.equal(after[0].decision, "Pending");
});

test("decisions are final", () => {
  let list = [mk("a", 0)];
  list = decide(list, "a", { decision: "Rejected", reason: "Amount is wrong" }, 10);
  list = decide(list, "a", { decision: "Approved", txHash: "0x1" }, 20);
  assert.equal(list[0].decision, "Rejected");
  assert.equal(list[0].reason, "Amount is wrong");
});

test("same draft reviewed again replaces its pending twin; list is capped", () => {
  let list = addEntry([], mk("a", 0));
  list = addEntry(list, mk("b", 1));
  assert.equal(list.length, 1);
  assert.equal(list[0].id, "b");
  for (let i = 0; i < MAX_ENTRIES + 5; i++) list = addEntry(list, mk(`x${i}`, i, { ask: `a${i}` }));
  assert.equal(list.length, MAX_ENTRIES);
});

test("counts and approved recipients (practice never counts)", () => {
  const list = [mk("a", 0, { decision: "Approved", route: "direct", txHash: "0x1" }), mk("b", 0, { decision: "Rejected" }), mk("c", 0), mk("d", 0, { decision: "Approved", route: "direct", txHash: "0x2", practice: true, tx: { ...tx, to: "0x2222222222222222222222222222222222222222" } })];
  assert.deepEqual(counts(list, 5), { Pending: 1, Approved: 2, Rejected: 1, Failed: 0, Expired: 0 });
  const s = approvedRecipients(list, (e) => e.tx.to);
  assert.deepEqual([...s], [tx.to]);
});

test("a reverted send is Failed and never a trusted recipient; a timed-out send stays Pending and does not expire", () => {
  let list = [mk("a", 0)];
  list = decide(list, "a", { decision: "Failed", route: "direct", txHash: "0xf", reason: "Reverted on chain" }, 5);
  assert.equal(statusOf(list[0], 5), "Failed");
  assert.equal(approvedRecipients(list, (e) => e.tx.to).size, 0);
  let p = attachTx([mk("b", 0)], "b", "0xabc", "direct");
  assert.equal(p[0].pendingTx, "0xabc");
  assert.equal(statusOf(p[0], PENDING_TTL_MS * 10), "Pending");
  assert.equal(approvedRecipients(p, (e) => e.tx.to).size, 0);
  p = decide(p, "b", { decision: "Approved", route: "direct", txHash: "0xabc" }, PENDING_TTL_MS * 10);
  assert.equal(approvedRecipients(p, (e) => e.tx.to).size, 1);
});

test("only direct, successful, non-practice sends count as paid recipients (vault queues can still be cancelled)", () => {
  const list = [
    mk("v", 0, { decision: "Approved", route: "vault", txHash: "0x1" }),
    mk("n", 0, { decision: "Approved", route: "direct", txHash: null }),
    mk("p", 0, { decision: "Approved", route: null, practice: true }),
  ];
  assert.equal(approvedRecipients(list, (e) => e.tx.to).size, 0);
  assert.deepEqual(counts(list, 1).Approved, 3);
});
