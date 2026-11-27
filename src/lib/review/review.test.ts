import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAsk, draftable } from "./parse";
import { decodeDraft, readDraftJson, SELECTORS } from "./decode";
import { buildDraft, draftHash, fromRaw, toRaw } from "./draft";
import { review, lookalike, NO_FACTS, type Facts } from "./diff";
import { SAMPLES, SAMPLE_LOOKALIKE, SAMPLE_RECIPIENT } from "./samples";
import { decodeReview, encodeReview, reviewPath } from "./link";
import { USDG, WETH } from "@/config/dex";

const R = "0x1111222233334444555566667777888899990000";

test("parser: plain send", () => {
  const a = parseAsk(`Send 25 USDG to ${R}`);
  assert.equal(a.kind, "transfer");
  assert.equal(a.amount, "25");
  assert.equal(a.asset?.symbol, "USDG");
  assert.equal(a.counterparty, R);
  assert.equal(a.network, null);
  assert.deepEqual(a.questions, []);
  assert.ok(draftable(a));
});

test("parser: commas, decimals, ETH, pay-first order", () => {
  assert.equal(parseAsk(`transfer 1,000.25 usdg to ${R}`).amount, "1000.25");
  const e = parseAsk(`pay ${R} 0.5 eth`);
  assert.equal(e.asset?.kind, "native");
  assert.equal(e.amount, "0.5");
  assert.equal(e.counterparty, R);
});

test("parser: vague and shorthand amounts become questions, never guesses", () => {
  for (const t of [`send all my USDG to ${R}`, `send 1k USDG to ${R}`, `send half my eth to ${R}`]) {
    const a = parseAsk(t);
    assert.equal(a.amount, null, t);
    assert.ok(a.questions.some((q) => /exact/i.test(q)), t);
    assert.equal(draftable(a), false);
  }
});

test("parser: unknown symbol asks for a contract address; token 0x… is accepted", () => {
  const a = parseAsk(`send 10 PEPE to ${R}`);
  assert.equal(a.asset, null);
  assert.equal(a.unknownSymbol, "pepe");
  assert.ok(a.questions.some((q) => /contract address/.test(q)));
  const b = parseAsk(`send 10 token 0x${"ab".repeat(20)} to ${R}`);
  assert.equal(b.asset?.kind, "erc20");
  assert.equal(b.counterparty, R);
});

test("parser: missing recipient, two recipients, other network", () => {
  assert.ok(parseAsk("send 5 USDG").questions.some((q) => /which address/i.test(q)));
  const two = parseAsk(`send 5 USDG to ${R} and ${R.replace("1111", "2222")}`);
  assert.equal(two.counterparty, R);
  const both = parseAsk(`send 5 USDG ${R} ${R.replace("1111", "2222")}`);
  assert.equal(both.counterparty, null);
  const base = parseAsk(`send 5 USDG to ${R} on Base`);
  assert.equal(base.network, "Base");
  assert.equal(draftable(base), false);
});

test("parser: balance and approve", () => {
  const b = parseAsk("check my USDG balance");
  assert.equal(b.kind, "balance");
  assert.equal(b.owner, "self");
  assert.equal(b.asset?.symbol, "USDG");
  const o = parseAsk(`what is the WETH balance of ${R}`);
  assert.equal(o.owner, R);
  const ap = parseAsk(`approve 100 USDG for ${R}`);
  assert.equal(ap.kind, "approve");
  assert.equal(ap.counterparty, R);
  assert.ok(parseAsk(`approve 1 ETH for ${R}`).questions.some((q) => /cannot be approved/.test(q)));
});

test("units: exact, never rounded", () => {
  assert.equal(toRaw("25", 6), 25_000_000n);
  assert.equal(toRaw("0.000001", 6), 1n);
  assert.equal(toRaw("0.0000001", 6), null);
  assert.equal(fromRaw(25_500_000n, 6), "25.5");
  assert.equal(fromRaw(0n, 18), "0");
});

test("built-in drafter builds exactly the asked transfer and the diff is clean", () => {
  const a = parseAsk(`send 25 USDG to ${R}`);
  const { tx } = buildDraft(a);
  assert.ok(tx);
  assert.equal(tx.to, USDG.address);
  assert.ok(tx.data.startsWith(SELECTORS.transfer));
  const d = decodeDraft(tx, null);
  assert.equal(d.kind, "transfer");
  assert.equal(d.amountRaw, "25000000");
  const r = review(a, d);
  assert.equal(r.mismatches, 0, JSON.stringify(r.rows));
});

