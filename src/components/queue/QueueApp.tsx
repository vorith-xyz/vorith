"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { encodeFunctionData } from "viem";
import { CHAIN, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS, vaultLive } from "@/config/contracts";
import { USDG } from "@/config/dex";
import { Tag } from "@/components/site/Kick";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { explain, rpcCall, waitForReceipt } from "@/lib/client";
import { VAULT_ABI } from "@/lib/abi";
import { useJson } from "@/lib/useJson";
import { counts, statusOf, type Status } from "@/lib/review/queue";
import { useQueue } from "@/lib/review/useQueue";
import { reviewPath } from "@/lib/review/link";
import { fromRaw } from "@/lib/review/draft";
import { byAddress } from "@/lib/review/tokens";
import { windowText } from "@/lib/vault/bits";
import { dateText } from "@/lib/format";

const TABS: ("All" | Status)[] = ["All", "Pending", "Approved", "Rejected", "Failed", "Expired"];

type VaultDraft = { id: number; token: string; to: string; amount: string; readyAt: number; expiresAt: number; window: number; firstTime: boolean; state: string; draftHash: string };
type WalletView = { deployed: boolean; drafts?: VaultDraft[]; windows?: { known: number; fresh: number } | null; error?: string };

export function QueueApp() {
  const { list, ready, remove, clear, settle } = useQueue();
  const [tab, setTab] = useState<(typeof TABS)[number]>("All");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  // Sends whose receipt had not arrived: look them up and record the real outcome (Approved only on success).
  const waiting = list.filter((e) => e.decision === "Pending" && e.pendingTx).map((e) => `${e.id}:${e.pendingTx}`).join(",");
  useEffect(() => {
    if (!waiting) return;
    let dead = false;
    for (const pair of waiting.split(",")) {
      const [id, hash] = pair.split(":");
      rpcCall<{ status: string } | null>("eth_getTransactionReceipt", [hash])
        .then((r) => {
          if (dead || !r) return;
          const e = list.find((x) => x.id === id);
          settle(id, r.status === "0x1" ? { decision: "Approved", route: e?.route ?? null, txHash: hash } : { decision: "Failed", route: e?.route ?? null, txHash: hash, reason: "Reverted on chain" });
        })
        .catch(() => {});
    }
    return () => {
      dead = true;
    };
  }, [waiting, list, settle, now]);
  const c = counts(list, now);
  const shown = list.filter((e) => tab === "All" || statusOf(e, now) === tab);

  return (
    <div className="wrap grid gap-10 pb-28">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="qtabs" role="group" aria-label="Filter by status">
            {TABS.map((t) => (
              <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} data-testid={`tab-${t}`}>
                {t} [{t === "All" ? list.length : c[t]}]
              </button>
            ))}
          </div>
          {list.length ? (
            <button type="button" className="btn btn-sm" onClick={() => confirm("Clear this browser's review queue?") && clear()}>
              Clear queue
            </button>
          ) : null}
        </div>
        <p className="mt-3 text-[12px] faint">This queue lives in this browser only (not on chain, not shared). Pending drafts expire after 30 minutes: chain state moves on, so review them again.</p>
        <div className="mt-4 border-t border-[var(--line)]" data-testid="queue-list">
          {!ready ? null : shown.length === 0 ? (
            <p className="py-10 muted">
              Nothing here yet. <Link className="lnk" href="/review">Review a draft →</Link>
            </p>
          ) : (
            shown.map((e) => {
              const st = statusOf(e, now);
              return (
                <div key={e.id} className="qrow" data-testid="queue-row">
                  <span>
                    <span className={`pill ${st}`}>{st}</span>
                    {e.practice ? (
                      <span className="mt-2 block">
                        <Tag kind="sample">Practice</Tag>
                      </span>
                    ) : null}
                  </span>
                  <span className="ask">
                    {e.ask || "(no request text)"}
                    <span className="sub">
                      {e.summary} · {e.mismatches} mismatch{e.mismatches === 1 ? "" : "es"} · {e.dangers} danger · {e.source}
                      {e.reason ? ` · ${e.reason}` : ""}
                    </span>
                  </span>
                  <span className="text-[12px] muted">{new Date(e.decidedAt ?? e.createdAt).toLocaleString()}</span>
                  <span className="flex flex-wrap justify-end gap-2">
                    {e.txHash || e.pendingTx ? (
                      <a className="btn btn-sm" href={explorerTx((e.txHash ?? e.pendingTx) as string)} target="_blank" rel="noreferrer">
                        Tx ↗
                      </a>
                    ) : null}
                    <Link className="btn btn-sm" href={reviewPath(e.ask, e.tx)}>
                      {st === "Pending" || st === "Expired" ? "Review" : "Open"}
                    </Link>
                    <button type="button" className="btn btn-sm" aria-label="Remove from the queue" onClick={() => remove(e.id)}>
                      ×
                    </button>
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>
      <VaultDrafts />
      <VaultActivity />
    </div>
  );
}

function VaultDrafts() {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const [tick, setTick] = useState(0);
  const url = vaultLive() && wallet.address ? `/api/vault?sender=${wallet.address}&token=${USDG.address}&r=${tick}` : null;
  const { data, error } = useJson<WalletView>(url, 20_000);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const act = async (id: number, fn: "execute" | "cancel") => {
    if (!wallet.address) return;
    setBusy(id);
    setMsg(null);
    try {
      const data = encodeFunctionData({ abi: VAULT_ABI, functionName: fn, args: [BigInt(id)] });
      await rpcCall<string>("eth_call", [{ from: wallet.address, to: CONTRACTS.vault, data }, "latest"]);
      const h = await wallet.sendTransaction({ to: CONTRACTS.vault, data });
      const r = await waitForReceipt(h, 180_000);
      setMsg(r.ok ? `Draft #${id} ${fn === "execute" ? "executed" : "cancelled"}.` : "The transaction reverted.");
      setTick((t) => t + 1);
    } catch (e) {
      setMsg(explain(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="panel" data-testid="vault-drafts">
      <div className="panel-h">
        <span className="l">Your drafts in the review vault</span>
        {vaultLive() ? <Tag kind="live" /> : <Tag kind="concept">Not deployed yet</Tag>}
      </div>
      {!vaultLive() ? (
        <p className="text-[13px] muted">
          The review vault contract is written and tested but not deployed on {CHAIN.name} yet. <Link className="lnk" href="/vault#practice">Use the practice vault →</Link>
        </p>
      ) : !wallet.address ? (
        <button type="button" className="btn" onClick={open}>
          Connect to see your vault drafts
        </button>
      ) : error && !data ? (
        <p className="note bad">{error}</p>
      ) : !data ? (
        <p className="muted">Reading the vault…</p>
      ) : !data.drafts?.length ? (
        <p className="muted text-[13px]">No drafts queued from this wallet.</p>
      ) : (
        <div>
          {data.drafts.map((d) => {
            const t = byAddress(d.token);
            const amt = t && t.decimals !== null ? `${fromRaw(d.amount, t.decimals)} ${t.symbol}` : `${d.amount} units of ${shortAddress(d.token)}`;
            const open = d.state === "In review" || d.state === "Ready" || d.state === "Expired";
            return (
              <div key={d.id} className="qrow" data-testid={`vault-row-${d.id}`}>
                <span className={`pill ${d.state === "In review" ? "in-review" : d.state}`}>{d.state}</span>
                <span className="ask">
                  #{d.id} · {amt} → {shortAddress(d.to, 8, 6)}
                  <span className="sub">
                    window {windowText(d.window)}
                    {d.firstTime ? " (first time)" : ""} · ready {dateText(d.readyAt)} · expires {dateText(d.expiresAt)}
                  </span>
                </span>
                <span className="text-[11.5px] faint break-all">{d.draftHash.slice(0, 18)}…</span>
                <span className="flex justify-end gap-2">
                  {open ? (
                    <>
                      <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => act(d.id, "cancel")} data-testid={`vault-cancel-${d.id}`}>
                        Cancel
                      </button>
                      <button type="button" className="btn btn-sm btn-or" disabled={busy !== null || d.state !== "Ready"} onClick={() => act(d.id, "execute")} data-testid={`vault-exec-${d.id}`}>
                        Execute
                      </button>
                    </>
                  ) : null}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {msg ? <p className="note or mt-3 text-[12.5px]">{msg}</p> : null}
    </section>
  );
}

type Activity = { deployed: boolean; rows?: { kind: string; id: number; sender: string; to: string | null; amount: string; token: string; tx: string; block: number }[]; gaps?: [number, number][]; fromBlock?: number; toBlock?: number };

function VaultActivity() {
  const { data } = useJson<Activity>(vaultLive() ? "/api/vault/activity" : null, 30_000);
  if (!vaultLive()) return null;
  return (
    <section className="panel" data-testid="vault-activity">
      <div className="panel-h">
        <span className="l">Recent vault activity (all wallets)</span>
        <span>{data?.toBlock ? `blocks ${data.fromBlock?.toLocaleString("en-US")}–${data.toBlock.toLocaleString("en-US")}` : "…"}</span>
      </div>
      {data?.rows?.length ? (
        <table className="tbl">
          <thead>
            <tr>
              <th>Event</th>
              <th>Draft</th>
              <th>Sender</th>
              <th>Amount</th>
              <th>Tx</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => {
              const t = byAddress(r.token);
              return (
                <tr key={`${r.tx}-${r.kind}-${r.id}`}>
                  <td>{r.kind}</td>
                  <td>#{r.id}</td>
                  <td>{shortAddress(r.sender)}</td>
                  <td>{t && t.decimals !== null ? `${fromRaw(r.amount, t.decimals)} ${t.symbol}` : r.amount}</td>
                  <td>
                    <a className="lnk" href={explorerTx(r.tx)} target="_blank" rel="noreferrer">
                      {r.tx.slice(0, 10)}…
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="muted text-[13px]">{data ? "No vault events yet." : "Reading the vault's events…"}</p>
      )}
      {data?.gaps?.length ? <p className="mt-2 text-[11.5px] faint">Not read: {data.gaps.map(([a, b]) => `${a}–${b}`).join(", ")}.</p> : null}
    </section>
  );
}
