import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verifyDeployment, match } from "./verify-lib.mjs";

const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
const A = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const VAULT = A(0x7a17);
const TX1 = `0x${"ab".repeat(32)}`;
const R = ART.VorithReviewVault;

function chain(over = {}) {
  const codes = { [VAULT]: R.runtime, ...over.codes };
  const txs = { [TX1]: { input: over.input ?? R.creation, to: over.to ?? null, created: over.created ?? VAULT, status: over.status ?? "0x1" } };
  return async (method, params) => {
    if (method === "eth_chainId") return over.chainId ?? "0x1237";
    if (method === "eth_getCode") return codes[params[0]] ?? "0x";
    if (method === "eth_getTransactionByHash") return txs[params[0]] ? { input: txs[params[0]].input, to: txs[params[0]].to } : null;
    if (method === "eth_getTransactionReceipt") return txs[params[0]] ? { status: txs[params[0]].status, contractAddress: txs[params[0]].created } : null;
    throw new Error(`unexpected ${method}`);
  };
}
const run = (over = {}, args = {}) => verifyDeployment({ vault: VAULT, vaultTx: TX1, rpc: chain(over), ART, ...args });

test("the vault has no immutables and matches its own runtime", () => {
  assert.equal(R.immutables.length, 0);
  assert.equal(match(ART, R.runtime), true);
});

test("a true deployment matches", async () => {
  const r = await run();
  assert.equal(r.ok, true, r.lines.join("\n"));
});

test("wrong chain, wrong code or no tx fail", async () => {
  assert.equal((await run({ chainId: "0x1" })).ok, false);
  assert.equal((await run({ codes: { [VAULT]: "0x6000" } })).ok, false);
  assert.equal((await run({}, { vaultTx: undefined })).ok, false);
});

test("creation tx must be this build, succeed, create the vault and have no recipient", async () => {
  assert.equal((await run({ input: R.creation + "00".repeat(32) })).ok, false);
  assert.equal((await run({ status: "0x0" })).ok, false);
  assert.equal((await run({ created: A(1) })).ok, false);
  assert.equal((await run({ to: A(2) })).ok, false);
});

test("an RPC failure is a FAIL, never a skip", async () => {
  const r = await verifyDeployment({ vault: VAULT, vaultTx: TX1, ART, rpc: async () => { throw new Error("down"); } });
  assert.equal(r.ok, false);
});