test("decoder: native send, approve unlimited, transferFrom, unknown, extra bytes, vault only at the vault", () => {
  assert.equal(decodeDraft({ to: R, data: "0x", value: "5", chainId: 4663 }, null).kind, "native-send");
  const ap = SAMPLES.find((s) => s.id === "approve")!;
  const d = decodeDraft(ap.tx, null);
  assert.equal(d.kind, "approve");
  assert.equal(d.unlimited, true);
  const tf = decodeDraft({ to: USDG.address, data: `${SELECTORS.transferFrom}${"0".repeat(24)}${R.slice(2)}${"0".repeat(24)}${R.slice(2)}${"0".repeat(63)}1`, value: "0", chainId: 4663 }, null);
  assert.equal(tf.kind, "transfer-from");
  assert.equal(decodeDraft({ to: R, data: "0xdeadbeef", value: "0", chainId: 4663 }, null).kind, "unknown-call");
  const ok = buildDraft(parseAsk(`send 1 USDG to ${R}`)).tx!;
  assert.ok(decodeDraft({ ...ok, data: ok.data + "00" }, null).errors.length > 0);
  const vault = "0x9999999999999999999999999999999999999999";
  const q = `${SELECTORS.queue}${"0".repeat(24)}${USDG.address.slice(2)}${"0".repeat(24)}${R.slice(2)}${"0".repeat(62)}64${"ab".repeat(32)}`;
  assert.equal(decodeDraft({ to: vault, data: q, value: "0", chainId: 4663 }, vault).kind, "vault-queue");
  assert.equal(decodeDraft({ to: R, data: q, value: "0", chainId: 4663 }, vault).kind, "unknown-call");
});

test("readDraftJson: strict", () => {
  assert.ok(readDraftJson(`{"to":"${R}","data":"0x","value":"0x10","chainId":"0x1237"}`).tx?.chainId === 4663);
  assert.ok(readDraftJson("nope").error);
  assert.ok(readDraftJson(`{"to":"0x12","data":"0x"}`).error);
  assert.ok(readDraftJson(`{"to":"${R}","data":"0xzz"}`).error);
  assert.ok(readDraftJson(`{"to":"${R}","value":"-1"}`).error);
});

test("every sample catches exactly what its card says", () => {
  const want: Record<string, string[]> = { clean: [], tenx: ["amount"], approve: ["action", "amount", "counterparty"], lookalike: ["counterparty"], asset: ["asset"], chain: ["network"], eth: ["amount"] };
  for (const s of SAMPLES) {
    const r = review(parseAsk(s.ask), decodeDraft(s.tx, null));
    const bad = r.rows.filter((x) => x.status === "mismatch").map((x) => x.key).sort();
    assert.deepEqual(bad, want[s.id].sort(), s.id);
  }
  const look = review(parseAsk(SAMPLES[0].ask), decodeDraft(SAMPLES.find((s) => s.id === "lookalike")!.tx, null));
  assert.ok(look.rows.find((r) => r.key === "counterparty")?.note?.includes("Lookalike"));
  assert.ok(lookalike(SAMPLE_RECIPIENT, SAMPLE_LOOKALIKE));
  const tenx = review(parseAsk(SAMPLES[0].ask), decodeDraft(SAMPLES[1].tx, null));
  assert.ok(tenx.rows.find((r) => r.key === "amount")?.note?.startsWith("10×"));
});

test("warnings: balance, revert, contract recipient, first time, ether attached", () => {
  const a = parseAsk(`send 25 USDG to ${R}`);
  const tx = buildDraft(a).tx!;
  const facts: Facts = { ...NO_FACTS, sender: R, balanceRaw: 1_000_000n, ethWei: 10n ** 15n, feeWei: 10n ** 12n, counterpartyIsContract: true, knownCounterparty: false, dryRun: { status: "revert", reason: "transfer amount exceeds balance" } };
  const ids = review(a, decodeDraft(tx, null), facts).warnings.map((w) => w.id);
  for (const id of ["balance", "revert", "contract", "new"]) assert.ok(ids.includes(id), id);
  const withValue = review(a, decodeDraft({ ...tx, value: "1" }, null));
  assert.ok(withValue.warnings.some((w) => w.id === "value"));
  assert.equal(withValue.rows.find((r) => r.key === "value")?.status, "mismatch");
  const sorted = review(a, decodeDraft(tx, null), facts).warnings.map((w) => w.severity);
  assert.deepEqual(sorted, [...sorted].sort((x, y) => ["danger", "warn", "info"].indexOf(x) - ["danger", "warn", "info"].indexOf(y)));
});

test("same symbol, other contract is called out", () => {
  const a = parseAsk(`send 25 USDG to ${R}`);
  const fake = "0x5fc5000000000000000000000000000000d168aa";
  const tx = { ...buildDraft(a).tx!, to: fake };
  const r = review(a, decodeDraft(tx, null), { ...NO_FACTS, tokenSymbol: "USDG", tokenDecimals: 6 });
  const row = r.rows.find((x) => x.key === "asset")!;
  assert.equal(row.status, "mismatch");
  assert.match(row.note ?? "", /Same symbol/);
});

