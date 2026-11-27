"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { encodeFunctionData } from "viem";
import { CHAIN, explorerTx, isAddress, shortAddress } from "@/config/brand";
import { CONTRACTS, vaultLive } from "@/config/contracts";
import { Tag } from "@/components/site/Kick";
import { CopyChip } from "@/components/site/CaCopy";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { gwei, useChain } from "@/components/site/useChain";
import { explain, rpcCall, waitForReceipt } from "@/lib/client";
import { ERC20_ABI, ERC20_WRITE_ABI, VAULT_ABI } from "@/lib/abi";
import { parseAsk, type Ask } from "@/lib/review/parse";
import { decodeDraft, readDraftJson, type DraftTx } from "@/lib/review/decode";
import { buildDraft, draftHash, fromRaw } from "@/lib/review/draft";
import { NOT_CHECKED, review, NO_FACTS, type Review } from "@/lib/review/diff";
import { decodeReview, encodeReview } from "@/lib/review/link";
import { SAMPLES } from "@/lib/review/samples";
import { readFacts, type Sim } from "@/lib/review/simulate";
import { REJECT_REASONS, newId, approvedRecipients, type Source } from "@/lib/review/queue";
import { useQueue } from "@/lib/review/useQueue";
import { namesOf, QUEUE_BITS, Q_REFUSALS, N_FIRST_TIME, windowText } from "@/lib/vault/bits";

const Q_LOW_ALLOWANCE = 1 << 6;

type Mode = "built-in" | "paste";

const STATUS_TEXT = { match: "Match", mismatch: "Mismatch", unstated: "Not stated", unknown: "Can't compare" } as const;

type FromHash = { ask: string; paste: string; source: Source; error: string | null } | null;

function fromHash(): FromHash {
  if (typeof window === "undefined" || !window.location.hash) return null;
  const r = decodeReview(window.location.hash);
  if ("error" in r) return { ask: "", paste: "", source: "pasted", error: r.error };
  const sample = SAMPLES.some((x) => x.tx.data === r.tx.data && x.tx.to.toLowerCase() === r.tx.to);
  return { ask: r.ask, paste: JSON.stringify(r.tx, null, 2), source: sample ? "sample" : "link", error: null };
}

