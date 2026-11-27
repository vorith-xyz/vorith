import { decodeFunctionData, type Abi } from "viem";
import { CHAIN } from "@/config/brand";
import { ETH, byAddress, unknownToken, type Asset } from "./tokens";

/*
 * The "What this transaction does" side. Decodes a drafted transaction ({ to, data, value, chainId }) without trusting any
 * description that came with it. Known shapes: native ETH send, ERC-20 transfer / transferFrom / approve / increaseAllowance,
 * and VorithReviewVault.queue. Anything else is "unknown call data" and stays unknown.
 */

export type DraftTx = { to: string; data: string; value: string; chainId: number | null };

export type ActionKind = "native-send" | "transfer" | "transfer-from" | "approve" | "increase-allowance" | "decrease-allowance" | "vault-queue" | "unknown-call" | "invalid";

export type Does = {
  kind: ActionKind;
  /** Human words for the action. */
  label: string;
  asset: Asset | null;
  /** Raw integer amount in the asset's smallest unit (string), or null. */
  amountRaw: string | null;
  /** Who receives tokens (transfer) or may spend them (approve). */
  counterparty: string | null;
  /** transferFrom only: whose tokens move. */
  from: string | null;
  /** Native ETH attached (wei, string). */
  valueWei: string;
  /** Network of the draft: chain id as given (null = not stated). */
  chainId: number | null;
  /** Contract called (token, vault or unknown target). */
  target: string | null;
  selector: string | null;
  /** approve(…) with an amount of 2^255 or more. */
  unlimited: boolean;
  errors: string[];
};

const ABI = [
  { type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "transferFrom", stateMutability: "nonpayable", inputs: [{ name: "from", type: "address" }, { name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "increaseAllowance", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "added", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "decreaseAllowance", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "subtracted", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "queue", stateMutability: "nonpayable", inputs: [{ name: "token", type: "address" }, { name: "to", type: "address" }, { name: "amount", type: "uint256" }, { name: "draftHash", type: "bytes32" }], outputs: [{ type: "uint256" }] },
] as const satisfies Abi;

export const SELECTORS = { transfer: "0xa9059cbb", transferFrom: "0x23b872dd", approve: "0x095ea7b3", increaseAllowance: "0x39509351", decreaseAllowance: "0xa457c2d7", queue: "0x0e15b475" } as const;

const isAddr = (v: unknown): v is string => typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v);
const isHex = (v: string) => /^0x([0-9a-fA-F]{2})*$/.test(v);
const UNLIMITED = 2n ** 255n;
const tokenAt = (addr: string): Asset => byAddress(addr) ?? unknownToken(addr);

/** Reads a pasted draft: JSON { to, data, value, chainId } (value/chainId as decimal or hex). Returns null with a reason. */
export function readDraftJson(text: string): { tx: DraftTx | null; error: string | null } {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text.trim()) as Record<string, unknown>;
  } catch {
    return { tx: null, error: "The draft is not valid JSON. Expected { \"to\": \"0x…\", \"data\": \"0x…\", \"value\": \"0\", \"chainId\": 4663 }." };
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return { tx: null, error: "The draft must be one JSON object." };
  const to = o.to;
  if (!isAddr(to)) return { tx: null, error: "\"to\" must be a 0x address (40 hex characters)." };
  const data = typeof o.data === "string" ? o.data : typeof o.input === "string" ? o.input : "0x";
  if (!isHex(data)) return { tx: null, error: "\"data\" must be 0x-prefixed hex." };
  if (data.length > 20_002) return { tx: null, error: "\"data\" is longer than 10,000 bytes; Vorith reviews simple sends and approvals." };
  let value = 0n;
  try {
    if (o.value !== undefined && o.value !== null && o.value !== "") value = BigInt(String(o.value));
  } catch {
    return { tx: null, error: "\"value\" must be an integer amount of wei (decimal or 0x hex)." };
  }
  if (value < 0n) return { tx: null, error: "\"value\" cannot be negative." };
  let chainId: number | null = null;
  if (o.chainId !== undefined && o.chainId !== null && o.chainId !== "") {
    try {
      chainId = Number(BigInt(String(o.chainId)));
    } catch {
      return { tx: null, error: "\"chainId\" must be a number." };
    }
  }
  return { tx: { to: to.toLowerCase(), data: data.toLowerCase(), value: value.toString(), chainId }, error: null };
}