test("WETH draft for a USDG ask is an asset mismatch", () => {
  const r = review(parseAsk(`send 25 USDG to ${R}`), decodeDraft({ to: WETH, data: buildDraft(parseAsk(`send 25 USDG to ${R}`)).tx!.data, value: "0", chainId: 4663 }, null));
  assert.equal(r.rows.find((x) => x.key === "asset")?.status, "mismatch");
});

test("draft hash: stable, sensitive to every field", () => {
  const tx = buildDraft(parseAsk(`send 25 USDG to ${R}`)).tx!;
  const h = draftHash("send 25 USDG", tx);
  assert.equal(h, draftHash("send 25 USDG", { ...tx, to: tx.to.toUpperCase().replace("0X", "0x") }));
  assert.notEqual(h, draftHash("send 26 USDG", tx));
  assert.notEqual(h, draftHash("send 25 USDG", { ...tx, value: "1" }));
  assert.notEqual(h, draftHash("send 25 USDG", { ...tx, chainId: 1 }));
});

test("review links round-trip and refuse junk", () => {
  const tx = SAMPLES[1].tx;
  const enc = encodeReview("send 25 USDG", tx);
  const back = decodeReview(`#${enc}`);
  assert.ok(!("error" in back));
  assert.deepEqual(back.tx, { ...tx, to: tx.to.toLowerCase(), data: tx.data.toLowerCase() });
  assert.ok(reviewPath("x", tx).startsWith("/review#d="));
  assert.ok("error" in decodeReview("#d=!!!"));
  assert.ok("error" in decodeReview("#x=abc"));
  assert.ok("error" in decodeReview(`#d=${btoa(JSON.stringify({ v: 2, ask: "a", tx })).replace(/=+$/, "")}`));
  assert.ok("error" in decodeReview(`#d=${"A".repeat(7000)}`));
});

const SPENDER = "0x3f2e9b1c0d4a5e6f7081a2b3c4d5e6f708192a3b";
const allowanceCall = (sel: string, raw: bigint) => ({ to: USDG.address, data: `${sel}${"0".repeat(24)}${SPENDER.slice(2)}${raw.toString(16).padStart(64, "0")}`, value: "0", chainId: 4663 });

test("increaseAllowance is its own kind and never matches an approve ask", () => {
  const ask = parseAsk(`approve 50 USDG for ${SPENDER}`);
  const d = decodeDraft(allowanceCall(SELECTORS.increaseAllowance, 50_000_000n), null);
  assert.equal(d.kind, "increase-allowance");
  const r = review(ask, d);
  assert.equal(r.rows.find((x) => x.key === "action")?.status, "mismatch");
  assert.equal(r.rows.find((x) => x.key === "amount")?.status, "mismatch");
  assert.match(r.rows.find((x) => x.key === "amount")!.does, /total unknown/);
  assert.ok(r.warnings.some((w) => w.id === "increase" && w.severity === "danger"));
});

test("increaseAllowance shows the resulting total from the on-chain allowance and judges unlimited on the total", () => {
  const ask = parseAsk(`approve 50 USDG for ${SPENDER}`);
  const d = decodeDraft(allowanceCall(SELECTORS.increaseAllowance, 50_000_000n), null);
  const r = review(ask, d, { ...NO_FACTS, currentAllowance: 1_000_000_000n });
  assert.match(r.rows.find((x) => x.key === "amount")!.does, /\+50 USDG → total 1050 USDG/);
  assert.ok(!r.warnings.some((w) => w.id === "unlimited"));
  const big = review(ask, d, { ...NO_FACTS, currentAllowance: 2n ** 255n });
  assert.ok(big.warnings.some((w) => w.id === "unlimited"));
  assert.match(big.rows.find((x) => x.key === "amount")!.does, /total Unlimited/);
});

test("decreaseAllowance is decoded, floors at zero and is not the asked action", () => {
  const d = decodeDraft(allowanceCall(SELECTORS.decreaseAllowance, 80_000_000n), null);
  assert.equal(d.kind, "decrease-allowance");
  const r = review(parseAsk(`approve 50 USDG for ${SPENDER}`), d, { ...NO_FACTS, currentAllowance: 50_000_000n });
  assert.equal(r.rows.find((x) => x.key === "action")?.status, "mismatch");
  assert.match(r.rows.find((x) => x.key === "amount")!.does, /total 0 USDG/);
  assert.ok(r.warnings.some((w) => w.id === "decrease"));
});

test("plain approve still matches its ask exactly", () => {
  const ask = parseAsk(`approve 50 USDG for ${SPENDER}`);
  const r = review(ask, decodeDraft(allowanceCall(SELECTORS.approve, 50_000_000n), null));
  assert.equal(r.mismatches, 0, JSON.stringify(r.rows));
});
