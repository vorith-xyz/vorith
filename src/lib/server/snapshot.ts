import "server-only";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { ETH_USD_FEED, USDG } from "@/config/dex";
import { CONTRACTS, vaultLive } from "@/config/contracts";
import { FEED_ABI } from "@/lib/abi";
import { rpcBatch } from "@/lib/server/chainread";

/* Light live facts for every page: head block, its time, block time over the last 100,000 blocks, gas price, Chainlink ETH/USD,
 * USDG supply and code, and the review vault (code, drafts queued so far, USDG held for open drafts) once it is deployed. */

export type ChainSnapshot = {
  block: number | null;
  time: number | null;
  blockSeconds: number | null;
  gasPriceWei: string | null;
  ethUsd: { price: number; updatedAt: number; feed: string } | null;
  vault: { address: string; hasCode: boolean; drafts: number | null; heldUsdg: string | null } | null;
  usdg: { address: string; hasCode: boolean; supply: string | null } | null;
  readAt: number;
};

const SPAN = 100_000;

export async function readSnapshot(): Promise<ChainSnapshot> {
  const feed = { address: ETH_USD_FEED, decimals: 8 };
  const head = await rpcBatch<unknown>([{ method: "eth_getBlockByNumber", params: ["latest", false] }]).catch(() => [null]);
  const blk = head[0] as { number?: string; timestamp?: string } | null;
  const n = blk?.number ? Number(BigInt(blk.number)) : null;
  const calls = [
    { method: "eth_gasPrice", params: [] },
    { method: "eth_call", params: [{ to: feed.address, data: encodeFunctionData({ abi: FEED_ABI, functionName: "latestRoundData" }) }, "latest"] },
    ...(n !== null ? [{ method: "eth_getBlockByNumber", params: [`0x${Math.max(0, n - SPAN).toString(16)}`, false] }] : []),
    { method: "eth_getCode", params: [USDG.address, "latest"] },
    { method: "eth_call", params: [{ to: USDG.address, data: "0x18160ddd" }, "latest"] },
    ...(vaultLive()
      ? [
          { method: "eth_getCode", params: [CONTRACTS.vault, "latest"] },
          { method: "eth_call", params: [{ to: CONTRACTS.vault, data: "0xac42c91c" }, "latest"] },
          { method: "eth_call", params: [{ to: CONTRACTS.vault, data: `0x32f750ff${USDG.address.slice(2).padStart(64, "0")}` }, "latest"] },
        ]
      : []),
  ];
  const r = await rpcBatch<unknown>(calls).catch(() => calls.map(() => null));
  const time = blk?.timestamp ? Number(BigInt(blk.timestamp)) : null;
  let ethUsd: ChainSnapshot["ethUsd"] = null;
  try {
    if (typeof r[1] === "string" && r[1].length > 2) {
      const [, answer, , updatedAt] = decodeFunctionResult({ abi: FEED_ABI, functionName: "latestRoundData", data: r[1] as `0x${string}` });
      if (answer > 0n) ethUsd = { price: Number(answer) / 10 ** feed.decimals, updatedAt: Number(updatedAt), feed: feed.address };
    }
  } catch {
    ethUsd = null;
  }
  const old = n !== null ? (r[2] as { timestamp?: string } | null) : null;
  const blockSeconds = time !== null && old?.timestamp ? (time - Number(BigInt(old.timestamp))) / SPAN : null;
  const has = (x: unknown) => typeof x === "string" && x.length > 2;
  return {
    block: n,
    time,
    blockSeconds,
    gasPriceWei: typeof r[0] === "string" ? BigInt(r[0]).toString() : null,
    ethUsd,
    usdg: { address: USDG.address, hasCode: has(r[n !== null ? 3 : 2]), supply: typeof r[n !== null ? 4 : 3] === "string" && (r[n !== null ? 4 : 3] as string).length > 2 ? BigInt(r[n !== null ? 4 : 3] as string).toString() : null },
    vault: vaultLive()
      ? {
          address: CONTRACTS.vault,
          hasCode: has(r[n !== null ? 5 : 4]),
          drafts: has(r[n !== null ? 6 : 5]) ? Number(BigInt(r[n !== null ? 6 : 5] as string)) : null,
          heldUsdg: has(r[n !== null ? 7 : 6]) ? BigInt(r[n !== null ? 7 : 6] as string).toString() : null,
        }
      : null,
    readAt: Date.now(),
  };
}
