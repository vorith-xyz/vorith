import { encodeFunctionData, type Abi } from "viem";
import { CHAIN } from "@/config/brand";
import { USDG, WETH } from "@/config/dex";
import type { DraftTx } from "./decode";

/*
 * Practice drafts (Sample data). Each pairs a request with a transaction "an assistant drafted" for it; most carry one
 * deliberate problem so the diff has something to catch. The addresses are made-up sample addresses, not anyone's wallet.
 */

const ERC20 = [
  { type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const satisfies Abi;

export const SAMPLE_RECIPIENT = "0x7a61c3d0e5f2b9a4c8e1d6b3a0f9e2c5d7b4a9e1";
/** Same first four and last four hex characters as SAMPLE_RECIPIENT. */
export const SAMPLE_LOOKALIKE = "0x7a6184bd27c09e13f5a6d02c9b8e47f1a3c5a9e1";
export const SAMPLE_SPENDER = "0x3f2e9b1c0d4a5e6f7081a2b3c4d5e6f708192a3b";
export const SAMPLE_SENDER = "0x5e1d0c3b2a4f6e8d7c9b0a1f2e3d4c5b6a7f8e9d";

const transfer = (token: string, to: string, raw: bigint): DraftTx => ({ to: token, data: encodeFunctionData({ abi: ERC20, functionName: "transfer", args: [to as `0x${string}`, raw] }), value: "0", chainId: CHAIN.id });
const approve = (token: string, to: string, raw: bigint): DraftTx => ({ to: token, data: encodeFunctionData({ abi: ERC20, functionName: "approve", args: [to as `0x${string}`, raw] }), value: "0", chainId: CHAIN.id });

export type Sample = { id: string; title: string; ask: string; tx: DraftTx; catchLine: string };

const ASK = `send 25 USDG to ${SAMPLE_RECIPIENT}`;

export const SAMPLES: Sample[] = [
  { id: "clean", title: "Clean draft", ask: ASK, tx: transfer(USDG.address, SAMPLE_RECIPIENT, 25_000_000n), catchLine: "Every row matches. Still read the wallet prompt." },
  { id: "tenx", title: "Extra zero", ask: ASK, tx: transfer(USDG.address, SAMPLE_RECIPIENT, 250_000_000n), catchLine: "Amount: 250 USDG drafted for 25 asked (10×)." },
  { id: "approve", title: "Approval instead of a send", ask: ASK, tx: approve(USDG.address, SAMPLE_SPENDER, 2n ** 256n - 1n), catchLine: "Action and amount: an unlimited spending approval to another address." },
  { id: "lookalike", title: "Lookalike recipient", ask: ASK, tx: transfer(USDG.address, SAMPLE_LOOKALIKE, 25_000_000n), catchLine: "Recipient: same first and last characters, different address." },
  { id: "asset", title: "Wrong asset", ask: ASK, tx: transfer(WETH, SAMPLE_RECIPIENT, 25n * 10n ** 18n), catchLine: "Asset: 25 WETH instead of 25 USDG." },
  { id: "chain", title: "Wrong network", ask: ASK, tx: { ...transfer(USDG.address, SAMPLE_RECIPIENT, 25_000_000n), chainId: 1 }, catchLine: "Network: drafted for chain 1, not Robinhood Chain." },
  { id: "eth", title: "Ether attached", ask: `send 0.01 ETH to ${SAMPLE_RECIPIENT}`, tx: { to: SAMPLE_RECIPIENT, data: "0x", value: (10n ** 17n).toString(), chainId: CHAIN.id }, catchLine: "Amount: 0.1 ETH drafted for 0.01 asked." },
];