export function decodeDraft(tx: DraftTx, vault: string | null): Does {
  const base: Does = { kind: "invalid", label: "Invalid draft", asset: null, amountRaw: null, counterparty: null, from: null, valueWei: tx.value, chainId: tx.chainId, target: tx.to, selector: null, unlimited: false, errors: [] };
  if (!isAddr(tx.to)) return { ...base, errors: ["The draft has no valid destination address."] };
  if (!isHex(tx.data)) return { ...base, errors: ["The call data is not hex."] };
  const value = BigInt(tx.value || "0");
  if (tx.data === "0x" || tx.data === "") {
    return { ...base, kind: "native-send", label: "Send ETH", asset: ETH, amountRaw: value.toString(), counterparty: tx.to.toLowerCase(), target: null };
  }
  const selector = tx.data.slice(0, 10).toLowerCase();
  let decoded: { functionName: string; args: readonly unknown[] } | null = null;
  try {
    decoded = decodeFunctionData({ abi: ABI, data: tx.data as `0x${string}` }) as { functionName: string; args: readonly unknown[] };
  } catch {
    decoded = null;
  }
  const errors: string[] = [];
  if (decoded && tx.data.length !== 10 + 64 * decoded.args.length) errors.push("The call data has extra bytes after the arguments.");
  if (!decoded) return { ...base, kind: "unknown-call", label: "Unknown contract call", selector, errors: ["The call data matches none of the shapes Vorith decodes (ETH send, ERC-20 transfer / transferFrom / approve, vault queue)."] };
  const a = decoded.args;
  switch (decoded.functionName) {
    case "transfer":
      return { ...base, kind: "transfer", label: "Token transfer", asset: tokenAt(tx.to), counterparty: String(a[0]).toLowerCase(), amountRaw: String(a[1]), selector, errors };
    case "transferFrom":
      return { ...base, kind: "transfer-from", label: "Token transfer from another wallet", asset: tokenAt(tx.to), from: String(a[0]).toLowerCase(), counterparty: String(a[1]).toLowerCase(), amountRaw: String(a[2]), selector, errors };
    case "approve": {
      const amt = BigInt(a[1] as bigint);
      return { ...base, kind: "approve", label: "Spending approval (sets the allowance)", asset: tokenAt(tx.to), counterparty: String(a[0]).toLowerCase(), amountRaw: amt.toString(), unlimited: amt >= UNLIMITED, selector, errors };
    }
    case "increaseAllowance":
    case "decreaseAllowance": {
      // The amount is a DELTA on top of (or off) the current allowance: never comparable with an approve ask by itself.
      // The resulting total needs allowance(owner, spender) from the chain (Facts.currentAllowance); unlimited is judged there.
      const amt = BigInt(a[1] as bigint);
      const inc = decoded.functionName === "increaseAllowance";
      return { ...base, kind: inc ? "increase-allowance" : "decrease-allowance", label: inc ? "Allowance increase (adds to the existing allowance)" : "Allowance decrease", asset: tokenAt(tx.to), counterparty: String(a[0]).toLowerCase(), amountRaw: amt.toString(), unlimited: inc && amt >= UNLIMITED, selector, errors };
    }
    case "queue": {
      if (!vault || vault.toLowerCase() !== tx.to.toLowerCase()) {
        return { ...base, kind: "unknown-call", label: "Unknown contract call", selector, errors: ["The call looks like a vault queue, but the target is not Vorith's review vault."] };
      }
      return { ...base, kind: "vault-queue", label: "Queue a transfer in the review vault", asset: tokenAt(String(a[0])), counterparty: String(a[1]).toLowerCase(), amountRaw: String(a[2]), selector, errors };
    }
  }
  return { ...base, kind: "unknown-call", label: "Unknown contract call", selector };
}

export const chainName = (id: number | null) => (id === null ? "Not stated" : id === CHAIN.id ? `${CHAIN.name} (${CHAIN.id})` : `Chain ${id}`);
