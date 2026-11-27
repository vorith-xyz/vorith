"use client";

import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, type Abi } from "viem";
import { ChainError, rpcBatchLoose, rpcCall } from "@/lib/client";
import { ERC20_ABI, ERC20_WRITE_ABI } from "@/lib/abi";
import type { DraftTx, Does } from "./decode";
import type { Facts } from "./diff";

/*
 * Chain facts for one review, read in the visitor's browser through the site relay (or the public RPC for call data the relay does
 * not serve). The dry run is eth_call of the exact drafted transaction from the sender, plus eth_estimateGas for the fee. No
 * sender = no dry run (said so), never a guess. Balance changes shown on the page are derived from the decoded transfer and only
 * claimed after a dry run passed.
 */

const ERR_ABI = [{ type: "error", name: "Error", inputs: [{ name: "message", type: "string" }] }] as const satisfies Abi;

const word = (raw: unknown) => (typeof raw === "string" && raw.length >= 66 ? BigInt(raw.slice(0, 66)) : null);

function revertText(e: unknown): string {
  if (e instanceof ChainError && e.data && e.data.length >= 10) {
    try {
      const d = decodeErrorResult({ abi: ERR_ABI, data: e.data as `0x${string}` });
      return `Reverts: ${String(d.args?.[0] ?? "").slice(0, 160)}`;
    } catch {
      return `Reverts with custom error ${e.data.slice(0, 10)}.`;
    }
  }
  const m = e instanceof Error ? e.message : String(e);
  return `Reverts: ${m.slice(0, 160)}`;
}

export type Sim = Facts & { gas: bigint | null; gasPriceWei: bigint | null; readAt: number };

export async function readFacts(tx: DraftTx, does: Does, sender: string | null, gasPriceWei: bigint | null): Promise<Sim> {
  const token = does.asset?.kind === "erc20" ? does.asset.address : null;
  const calls: { method: string; params: unknown[] }[] = [];
  const idx: Record<string, number> = {};
  const add = (key: string, method: string, params: unknown[]) => {
    idx[key] = calls.length;
    calls.push({ method, params });
  };
  if (does.counterparty) add("code", "eth_getCode", [does.counterparty, "latest"]);
  if (token && does.asset?.kind === "erc20" && !does.asset.known) {
    add("sym", "eth_call", [{ to: token, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "symbol" }) }, "latest"]);
    add("dec", "eth_call", [{ to: token, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "decimals" }) }, "latest"]);
  }
  if (sender) {
    add("eth", "eth_getBalance", [sender, "latest"]);
    if (token) add("bal", "eth_call", [{ to: token, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "balanceOf", args: [sender as `0x${string}`] }) }, "latest"]);
    if (token && does.counterparty && (does.kind === "approve" || does.kind === "increase-allowance" || does.kind === "decrease-allowance"))
      add("alw", "eth_call", [{ to: token, data: encodeFunctionData({ abi: ERC20_WRITE_ABI, functionName: "allowance", args: [sender as `0x${string}`, does.counterparty as `0x${string}`] }) }, "latest"]);
  }
  if (gasPriceWei === null) add("gp", "eth_gasPrice", []);
  const r = calls.length ? await rpcBatchLoose(calls).catch(() => calls.map(() => null)) : [];
  const at = (k: string) => (idx[k] === undefined ? undefined : r[idx[k]]);

  let tokenSymbol: string | null = null;
  let tokenDecimals: number | null = null;
  try {
    const s = at("sym");
    if (typeof s === "string" && s.length > 2) tokenSymbol = String(decodeFunctionResult({ abi: ERC20_ABI, functionName: "symbol", data: s as `0x${string}` })).slice(0, 16);
  } catch {
    tokenSymbol = null;
  }
  const d = word(at("dec"));
  if (d !== null && d <= 36n) tokenDecimals = Number(d);
  const code = at("code");
  const counterpartyIsContract = typeof code === "string" ? code.length > 2 : null;
  const ethWei = typeof at("eth") === "string" ? BigInt(at("eth") as string) : null;
  const balanceRaw = word(at("bal"));
  const currentAllowance = word(at("alw"));
  const gp = gasPriceWei ?? (typeof at("gp") === "string" ? BigInt(at("gp") as string) : null);

  let dryRun: Facts["dryRun"] = { status: "skipped", reason: "No sender address: connect a wallet or paste the address that would sign." };
  let gas: bigint | null = null;
  if (sender) {
    const call = { from: sender, to: tx.to, data: tx.data, ...(BigInt(tx.value || "0") > 0n ? { value: `0x${BigInt(tx.value).toString(16)}` } : {}) };
    try {
      await rpcCall<string>("eth_call", [call, "latest"]);
      dryRun = { status: "ok", reason: null };
      try {
        gas = BigInt(await rpcCall<string>("eth_estimateGas", [call]));
      } catch {
        gas = null;
      }
    } catch (e) {
      dryRun = e instanceof ChainError && e.final ? { status: "revert", reason: revertText(e) } : { status: "failed", reason: "The chain could not be reached for the dry run." };
    }
  }
  const feeWei = gas !== null && gp !== null ? gas * gp : null;
  return { sender, tokenSymbol, tokenDecimals, balanceRaw, ethWei, currentAllowance, feeWei, counterpartyIsContract, knownCounterparty: null, dryRun, gas, gasPriceWei: gp, readAt: Date.now() };
}
