"use client";

import { useState } from "react";
import { keccak256, toBytes } from "viem";
import { storageKey } from "@/config/storage";
import { Tag } from "@/components/site/Kick";
import * as P from "@/lib/vault/practice";
import { ACTION_BITS, POLICY_BITS, QUEUE_BITS, LIMITS, namesOf, windowText } from "@/lib/vault/bits";
import { fromRaw, toRaw } from "@/lib/review/draft";
import { SAMPLE_LOOKALIKE, SAMPLE_RECIPIENT } from "@/lib/review/samples";

/* The review vault on play money (1,000 practice USDG) and a practice clock. Same rules as the contract (parity tests). */

const KEY = storageKey("practice-vault", "v1");
const T = P.PRACTICE_TOKEN;
const D = 6;

function load(): P.PState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return P.deserialize(raw);
  } catch {
    // fall through
  }
  return P.freshState();
}

const time = (s: number) => new Date(s * 1000).toISOString().slice(0, 16).replace("T", " ");

export function PracticeVault() {
  const [s, setS] = useState<P.PState | null>(() => load());
  const [to, setTo] = useState(SAMPLE_RECIPIENT);
  const [amount, setAmount] = useState("25");
  const [msg, setMsg] = useState<{ kind: "good" | "bad" | "or"; text: string } | null>(null);
  const [maxPer, setMaxPer] = useState("");
  const [cooldown, setCooldown] = useState("0");
  const [known, setKnown] = useState(String(LIMITS.DEFAULT_KNOWN_WINDOW / 60));
  const [fresh, setFresh] = useState(String(LIMITS.DEFAULT_NEW_WINDOW / 3600));

  const put = (n: P.PState) => {
    setS(n);
    try {
      localStorage.setItem(KEY, P.serialize(n));
    } catch {
      // not saved
    }
  };
  if (!s) return <p className="muted">Loading the practice vault…</p>;

  const raw = toRaw(amount || "0", D) ?? 0n;
  const w = P.effectiveWindows(s);
  const rule = P.effectiveRule(s, T);
  const hash = keccak256(toBytes(`practice:${to}:${amount}:${s.drafts.length}`));

  const doQueue = () => {
    let st = s;
    if ((st.allowance[T] ?? 0n) < raw) st = P.approve(st, T, raw);
    const r = P.queue(st, T, to, raw, hash);
    if (r.bits) setMsg({ kind: "bad", text: `Refused: ${namesOf(r.bits, QUEUE_BITS).map((b) => b.label).join(", ")}.` });
    else {
      const d = r.state.drafts[r.state.drafts.length - 1];
      setMsg({ kind: "good", text: `Queued draft #${d.id}: ${windowText(d.window)} review window${d.firstTime ? " (first-time recipient)" : ""}.` });
    }
    put(r.bits ? st : r.state);
  };
  const act = (id: number, fn: "execute" | "cancel") => {
    const r = fn === "execute" ? P.execute(s, id) : P.cancel(s, id);
    setMsg(r.bits ? { kind: "bad", text: `Refused: ${namesOf(r.bits, ACTION_BITS).map((b) => b.label).join(", ")}.` } : { kind: "good", text: `Draft #${id} ${fn === "execute" ? "executed: paid to its fixed recipient" : "cancelled: tokens back"}.` });
    put(r.state);
  };
  const saveRule = () => {
    const m = maxPer.trim() ? toRaw(maxPer.trim(), D) : 0n;
    if (m === null) return setMsg({ kind: "bad", text: "Max per draft: a plain number with at most 6 decimals." });
    const r = P.setRule(s, T, { maxPerDraft: m, cooldown: Math.round(Number(cooldown) * 60) });
    setMsg(r.bits ? { kind: "bad", text: `Refused: ${namesOf(r.bits, POLICY_BITS).map((b) => b.label).join(", ")}.` } : r.scheduledAt ? { kind: "or", text: `Looser rule scheduled: takes effect ${time(r.scheduledAt)} (after your current first-time window).` } : { kind: "good", text: "Rule applied now (it is tighter or equal)." });
    put(r.state);
  };
  const saveWindows = () => {
    const r = P.setWindows(s, Math.round(Number(known) * 60), Math.round(Number(fresh) * 3600));
    setMsg(r.bits ? { kind: "bad", text: `Refused: ${namesOf(r.bits, POLICY_BITS).map((b) => b.label).join(", ")}.` } : r.scheduledAt ? { kind: "or", text: `Shorter windows scheduled for ${time(r.scheduledAt)}.` } : { kind: "good", text: "Windows applied now (longer or equal)." });
    put(r.state);
  };

  return (
    <div className="grid gap-5" data-testid="practice-vault">
      <div className="flex flex-wrap items-center gap-3">
        <Tag kind="sample">Sample data · play money</Tag>
        <span className="text-[12.5px] muted">
          Practice clock <span className="text-[var(--ink)]" data-testid="pv-clock">{time(s.now)} UTC</span>
        </span>
        {[["+15 min", 900], ["+1 h", 3600], ["+1 day", 86400], ["+7 days", 7 * 86400]].map(([l, sec]) => (
          <button key={l} type="button" className="btn btn-sm" onClick={() => put(P.advance(s, sec as number))} data-testid={`pv-adv-${sec}`}>
            {l}
          </button>
        ))}
        <button type="button" className="btn btn-sm" onClick={() => { put(P.freshState()); setMsg(null); }}>
          Reset
        </button>
      </div>
      <div className="grid2">
        <section className="panel">
          <div className="panel-h">
            <span className="l">Queue a transfer</span>
            <span>Balance {fromRaw(s.balances[T] ?? 0n, D)} USDG</span>
          </div>
          <div className="grid gap-3">
            <label className="field">
              <span>Recipient</span>
              <input className="inp" value={to} onChange={(e) => setTo(e.target.value.trim())} data-testid="pv-to" />
            </label>
            <div className="flex flex-wrap gap-2 text-[12px]">
              <button type="button" className="chip" onClick={() => setTo(SAMPLE_RECIPIENT)}>
                Sample recipient
              </button>
              <button type="button" className="chip" onClick={() => setTo(SAMPLE_LOOKALIKE)}>
                Its lookalike
              </button>
            </div>
            <label className="field">
              <span>Amount (USDG)</span>
              <input className="inp" value={amount} onChange={(e) => setAmount(e.target.value.trim())} inputMode="decimal" data-testid="pv-amount" />
            </label>
            <button type="button" className="btn btn-or" onClick={doQueue} data-testid="pv-queue">
              Approve exact amount + queue
            </button>
            <p className="text-[12px] faint">
              Window now: {windowText(w.known)} for known recipients, {windowText(w.fresh)} for first-time ones. Held in the vault: {fromRaw(s.held[T] ?? 0n, D)} USDG.
            </p>
          </div>
        </section>
        <section className="panel">
          <div className="panel-h">
            <span className="l">Your policy</span>
            <span>Loosening waits</span>
          </div>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="field">
                <span>Known window (min)</span>
                <input className="inp" value={known} onChange={(e) => setKnown(e.target.value)} inputMode="numeric" />
              </label>
              <label className="field">
                <span>First-time (hours)</span>
                <input className="inp" value={fresh} onChange={(e) => setFresh(e.target.value)} inputMode="numeric" />
              </label>
            </div>
            <button type="button" className="btn btn-sm" onClick={saveWindows}>
              Set windows
            </button>
            <div className="grid grid-cols-2 gap-3">
              <label className="field">
                <span>Max per draft</span>
                <input className="inp" value={maxPer} onChange={(e) => setMaxPer(e.target.value)} placeholder="no cap" inputMode="decimal" data-testid="pv-max" />
              </label>
              <label className="field">
                <span>Cooldown (min)</span>
                <input className="inp" value={cooldown} onChange={(e) => setCooldown(e.target.value)} inputMode="numeric" />
              </label>
            </div>
            <button type="button" className="btn btn-sm" onClick={saveRule} data-testid="pv-rule">
              Set USDG rule
            </button>
            <p className="text-[12px] faint">
              Now: max {rule.maxPerDraft === 0n ? "no cap" : `${fromRaw(rule.maxPerDraft, D)} USDG`}, cooldown {rule.cooldown ? windowText(rule.cooldown) : "none"}.
              {s.pendingRules[T] && s.pendingRules[T]!.effectiveAt > s.now ? ` Scheduled change at ${time(s.pendingRules[T]!.effectiveAt)}.` : ""}
            </p>
          </div>
        </section>
      </div>
      {msg ? (
        <p className={`note ${msg.kind}`} data-testid="pv-msg">
          {msg.text}
        </p>
      ) : null}
      <section className="panel">
        <div className="panel-h">
          <span className="l">Practice drafts</span>
          <span>{s.drafts.length} total</span>
        </div>
        {s.drafts.length === 0 ? (
          <p className="muted text-[13px]">Queue one above, then move the clock to watch it become Ready.</p>
        ) : (
          [...s.drafts].reverse().map((d) => {
            const v = P.viewOf(s, d);
            const open = v === "In review" || v === "Ready" || v === "Expired";
            return (
              <div key={d.id} className="qrow" data-testid={`pv-row-${d.id}`}>
                <span className={`pill ${v === "In review" ? "in-review" : v}`}>{v}</span>
                <span className="ask">
                  #{d.id} · {fromRaw(d.amount, D)} USDG → {d.to.slice(0, 8)}…{d.to.slice(-6)}
                  <span className="sub">
                    window {windowText(d.window)}
                    {d.firstTime ? " (first time)" : ""} · ready {time(d.readyAt)} · expires {time(d.expiresAt)}
                  </span>
                </span>
                <span className="text-[12px] faint">{d.status === "Executed" ? "paid" : d.status === "Cancelled" ? "returned" : "held"}</span>
                <span className="flex justify-end gap-2">
                  {open ? (
                    <>
                      <button type="button" className="btn btn-sm" onClick={() => act(d.id, "cancel")} data-testid={`pv-cancel-${d.id}`}>
                        Cancel
                      </button>
                      <button type="button" className="btn btn-sm btn-or" onClick={() => act(d.id, "execute")} data-testid={`pv-exec-${d.id}`}>
                        Execute
                      </button>
                    </>
                  ) : null}
                </span>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
