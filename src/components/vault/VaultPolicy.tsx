"use client";

import { useState } from "react";
import { encodeFunctionData } from "viem";
import { CHAIN, explorerAddress } from "@/config/brand";
import { CONTRACTS, vaultLive } from "@/config/contracts";
import { USDG } from "@/config/dex";
import { Tag } from "@/components/site/Kick";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { useChain } from "@/components/site/useChain";
import { explain, rpcCall, waitForReceipt } from "@/lib/client";
import { VAULT_ABI } from "@/lib/abi";
import { useJson } from "@/lib/useJson";
import { fromRaw, toRaw } from "@/lib/review/draft";
import { windowText } from "@/lib/vault/bits";
import { dateText } from "@/lib/format";

type View = { deployed: boolean; windows?: { known: number; fresh: number; pendingKnown: number; pendingFresh: number; pendingAt: number } | null; rule?: { maxPerDraft: string; cooldown: number; pendingMax: string; pendingCooldown: number; pendingAt: number } | null };

/* The connected wallet's own policy on the live vault (windows + USDG rule). Only that wallet can change it. */
export function VaultPolicy() {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const chain = useChain();
  const [tick, setTick] = useState(0);
  const { data } = useJson<View>(vaultLive() && wallet.address ? `/api/vault?sender=${wallet.address}&token=${USDG.address}&r=${tick}` : null, 30_000);
  const [known, setKnown] = useState("15");
  const [fresh, setFresh] = useState("24");
  const [maxPer, setMaxPer] = useState("");
  const [cool, setCool] = useState("0");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (data: `0x${string}`) => {
    if (!wallet.address) return;
    setBusy(true);
    setMsg(null);
    try {
      await rpcCall<string>("eth_call", [{ from: wallet.address, to: CONTRACTS.vault, data }, "latest"]);
      const h = await wallet.sendTransaction({ to: CONTRACTS.vault, data });
      const r = await waitForReceipt(h, 180_000);
      setMsg(r.ok ? "Saved on chain." : "The transaction reverted.");
      setTick((t) => t + 1);
    } catch (e) {
      setMsg(explain(e));
    } finally {
      setBusy(false);
    }
  };

  if (!vaultLive()) {
    return (
      <section className="panel" data-testid="vault-policy">
        <div className="panel-h">
          <span className="l">Your policy on {CHAIN.name}</span>
          <Tag kind="concept">Not deployed yet</Tag>
        </div>
        <p className="text-[13px] muted">The contract is written and tested (unit, fuzz, invariant and fork tests) but not deployed. Until it is, every rule below runs on the practice vault.</p>
      </section>
    );
  }
  const w = data?.windows;
  const r = data?.rule;
  return (
    <section className="panel" data-testid="vault-policy">
      <div className="panel-h">
        <span className="l">Your policy on {CHAIN.name}</span>
        <a className="lnk" href={explorerAddress(CONTRACTS.vault)} target="_blank" rel="noreferrer">
          Contract ↗
        </a>
      </div>
      {!wallet.address ? (
        <button type="button" className="btn" onClick={open}>
          Connect to read your policy
        </button>
      ) : (
        <div className="grid gap-4">
          <dl className="kv">
            <dt>Known-recipient window</dt>
            <dd>{w ? windowText(w.known) : "…"}</dd>
            <dt>First-time window</dt>
            <dd>{w ? windowText(w.fresh) : "…"}</dd>
            {w?.pendingAt ? (
              <>
                <dt>Scheduled windows</dt>
                <dd>
                  {windowText(w.pendingKnown)} / {windowText(w.pendingFresh)} from {dateText(w.pendingAt)}
                </dd>
              </>
            ) : null}
            <dt>USDG max per draft</dt>
            <dd>{r ? (r.maxPerDraft === "0" ? "no cap" : `${fromRaw(r.maxPerDraft, 6)} USDG`) : "…"}</dd>
            <dt>USDG cooldown</dt>
            <dd>{r ? (r.cooldown ? windowText(r.cooldown) : "none") : "…"}</dd>
          </dl>
          <div className="grid grid-cols-2 gap-3">
            <label className="field">
              <span>Known (min)</span>
              <input className="inp" value={known} onChange={(e) => setKnown(e.target.value)} />
            </label>
            <label className="field">
              <span>First-time (h)</span>
              <input className="inp" value={fresh} onChange={(e) => setFresh(e.target.value)} />
            </label>
          </div>
          <button type="button" className="btn btn-sm" disabled={busy || !wallet.onChain} onClick={() => send(encodeFunctionData({ abi: VAULT_ABI, functionName: "setWindows", args: [Math.round(Number(known) * 60), Math.round(Number(fresh) * 3600)] }))}>
            Set windows
          </button>
          <div className="grid grid-cols-2 gap-3">
            <label className="field">
              <span>USDG max / draft</span>
              <input className="inp" value={maxPer} onChange={(e) => setMaxPer(e.target.value)} placeholder="no cap" />
            </label>
            <label className="field">
              <span>Cooldown (min)</span>
              <input className="inp" value={cool} onChange={(e) => setCool(e.target.value)} />
            </label>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || !wallet.onChain}
            onClick={() => {
              const m = maxPer.trim() ? toRaw(maxPer.trim(), 6) : 0n;
              if (m === null) return setMsg("Max per draft: a number with at most 6 decimals.");
              send(encodeFunctionData({ abi: VAULT_ABI, functionName: "setTokenRule", args: [USDG.address, m, Math.round(Number(cool) * 60)] }));
            }}
          >
            Set USDG rule
          </button>
          <p className="text-[11.5px] faint">Longer windows, lower caps and longer cooldowns apply at once. Anything looser waits out your current first-time window. Block time now: {chain.data?.time ? dateText(chain.data.time) : "…"}.</p>
        </div>
      )}
      {msg ? <p className="note or mt-3 text-[12.5px]">{msg}</p> : null}
    </section>
  );
}
