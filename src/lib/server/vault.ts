import "server-only";
import { decodeEventLog, encodeEventTopics, type Abi } from "viem";
import { CONTRACTS, vaultLive } from "@/config/contracts";
import { VAULT_ABI } from "@/lib/abi";
import { VIEW } from "@/lib/vault/bits";
import { headBlock, logReader, memo, reads, type RawLog } from "@/lib/server/chainread";
import { scanBack } from "@/lib/logscan";

/* Server reads of VorithReviewVault: one wallet's drafts and policy (from the contract's own views), and the recent public
 * activity (from its events, scanned in windows the node accepts). */

const V = () => CONTRACTS.vault as `0x${string}`;
const abi = VAULT_ABI as Abi;

export type DraftRow = {
  id: number;
  sender: string;
  token: string;
  to: string;
  amount: string;
  draftHash: string;
  queuedAt: number;
  window: number;
  readyAt: number;
  expiresAt: number;
  closedAt: number;
  firstTime: boolean;
  state: (typeof VIEW)[number];
};

export { vaultLive };

const val = <T,>(a: { kind: string; value?: unknown }): T | null => (a.kind === "ok" ? (a.value as T) : null);

export async function walletView(sender: `0x${string}`, token: `0x${string}`, to: `0x${string}` | null) {
  const [n, w, r, k] = await reads([
    { to: V(), abi, fn: "draftCountOf", args: [sender] },
    { to: V(), abi, fn: "windowsOf", args: [sender] },
    { to: V(), abi, fn: "tokenRuleOf", args: [sender, token] },
    ...(to ? [{ to: V(), abi, fn: "knownRecipient", args: [sender, to] }] : []),
  ]);
  const count = Number(val<bigint>(n) ?? 0n);
  if (val<bigint>(n) === null) throw new Error("vault unreadable");
  const offset = Math.max(0, count - 50);
  const ids = count ? (val<readonly bigint[]>((await reads([{ to: V(), abi, fn: "draftsOf", args: [sender, BigInt(offset), 50n] }]))[0]) ?? []) : [];
  const rows = ids.length ? await reads(ids.flatMap((id) => [{ to: V(), abi, fn: "getDraft", args: [id] }, { to: V(), abi, fn: "stateOf", args: [id] }])) : [];
  const drafts: DraftRow[] = [];
  ids.forEach((id, i) => {
    const d = val<Record<string, unknown>>(rows[i * 2]);
    const s = val<number>(rows[i * 2 + 1]);
    if (!d) return;
    drafts.push({
      id: Number(id),
      sender: String(d.sender),
      token: String(d.token),
      to: String(d.to),
      amount: String(d.amount),
      draftHash: String(d.draftHash),
      queuedAt: Number(d.queuedAt),
      window: Number(d.window),
      readyAt: Number(d.readyAt),
      expiresAt: Number(d.expiresAt),
      closedAt: Number(d.closedAt),
      firstTime: Boolean(d.firstTime),
      state: VIEW[Number(s ?? 0)] ?? "None",
    });
  });
  const wv = val<readonly [number, number, number, number, bigint]>(w);
  const rv = val<readonly [bigint, number, bigint, number, bigint]>(r);
  return {
    count,
    drafts: drafts.reverse(),
    windows: wv ? { known: Number(wv[0]), fresh: Number(wv[1]), pendingKnown: Number(wv[2]), pendingFresh: Number(wv[3]), pendingAt: Number(wv[4]) } : null,
    rule: rv ? { token, maxPerDraft: rv[0].toString(), cooldown: Number(rv[1]), pendingMax: rv[2].toString(), pendingCooldown: Number(rv[3]), pendingAt: Number(rv[4]) } : null,
    known: to ? (k ? val<boolean>(k) : null) : null,
  };
}

export type ActivityRow = { kind: "Queued" | "Executed" | "Cancelled"; id: number; sender: string; token: string; to: string | null; amount: string; block: number; tx: string; firstTime?: boolean; expired?: boolean };

const TOPICS = ["DraftQueued", "DraftExecuted", "DraftCancelled"].map((name) => encodeEventTopics({ abi, eventName: name } as never)[0] as string);

/** Recent vault events across all wallets (public on chain anyway), newest first. Cached 20 s, one scan at a time. */
export const recentActivity = memo(20_000, async () => {
  const head = await headBlock();
  const from = Math.max(CONTRACTS.block || 0, head - 2_000_000);
  const scan = await scanBack<RawLog>(logReader({ address: V(), topics: [TOPICS] }), from, head, { maxCalls: 8, retryDelayMs: 800 });
  const rows: ActivityRow[] = [];
  for (const l of scan.logs) {
    try {
      const e = decodeEventLog({ abi, data: l.data as `0x${string}`, topics: l.topics as [`0x${string}`, ...`0x${string}`[]] }) as unknown as { eventName: string; args: Record<string, unknown> };
      const base = { id: Number(e.args.id), sender: String(e.args.sender), amount: String(e.args.amount), block: Number(BigInt(l.blockNumber)), tx: l.transactionHash };
      if (e.eventName === "DraftQueued") rows.push({ ...base, kind: "Queued", token: String(e.args.token), to: String(e.args.to), firstTime: Boolean(e.args.firstTime) });
      else if (e.eventName === "DraftExecuted") rows.push({ ...base, kind: "Executed", token: String(e.args.token), to: String(e.args.to) });
      else if (e.eventName === "DraftCancelled") rows.push({ ...base, kind: "Cancelled", token: String(e.args.token), to: null, expired: Boolean(e.args.expired) });
    } catch {
      // not one of ours
    }
  }
  rows.sort((a, b) => b.block - a.block || b.id - a.id);
  return { rows: rows.slice(0, 40), fromBlock: scan.fromBlock, toBlock: scan.toBlock, gaps: scan.gaps, stopped: scan.stopped };
});
