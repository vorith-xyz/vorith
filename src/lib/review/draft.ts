import { encodeFunctionData, keccak256, toBytes, type Abi } from "viem";
import { CHAIN } from "@/config/brand";
import type { Ask } from "./parse";
import { draftable } from "./parse";
import type { DraftTx } from "./decode";
import type { Asset } from "./tokens";

/*
 * Built-in drafter: the deterministic counterpart of "an AI drafts". It turns a complete ask into exactly one transaction and
 * nothing else (no extra approvals, no unlimited amounts). Drafts from any outside assistant are pasted instead and go through
 * the same decoder and diff.
 */

const ERC20 = [
  { type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const satisfies Abi;

/** Decimal string -> integer in the smallest unit. Refuses more decimals than the asset has (never rounds). */
export function toRaw(amount: string, decimals: number): bigint | null {
  if (!/^\d+(\.\d+)?$/.test(amount)) return null;
  const [whole, frac = ""] = amount.split(".");
  if (frac.length > decimals) return null;
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt((frac + "0".repeat(decimals)).slice(0, decimals) || "0");
}

/** Integer in the smallest unit -> decimal string without trailing zeros. */
export function fromRaw(raw: bigint | string, decimals: number): string {
  const v = BigInt(raw);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole.toString()}${frac ? `.${frac}` : ""}`;
}

export type BuiltDraft = { tx: DraftTx | null; reason: string | null };

export function buildDraft(ask: Ask, decimals: number | null = ask.asset?.decimals ?? null): BuiltDraft {
  if (!draftable(ask) || !ask.asset || !ask.amount || !ask.counterparty) return { tx: null, reason: ask.questions[0] ?? "The request is not complete." };
  if (decimals === null) return { tx: null, reason: "The token's decimals are not known yet (read from the chain first)." };
  const raw = toRaw(ask.amount, decimals);
  if (raw === null) return { tx: null, reason: `${ask.asset.symbol === "?" ? "This token" : ask.asset.symbol} has ${decimals} decimals; the amount has more.` };
  const to = ask.counterparty as `0x${string}`;
  if (ask.kind === "transfer" && ask.asset.kind === "native") {
    return { tx: { to, data: "0x", value: raw.toString(), chainId: CHAIN.id }, reason: null };
  }
  const asset = ask.asset as Extract<Asset, { kind: "erc20" }>;
  const data = encodeFunctionData({ abi: ERC20, functionName: ask.kind === "approve" ? "approve" : "transfer", args: [to, raw] });
  return { tx: { to: asset.address, data, value: "0", chainId: CHAIN.id }, reason: null };
}

/** keccak256 of the reviewed draft: the ask text and the transaction, in a fixed key order. Stored with a vault queue. */
export function draftHash(askRaw: string, tx: DraftTx): `0x${string}` {
  const canonical = JSON.stringify({ v: 1, ask: askRaw, tx: { chainId: tx.chainId, data: tx.data.toLowerCase(), to: tx.to.toLowerCase(), value: tx.value } });
  return keccak256(toBytes(canonical));
}