export function ReviewApp() {
  const wallet = useWallet();
  const { open: openWallet } = useWalletModal();
  const chain = useChain();
  const queue = useQueue();

  const [init] = useState(fromHash);
  const [initHash] = useState(() => (typeof window === "undefined" ? "" : window.location.hash));
  const [askText, setAskText] = useState(init?.ask ?? "");
  const [mode, setMode] = useState<Mode>(init && !init.error ? "paste" : "built-in");
  const [paste, setPaste] = useState(init?.paste ?? "");
  const [source, setSource] = useState<Source>(init && !init.error ? init.source : "built-in");
  const [senderInput, setSenderInput] = useState("");
  const [simS, setSim] = useState<Sim | null>(null);
  const [runKey, setRunKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [entryIdS, setEntryId] = useState<string | null>(null);
  const [linkErr, setLinkErr] = useState<string | null>(init?.error ?? null);
  const [actErrS, setActErr] = useState<string | null>(null);
  const [actMsgS, setActMsg] = useState<string | null>(null);
  const [reason, setReason] = useState<string>(REJECT_REASONS[0]);
  const [knownS, setKnown] = useState<boolean | null>(null);
  const [vaultCheckS, setVaultCheck] = useState<{ bits: number; window: number } | null>(null);
  const [decRead, setDecRead] = useState<{ addr: string; dec: number } | null>(null);

  // A review link (#d=…) opens straight into its draft.
  useEffect(() => {
    // A client-side navigation can mount this before the URL carries the hash, so read it once more after mount.
    let seen = initHash;
    const read = () => {
      const h = fromHash();
      seen = window.location.hash;
      if (!h) return;
      setLinkErr(h.error);
      if (h.error) return;
      setAskText(h.ask);
      setMode("paste");
      setPaste(h.paste);
      setSource(h.source);
    };
    const late = setTimeout(() => {
      if (window.location.hash && window.location.hash !== seen) read();
    }, 0);
    window.addEventListener("hashchange", read);
    return () => {
      clearTimeout(late);
      window.removeEventListener("hashchange", read);
    };
  }, [initHash]);

  const sender = wallet.address ?? (isAddress(senderInput) ? senderInput.toLowerCase() : null);
  const ask: Ask = useMemo(() => parseAsk(askText), [askText]);

  // Unknown token named by address: read its decimals so the built-in drafter can build the exact amount.
  useEffect(() => {
    if (ask.asset?.kind !== "erc20" || ask.asset.known) return;
    let dead = false;
    const addr = ask.asset.address;
    rpcCall<string>("eth_call", [{ to: addr, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "decimals" }) }, "latest"])
      .then((raw) => {
        if (!dead && raw && raw.length >= 66) setDecRead({ addr, dec: Number(BigInt(raw.slice(0, 66))) });
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [ask.asset]);

  const tokenDec = decRead && ask.asset?.kind === "erc20" && ask.asset.address === decRead.addr ? decRead.dec : null;
  const built = useMemo(() => buildDraft(ask, ask.asset?.decimals ?? tokenDec), [ask, tokenDec]);
  const pasted = useMemo(() => (paste.trim() ? readDraftJson(paste) : { tx: null, error: null }), [paste]);
  const tx: DraftTx | null = mode === "built-in" ? built.tx : pasted.tx;
  const vault = vaultLive() ? CONTRACTS.vault : null;
  const does = useMemo(() => (tx ? decodeDraft(tx, vault) : null), [tx, vault]);
  // Any change to the inputs invalidates the last review: everything below is keyed to the inputs it was made for.
  const key = JSON.stringify([tx, sender, askText]);
  const fresh = runKey === key;
  const sim = fresh ? simS : null;
  const known = fresh ? knownS : null;
  const entryId = fresh ? entryIdS : null;
  const vaultCheck = fresh ? vaultCheckS : null;
  const actMsg = fresh ? actMsgS : null;
  const actErr = fresh ? actErrS : null;
  const result: Review | null = useMemo(() => (does ? review(ask, does, sim ? { ...sim, knownCounterparty: known } : NO_FACTS) : null), [ask, does, sim, known]);

  const practice = source === "sample";

  const runReview = useCallback(async () => {
    if (!tx || !does) return;
    setBusy(true);
    setActErr(null);
    setActMsg(null);
    setVaultCheck(null);
    try {
      const gp = chain.data?.gasPriceWei ? BigInt(chain.data.gasPriceWei) : null;
      const s = await readFacts(tx, does, sender, gp);
      let k: boolean | null = null;
      if (sender && does.counterparty) {
        if (vault) {
          const r = await fetch(`/api/vault?sender=${sender}&to=${does.counterparty}`).then((x) => x.json()).catch(() => null);
          k = typeof r?.known === "boolean" ? r.known : null;
        }
        if (k !== true) {
          const local = approvedRecipients(queue.list, (e) => decodeDraft(e.tx, vault).counterparty);
          k = local.has(does.counterparty.toLowerCase()) ? true : k ?? false;
        }
      }
      setKnown(k);
      setSim(s);
      setRunKey(key);
      const rv = review(ask, does, { ...s, knownCounterparty: k });
      const id = newId();
      queue.add({ id, createdAt: Date.now(), ask: ask.raw, tx, source, mismatches: rv.mismatches, dangers: rv.warnings.filter((w) => w.severity === "danger").length, summary: `${does.label} · ${rv.assetText}`, decision: "Pending", decidedAt: null, route: null, txHash: null, reason: null, practice });
      setEntryId(id);
      if (vault && sender && does.kind === "transfer" && does.asset?.kind === "erc20" && does.counterparty && does.amountRaw) {
        try {
          const raw = await rpcCall<string>("eth_call", [{ to: vault, data: encodeFunctionData({ abi: VAULT_ABI, functionName: "checkQueue", args: [sender as `0x${string}`, does.asset.address, does.counterparty as `0x${string}`, BigInt(does.amountRaw), draftHash(ask.raw, tx)] }) }, "latest"]);
          setVaultCheck({ bits: Number(BigInt(raw.slice(0, 66))), window: Number(BigInt(`0x${raw.slice(66, 130)}`)) });
        } catch {
          setVaultCheck(null);
        }
      }
    } finally {
      setBusy(false);
    }
  }, [tx, does, sender, chain.data?.gasPriceWei, vault, queue, ask, source, practice, key]);

  const reject = () => {
    if (!entryId) return;
    queue.settle(entryId, { decision: "Rejected", reason });
    setActMsg(`Rejected: ${reason}. It is in the queue.`);
  };

  const approvePractice = () => {
    if (!entryId) return;
    queue.settle(entryId, { decision: "Approved", route: null, txHash: null });
    setActMsg("Approved as practice (nothing was signed). It is in the queue.");
  };

  const signDirect = async () => {
    if (!tx || !does || !entryId || !wallet.address) return;
    setActErr(null);
    setBusy(true);
    try {
      // Dry run again right before the wallet opens: the chain may have moved since the review.
      const again = await readFacts(tx, does, wallet.address, null);
      if (again.dryRun.status === "revert") throw new Error(`Stopped before the wallet: ${again.dryRun.reason}`);
      const hash = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: BigInt(tx.value || "0") });
      setActMsg(`Sent: ${hash}. Waiting for the receipt…`);
      let r: Awaited<ReturnType<typeof waitForReceipt>>;
      try {
        r = await waitForReceipt(hash, 180_000);
      } catch {
        // No receipt yet: stays Pending with the hash; it is not trusted until the chain says it succeeded.
        queue.pend(entryId, hash, "direct");
        setActMsg(`No receipt yet for ${hash}. It stays Pending in the queue; check the explorer.`);
        return;
      }
      if (r.ok) {
        queue.settle(entryId, { decision: "Approved", route: "direct", txHash: hash });
        setActMsg(`Confirmed in block ${r.blockNumber}.`);
      } else {
        queue.settle(entryId, { decision: "Failed", route: "direct", txHash: hash, reason: "Reverted on chain" });
        setActMsg("The transaction was mined but reverted. Recorded as Failed.");
      }
    } catch (e) {
      setActErr(explain(e));
    } finally {
      setBusy(false);
    }
  };

  const queueInVault = async () => {
    if (!tx || !does || !entryId || !wallet.address || !vault || does.asset?.kind !== "erc20" || !does.counterparty || !does.amountRaw) return;
    setActErr(null);
    setBusy(true);
    try {
      const token = does.asset.address;
      const amount = BigInt(does.amountRaw);
      const allowRaw = await rpcCall<string>("eth_call", [{ to: token, data: encodeFunctionData({ abi: ERC20_WRITE_ABI, functionName: "allowance", args: [wallet.address as `0x${string}`, vault as `0x${string}`] }) }, "latest"]);
      if (BigInt(allowRaw.slice(0, 66)) < amount) {
        setActMsg("Step 1 of 2: approve the vault for exactly this amount.");
        const h1 = await wallet.sendTransaction({ to: token, data: encodeFunctionData({ abi: ERC20_WRITE_ABI, functionName: "approve", args: [vault as `0x${string}`, amount] }) });
        const r1 = await waitForReceipt(h1, 180_000);
        if (!r1.ok) throw new Error("The approval reverted.");
      }
      setActMsg("Step 2 of 2: queue the transfer in the review vault.");
      const data = encodeFunctionData({ abi: VAULT_ABI, functionName: "queue", args: [token, does.counterparty as `0x${string}`, amount, draftHash(ask.raw, tx)] });
      await rpcCall<string>("eth_call", [{ from: wallet.address, to: vault, data }, "latest"]);
      const h2 = await wallet.sendTransaction({ to: vault, data });
      let r2: Awaited<ReturnType<typeof waitForReceipt>>;
      try {
        r2 = await waitForReceipt(h2, 180_000);
      } catch {
        queue.pend(entryId, h2, "vault");
        setActMsg(`No receipt yet for ${h2}. It stays Pending in the queue; check the explorer.`);
        return;
      }
      if (!r2.ok) {
        queue.settle(entryId, { decision: "Failed", route: "vault", txHash: h2, reason: "Reverted on chain" });
        throw new Error("The queue transaction reverted. Recorded as Failed.");
      }
      queue.settle(entryId, { decision: "Approved", route: "vault", txHash: h2 });
      setActMsg("Queued in the review vault. Cancel or execute it from the queue page.");
    } catch (e) {
      setActErr(explain(e));
    } finally {
      setBusy(false);
    }
  };

  const shareLink = tx ? `${typeof window !== "undefined" ? window.location.origin : ""}/review#${encodeReview(ask.raw, tx)}` : null;
  const entry = entryId ? queue.list.find((e) => e.id === entryId) : null;
  const decided = entry && entry.decision !== "Pending";
  const sendLike = does && (does.kind === "transfer" || does.kind === "native-send");
  // The vault flow approves the exact amount itself, so a low allowance is not a refusal here.
  const vaultBlock = vaultCheck ? vaultCheck.bits & Q_REFUSALS & ~Q_LOW_ALLOWANCE : 0;
  const vaultOk = vaultCheck ? vaultBlock === 0 : false;

  return (
    <div className="wrap pb-28">
      {linkErr ? <p className="note bad mb-6">Review link refused: {linkErr}</p> : null}
      <div className="grid-app">
        <div className="grid min-w-0 grid-cols-1 gap-5">
          {/* 1 · Ask */}
          <section className="panel" data-reveal="">
            <div className="panel-h">
              <span className="l">01 — What you asked</span>
              <span>Deterministic parser · no language model</span>
            </div>
            <label className="field">
              <span>Your request, in plain words</span>
              <textarea className="inp" rows={2} value={askText} maxLength={400} onChange={(e) => setAskText(e.target.value)} placeholder="send 25 USDG to 0x…" data-testid="ask-input" />
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
              <span className="faint">Practice drafts:</span>
              {SAMPLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="chip hover:border-[var(--orange)]"
                  data-testid={`sample-${s.id}`}
                  onClick={() => {
                    setAskText(s.ask);
                    setMode("paste");
                    setPaste(JSON.stringify(s.tx, null, 2));
                    setSource("sample");
                    history.replaceState(null, "", "/review");
                  }}
                >
                  {s.title}
                </button>
              ))}
            </div>
            {askText.trim() ? (
              <dl className="kv mt-5" data-testid="ask-parsed">
                <dt>Kind</dt>
                <dd>{ask.kind}</dd>
                <dt>Amount</dt>
                <dd>{ask.amount ?? "—"}</dd>
                <dt>Asset</dt>
                <dd>{ask.asset ? (ask.asset.kind === "native" ? "ETH (native)" : ask.asset.known ? ask.asset.symbol : shortAddress(ask.asset.address)) : ask.unknownSymbol ? `${ask.unknownSymbol.toUpperCase()} (unknown)` : "—"}</dd>
                <dt>{ask.kind === "approve" ? "Spender" : ask.kind === "balance" ? "Owner" : "Recipient"}</dt>
                <dd>{ask.kind === "balance" ? (ask.owner === "self" ? "you" : ask.owner ? shortAddress(ask.owner) : "—") : ask.counterparty ? shortAddress(ask.counterparty, 8, 6) : "—"}</dd>
                <dt>Network</dt>
                <dd>{ask.network ?? `${CHAIN.name} (assumed)`}</dd>
              </dl>
            ) : null}
            {ask.questions.length && askText.trim() ? (
              <ul className="mt-4 grid gap-2" data-testid="ask-questions">
                {ask.questions.map((q) => (
                  <li key={q} className="note warn">
                    {q}
                  </li>
                ))}
              </ul>
            ) : null}
            {ask.kind === "balance" ? <BalanceCheck ask={ask} sender={sender} /> : null}
          </section>

          {/* 2 · Draft */}
          <section className="panel" data-reveal="">
            <div className="panel-h">
              <span className="l">02 — The draft</span>
              <div className="seg" role="group" aria-label="Draft source">
                <button type="button" aria-pressed={mode === "built-in"} onClick={() => { setMode("built-in"); setSource("built-in"); }} data-testid="mode-built">
                  Built-in drafter
                </button>
                <button type="button" aria-pressed={mode === "paste"} onClick={() => { setMode("paste"); if (source === "built-in") setSource("pasted"); }} data-testid="mode-paste">
                  Paste a draft
                </button>
              </div>
            </div>
            {mode === "built-in" ? (
              built.tx ? (
                <pre className="block" data-testid="draft-json">{JSON.stringify(built.tx, null, 2)}</pre>
              ) : (
                <p className="note">{askText.trim() ? built.reason : "Type a request above; the drafter builds exactly one transaction from it, nothing more."}</p>
              )
            ) : (
              <>
                <label className="field">
                  <span>Unsigned transaction from your assistant (JSON)</span>
                  <textarea className="inp" rows={7} value={paste} onChange={(e) => { setPaste(e.target.value); if (source !== "sample" && source !== "link") setSource("pasted"); }} placeholder={'{ "to": "0x…", "data": "0x…", "value": "0", "chainId": 4663 }'} data-testid="paste-input" spellCheck={false} />
                </label>
                {pasted.error ? <p className="note bad mt-3">{pasted.error}</p> : null}
                {source === "sample" ? (
                  <p className="mt-3 text-[12px] muted">
                    <Tag kind="sample" /> A practice draft with made-up addresses. Decisions on it are recorded as practice.
                  </p>
                ) : null}
              </>
            )}
            <div className="mt-5 grid gap-3">
              {!wallet.address ? (
                <label className="field">
                  <span>Sender for the dry run (optional: paste any address, or connect)</span>
                  <input className="inp" value={senderInput} onChange={(e) => setSenderInput(e.target.value.trim())} placeholder="0x… (read only)" data-testid="sender-input" />
                </label>
              ) : (
                <p className="text-[12.5px] muted">
                  Dry run from your connected wallet <span className="text-[var(--ink)]">{shortAddress(wallet.address, 8, 6)}</span>.
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                <button type="button" className="btn btn-or" disabled={!tx || busy} onClick={runReview} data-testid="run-review">
                  {busy && !sim ? "Reading the chain…" : sim ? "Run again" : "Review this draft"} <span className="arr">↗</span>
                </button>
                {!wallet.address ? (
                  <button type="button" className="btn" onClick={openWallet}>
                    Connect wallet
                  </button>
                ) : null}
              </div>
            </div>
          </section>

          {/* 3 · Diff */}
          {does && result ? (
            <section className="grid gap-4" data-testid="diff">
              <div className={`verdict ${result.mismatches ? "bad" : sim ? "ok" : ""}`} data-testid="verdict">
                <div>
                  <p className="mono-s faint">03 — Review</p>
                  <p className="big mt-1">
                    {result.mismatches ? `${result.mismatches} mismatch${result.mismatches > 1 ? "es" : ""}: do not sign as drafted` : sim ? "Matches what you asked" : "Compared. Run the review for the dry run."}
                  </p>
                </div>
                {shareLink ? <CopyChip value={shareLink} label="Copy review link" /> : null}
              </div>
              <div className="diff" role="table" aria-label="What you asked versus what this transaction does">
                <div className="diff-head" role="row">
                  <div role="columnheader">Field</div>
                  <div role="columnheader" className="ask">What you asked</div>
                  <div role="columnheader">What this transaction does</div>
                  <div role="columnheader">Status</div>
                </div>
                {result.rows.map((r, i) => (
                  <div key={r.key} role="row" className={`diff-row ${r.status}`} style={{ ["--i" as string]: i }} data-testid={`row-${r.key}`} data-status={r.status}>
                    <div className="k" role="cell">{r.label}</div>
                    <div role="cell">{r.asked}</div>
                    <div role="cell" className="does">
                      {r.does}
                      {r.note ? <span className="why">{r.note}</span> : null}
                    </div>
                    <div role="cell">
                      <span className={`st ${r.status}`}>{r.status === "match" ? "●" : r.status === "mismatch" ? "▲" : "○"} {STATUS_TEXT[r.status]}</span>
                    </div>
                  </div>
                ))}
              </div>

              {sim ? <Effects does={does} sim={sim} result={result} ethUsd={chain.data?.ethUsd?.price ?? null} /> : null}

              <div className="panel">
                <div className="panel-h">
                  <span className="l">Warnings found</span>
                  <span>{result.warnings.length} raised</span>
                </div>
                <div className="warns" data-testid="warnings">
                  {result.warnings.length ? (
                    result.warnings.map((w) => (
                      <div key={w.id} className={`warn-i ${w.severity}`} data-testid={`warn-${w.id}`}>
                        <span className="sv">{w.severity === "danger" ? "Danger" : w.severity === "warn" ? "Warning" : "Note"}</span>
                        <div>
                          {w.title}
                          <p>{w.detail}</p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="note good">No warnings from the fixed rules.</p>
                  )}
                </div>
                <details className="mt-4 text-[13px]">
                  <summary className="cursor-pointer muted">What these checks do not cover</summary>
                  <ul className="plus minus">
                    {NOT_CHECKED.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </details>
              </div>
            </section>
          ) : null}
        </div>

        {/* 4 · Decide (sticky side column) */}
        <aside className="grid min-w-0 grid-cols-1 gap-4 min-[1021px]:sticky min-[1021px]:top-[96px]">
          <section className="panel" data-testid="decide">
            <div className="panel-h">
              <span className="l">04 — Decide</span>
              <span>{entry ? entry.decision : "Not reviewed"}</span>
            </div>
            {!sim || !entry ? (
              <p className="text-[13px] muted">Run the review first. Every reviewed draft lands in your queue as Pending until you approve or reject it (30 minutes, then it expires).</p>
            ) : decided ? (
              <p className="note good">
                Recorded as {entry.decision}. <Link className="lnk" href="/queue">Open the queue →</Link>
              </p>
            ) : (
              <div className="grid gap-3">
                {practice ? (
                  <button type="button" className="btn btn-or" onClick={approvePractice} data-testid="approve-practice">
                    Approve (practice, nothing signed)
                  </button>
                ) : !wallet.address ? (
                  <button type="button" className="btn btn-or" onClick={openWallet}>
                    Connect to sign
                  </button>
                ) : !wallet.onChain ? (
                  <button type="button" className="btn" onClick={wallet.switchNetwork}>
                    Switch to {CHAIN.name}
                  </button>
                ) : (
                  <>
                    <button type="button" className={`btn ${result?.mismatches ? "" : "btn-or"}`} disabled={busy || sim.dryRun.status === "revert" || does?.kind === "unknown-call" || does?.chainId !== CHAIN.id} onClick={signDirect} data-testid="sign-direct">
                      {result?.mismatches ? "Sign anyway, as drafted" : "Approve: sign in wallet"}
                    </button>
                    {sendLike && does?.asset?.kind === "erc20" ? (
                      vault ? (
                        <button type="button" className="btn" disabled={busy || !vaultOk} onClick={queueInVault} data-testid="sign-vault">
                          Queue in review vault{vaultCheck ? ` · ${windowText(vaultCheck.window)}` : ""}
                        </button>
                      ) : (
                        <p className="text-[12px] faint">Review vault: not deployed yet. <Link className="lnk" href="/vault#practice">Try it on play money →</Link></p>
                      )
                    ) : null}
                    {vaultCheck && !vaultOk ? <p className="note warn text-[12px]">Vault refuses: {namesOf(vaultBlock, QUEUE_BITS).map((b) => b.label).join(", ")}.</p> : null}
                    {vaultCheck && vaultOk && vaultCheck.bits & N_FIRST_TIME ? <p className="text-[12px] muted">First time to this address: the long window applies.</p> : null}
                  </>
                )}
                <div className="mt-2 grid gap-2 border-t border-[var(--line)] pt-4">
                  <label className="field">
                    <span>Reject with a reason</span>
                    <select className="inp" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="reject-reason">
                      {REJECT_REASONS.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className="btn" onClick={reject} data-testid="reject">
                    Reject
                  </button>
                </div>
              </div>
            )}
            {actMsg ? <p className="note or mt-3 text-[12.5px] break-all" data-testid="act-msg">{actMsg}</p> : null}
            {actErr ? <p className="note bad mt-3 text-[12.5px]" data-testid="act-err">{actErr}</p> : null}
            {entry?.txHash ? (
              <a className="lnk mt-3 block text-[12.5px]" href={explorerTx(entry.txHash)} target="_blank" rel="noreferrer">
                View the transaction ↗
              </a>
            ) : null}
          </section>
          <section className="panel text-[12.5px]">
            <div className="panel-h">
              <span className="l">Chain now</span>
              <Tag kind="live" />
            </div>
            <dl className="kv">
              <dt>Block</dt>
              <dd>{chain.data?.block?.toLocaleString("en-US") ?? "…"}</dd>
              <dt>Gas</dt>
              <dd>{gwei(chain.data?.gasPriceWei)} gwei</dd>
              <dt>ETH / USD</dt>
              <dd>{chain.data?.ethUsd ? `$${chain.data.ethUsd.price.toFixed(2)}` : "—"}</dd>
            </dl>
          </section>
          <p className="text-[11.5px] faint">
            Assistants can build review links: <Link className="lnk" href="/method#links">link format and /api/draft</Link>.
          </p>
        </aside>
      </div>
    </div>
  );
}

function Effects({ does, sim, result, ethUsd }: { does: NonNullable<ReturnType<typeof decodeDraft>>; sim: Sim; result: Review; ethUsd: number | null }) {
  const dec = result.decimals;
  const sym = does.asset?.kind === "erc20" && does.asset.symbol === "?" ? (sim.tokenSymbol ?? "?") : (does.asset?.symbol ?? "");
  const amount = does.amountRaw && dec !== null && !does.unlimited ? `${fromRaw(does.amountRaw, dec)} ${sym}` : null;
  const fee = sim.feeWei !== null ? `${fromRaw(sim.feeWei, 18)} ETH${ethUsd ? ` (~$${((Number(sim.feeWei) / 1e18) * ethUsd).toFixed(4)})` : ""}` : "Not known";
  const passed = sim.dryRun.status === "ok";
  return (
    <div className="panel" data-testid="effects">
      <div className="panel-h">
        <span className="l">Dry run & balance changes</span>
        <span>{sim.dryRun.status === "ok" ? "Passed" : sim.dryRun.status === "revert" ? "Reverts" : sim.dryRun.status === "skipped" ? "Not run" : "Could not run"}</span>
      </div>
      <dl className="kv">
        <dt>Dry run</dt>
        <dd data-testid="dryrun">{sim.dryRun.status === "ok" ? "eth_call from the sender: passes on the latest block" : (sim.dryRun.reason ?? "—")}</dd>
        <dt>Estimated fee</dt>
        <dd>{fee}</dd>
        {passed && amount && (does.kind === "transfer" || does.kind === "vault-queue") ? (
          <>
            <dt>Sender</dt>
            <dd className="orange">−{amount}</dd>
            <dt>{does.kind === "vault-queue" ? "Vault (held for review)" : "Recipient"}</dt>
            <dd className="text-[var(--good)]">+{amount}</dd>
          </>
        ) : null}
        {passed && amount && does.kind === "native-send" ? (
          <>
            <dt>Sender</dt>
            <dd className="orange">−{amount} − fee</dd>
            <dt>Recipient</dt>
            <dd className="text-[var(--good)]">+{amount}</dd>
          </>
        ) : null}
        {passed && (does.kind === "approve" || does.kind === "increase-allowance" || does.kind === "decrease-allowance") ? (
          <>
            <dt>Balances</dt>
            <dd>No tokens move now</dd>
            <dt>Allowance now</dt>
            <dd>{sim.currentAllowance !== null && dec !== null ? `${fromRaw(sim.currentAllowance, dec)} ${sym}` : "Not read"}</dd>
          </>
        ) : null}
      </dl>
      <p className="mt-3 text-[11.5px] faint">
        Balance changes are derived from the decoded call and shown only after the dry run passed. Tokens with transfer fees or hooks can move a different amount.
      </p>
    </div>
  );
}

function BalanceCheck({ ask, sender }: { ask: Ask; sender: string | null }) {
  const [res, setRes] = useState<{ k: string; v: string } | null>(null);
  const owner = ask.owner === "self" ? sender : ask.owner;
  const k = `${owner}:${ask.asset?.address ?? ask.asset?.kind ?? ""}`;
  const out = res && res.k === k ? res.v : null;
  useEffect(() => {
    if (!owner || !ask.asset) return;
    let dead = false;
    const a = ask.asset;
    const p =
      a.kind === "native"
        ? rpcCall<string>("eth_getBalance", [owner, "latest"]).then((r) => `${fromRaw(BigInt(r), 18)} ETH`)
        : rpcCall<string>("eth_call", [{ to: a.address, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "balanceOf", args: [owner as `0x${string}`] }) }, "latest"]).then((r) => (a.decimals !== null ? `${fromRaw(BigInt(r.slice(0, 66)), a.decimals)} ${a.symbol}` : `${BigInt(r.slice(0, 66))} raw units`));
    p.then((v) => !dead && setRes({ k, v })).catch(() => !dead && setRes({ k, v: "Could not read the chain." }));
    return () => {
      dead = true;
    };
  }, [owner, ask.asset, k]);
  return (
    <div className="note good mt-4" data-testid="balance-out">
      A balance check needs no transaction and nothing to sign.{" "}
      {!owner ? "Connect or paste a sender address below to read it." : out ? `${shortAddress(owner, 8, 6)} holds ${out} (latest block).` : "Reading…"}
    </div>
  );
}
