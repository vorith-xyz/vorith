import { CHAIN } from "@/config/brand";
import type { Ask } from "./parse";
import { chainName, type Does } from "./decode";
import { fromRaw, toRaw } from "./draft";
import { assetKey, assetLabel, type Asset } from "./tokens";

/*
 * The review diff: "What you asked" next to "What this transaction does", one row per field, each row Match / Mismatch /
 * Not stated / Not comparable. Then the warnings found by the checks, each one saying what was checked. Pure and deterministic
 * (diff.test.ts); the chain facts come in through `Facts`.
 */

export type RowStatus = "match" | "mismatch" | "unstated" | "unknown";
export type Row = { key: "network" | "action" | "asset" | "amount" | "counterparty" | "value"; label: string; asked: string; does: string; status: RowStatus; note: string | null };

export type Severity = "danger" | "warn" | "info";
export type Warning = { id: string; severity: Severity; title: string; detail: string };

export type DryRun = { status: "ok" | "revert" | "skipped" | "failed"; reason: string | null };

export type Facts = {
  /** Sender used for the dry run (connected or pasted address), or null. */
  sender: string | null;
  /** Decimals / symbol read from chain for a token the parser does not know. */
  tokenDecimals: number | null;
  tokenSymbol: string | null;
  /** Sender's balance of the drafted asset (smallest unit), null when unknown. */
  balanceRaw: bigint | null;
  /** Sender's ETH balance (wei), null when unknown. */
  ethWei: bigint | null;
  /** allowance(sender, spender) of the drafted token before this draft, read on chain; null when unknown. */
  currentAllowance: bigint | null;
  /** Estimated fee (wei), null when unknown. */
  feeWei: bigint | null;
  /** Code at the recipient / spender. */
  counterpartyIsContract: boolean | null;
  /** The sender paid this address before (vault knownRecipient, or this browser's approved history). null = cannot tell. */
  knownCounterparty: boolean | null;
  dryRun: DryRun;
};

export const NO_FACTS: Facts = { sender: null, tokenDecimals: null, tokenSymbol: null, balanceRaw: null, ethWei: null, currentAllowance: null, feeWei: null, counterpartyIsContract: null, knownCounterparty: null, dryRun: { status: "skipped", reason: "No sender address to dry-run from." } };

export type Review = { rows: Row[]; warnings: Warning[]; mismatches: number; decimals: number | null; assetText: string };

const short = (a: string | null) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—");
const ZERO = "0x0000000000000000000000000000000000000000";

/** Same first 4 and last 4 hex characters but a different address: the classic poisoned-address pattern. */
export function lookalike(a: string, b: string) {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x !== y && x.slice(2, 6) === y.slice(2, 6) && x.slice(-4) === y.slice(-4);
}

const askVerb = (a: Ask) => (a.kind === "transfer" ? "Send" : a.kind === "approve" ? "Approve spending" : a.kind === "balance" ? "Check a balance (no transaction)" : "Not clear");

function decimalsOf(asset: Asset | null, facts: Facts): number | null {
  if (!asset) return null;
  if (asset.kind === "native") return 18;
  return asset.decimals ?? facts.tokenDecimals;
}

const UNLIMITED = 2n ** 255n;
const isAllowanceDelta = (d: Does) => d.kind === "increase-allowance" || d.kind === "decrease-allowance";

/** Allowance after the draft: approve sets it; increase / decrease change the current one (null when that is not known). */
export function resultingAllowance(does: Does, current: bigint | null): bigint | null {
  if (does.amountRaw === null) return null;
  const amt = BigInt(does.amountRaw);
  if (does.kind === "approve") return amt;
  if (current === null) return null;
  if (does.kind === "increase-allowance") return current + amt;
  if (does.kind === "decrease-allowance") return amt > current ? 0n : current - amt;
  return null;
}

export function review(ask: Ask, does: Does, facts: Facts = NO_FACTS): Review {
  const rows: Row[] = [];
  const w: Warning[] = [];
  const dec = decimalsOf(does.asset, facts);
  const symbol = does.asset?.kind === "erc20" && does.asset.symbol === "?" ? (facts.tokenSymbol ?? "?") : (does.asset?.symbol ?? "?");
  const assetText = does.asset ? (does.asset.kind === "erc20" && !does.asset.known ? `${symbol} (${short(does.asset.address)})` : assetLabel(does.asset)) : "—";

  // Network
  const askedNet = ask.network ?? `${CHAIN.name} (assumed)`;
  let netStatus: RowStatus = "match";
  let netNote: string | null = null;
  if (does.chainId === null) {
    netStatus = "unstated";
    netNote = "The draft does not say which chain. Your wallet decides; Vorith will only sign on Robinhood Chain.";
  } else if (does.chainId !== CHAIN.id) {
    netStatus = "mismatch";
    netNote = `Drafted for chain ${does.chainId}.`;
  }
  if (ask.network && ask.network !== CHAIN.name) {
    netStatus = "mismatch";
    netNote = `You asked for ${ask.network}; Vorith only reviews ${CHAIN.name}.`;
  }
  rows.push({ key: "network", label: "Network", asked: askedNet, does: chainName(does.chainId), status: netStatus, note: netNote });

  // Action
  const sendLike = does.kind === "native-send" || does.kind === "transfer" || does.kind === "vault-queue";
  let actStatus: RowStatus = "mismatch";
  let actNote: string | null = null;
  if (ask.kind === "unknown") actStatus = "unknown";
  else if (ask.kind === "transfer" && sendLike) actStatus = "match";
  else if (ask.kind === "approve" && does.kind === "approve") actStatus = "match";
  if (ask.kind === "transfer" && (does.kind === "approve" || does.kind === "increase-allowance")) actNote = "You asked to send. This grants someone permission to spend your tokens instead.";
  if (does.kind === "increase-allowance") actNote = (actNote ? actNote + " " : "") + "It adds to whatever allowance the spender already has, so the amount alone is not what the spender may take.";
  if (does.kind === "decrease-allowance") actNote = "This lowers an existing allowance; it is not the action you asked for.";
  if (does.kind === "transfer-from") actNote = "This moves tokens out of another wallet, using an allowance. A plain send never needs it.";
  if (does.kind === "unknown-call") actNote = "The call data is not a shape Vorith can read. Treat it as unknown.";
  if (ask.kind === "balance") actNote = "A balance check needs no transaction at all.";
  if (does.kind === "vault-queue" && actStatus === "match") actNote = "Sent through the review vault: it waits out a review window you can cancel in.";
  rows.push({ key: "action", label: "Action", asked: askVerb(ask), does: does.label, status: actStatus, note: actNote });

  // Asset
  const askedAsset = ask.asset ? assetLabel(ask.asset) : ask.unknownSymbol ? `${ask.unknownSymbol.toUpperCase()} (no address given)` : "Not stated";
  let assetStatus: RowStatus = "unstated";
  let assetNote: string | null = null;
  if (ask.asset && does.asset) {
    assetStatus = assetKey(ask.asset) === assetKey(does.asset) ? "match" : "mismatch";
    if (assetStatus === "mismatch") {
      const sameSymbol = does.asset.kind === "erc20" && ask.asset.kind === "erc20" && symbol.toUpperCase() === ask.asset.symbol.toUpperCase();
      assetNote = sameSymbol ? `Same symbol, different contract (${short(does.asset.address)}). Symbols are not unique.` : null;
    }
  } else if (ask.unknownSymbol && does.asset) {
    assetStatus = "unknown";
    assetNote = `The draft uses ${symbol} at ${does.asset.address ? short(does.asset.address) : "native"}; you named a symbol only, so the contract cannot be confirmed.`;
    if (symbol !== "?" && symbol.toUpperCase() !== ask.unknownSymbol.toUpperCase()) assetStatus = "mismatch";
  } else if (!does.asset && ask.asset) {
    assetStatus = "mismatch";
  }
  rows.push({ key: "asset", label: "Asset", asked: askedAsset, does: assetText, status: assetStatus, note: assetNote });

  // Amount
  const total = resultingAllowance(does, facts.currentAllowance);
  const totalUnlimited = does.unlimited || (total !== null && total >= UNLIMITED);
  const fmt = (v: bigint) => (dec !== null ? `${fromRaw(v, dec)} ${symbol}` : `${v.toString()} (raw units)`);
  const deltaText = isAllowanceDelta(does) && does.amountRaw !== null
    ? `${does.kind === "increase-allowance" ? "+" : "−"}${does.unlimited ? "Unlimited" : fmt(BigInt(does.amountRaw))} → total ${totalUnlimited && does.kind === "increase-allowance" ? "Unlimited" : total !== null ? fmt(total) : "unknown (current allowance not read)"}`
    : null;
  const doesAmount = deltaText ?? (does.unlimited ? "Unlimited" : does.amountRaw !== null && dec !== null ? `${fromRaw(does.amountRaw, dec)} ${symbol}` : does.amountRaw !== null ? `${does.amountRaw} (raw units, decimals unknown)` : "—");
  let amtStatus: RowStatus = "unstated";
  let amtNote: string | null = null;
  if (ask.amount !== null && does.amountRaw !== null && isAllowanceDelta(does)) {
    // Never a Match: the drafted number is a change, not the allowance you would be granting.
    amtStatus = "mismatch";
    amtNote = total !== null ? `The spender could take ${totalUnlimited ? "an unlimited amount" : fmt(total)} after this, not ${ask.amount}.` : "The resulting allowance depends on the current one, which was not read. Connect or paste the sender to read it.";
  } else if (ask.amount !== null && does.amountRaw !== null) {
    if (does.unlimited) {
      amtStatus = "mismatch";
      amtNote = "An unlimited approval lets the spender take every token of this kind you ever hold.";
    } else if (dec === null) {
      amtStatus = "unknown";
      amtNote = "Decimals of this token are not known yet, so the amount cannot be compared.";
    } else {
      const want = toRaw(ask.amount, dec);
      if (want === null) {
        amtStatus = "mismatch";
        amtNote = `Your amount has more decimal places than this asset (${dec}).`;
      } else {
        const got = BigInt(does.amountRaw);
        amtStatus = want === got ? "match" : "mismatch";
        if (got > want && want > 0n) {
          const times = Number((got * 100n) / want) / 100;
          amtNote = `${times >= 2 ? `${times}×` : "More than"} what you asked.`;
        } else if (got < want) amtNote = "Less than what you asked.";
      }
    }
  } else if (ask.amount === null && ask.kind !== "balance") amtNote = "You did not state an amount, so nothing can be compared.";
  rows.push({ key: "amount", label: "Amount", asked: ask.amount !== null ? `${ask.amount}${ask.asset ? ` ${ask.asset.symbol}` : ""}` : "Not stated", does: doesAmount, status: amtStatus, note: amtNote });

  // Recipient / spender
  const cpLabel = does.kind === "approve" || isAllowanceDelta(does) || ask.kind === "approve" ? "Spender" : "Recipient";
  let cpStatus: RowStatus = "unstated";
  let cpNote: string | null = null;
  if (ask.counterparty && does.counterparty) {
    cpStatus = ask.counterparty.toLowerCase() === does.counterparty.toLowerCase() ? "match" : "mismatch";
    if (cpStatus === "mismatch" && lookalike(ask.counterparty, does.counterparty)) cpNote = "Lookalike: same first and last characters, different address. This is how address-poisoning scams work.";
    if (cpStatus === "match" && ask.kind === "transfer" && (does.kind === "approve" || isAllowanceDelta(does))) {
      cpStatus = "mismatch";
      cpNote = "Same address, but it becomes a spender, not a recipient.";
    }
  }
  rows.push({ key: "counterparty", label: cpLabel, asked: ask.counterparty ?? "Not stated", does: does.counterparty ?? "—", status: cpStatus, note: cpNote });

  // Native value attached to a token call
  if (does.kind !== "native-send") {
    const v = BigInt(does.valueWei || "0");
    rows.push({ key: "value", label: "ETH attached", asked: "None", does: v > 0n ? `${fromRaw(v, 18)} ETH` : "None", status: v > 0n ? "mismatch" : "match", note: v > 0n ? "Ether is attached to a token call. A token send or approval never needs it." : null });
  }

  // ------------------------------------------------------------------ warnings
  if (does.errors.length) w.push({ id: "decode", severity: "warn", title: "Call data problem", detail: does.errors.join(" ") });
  if (does.chainId !== null && does.chainId !== CHAIN.id) w.push({ id: "chain", severity: "danger", title: "Different network", detail: `The draft targets chain ${does.chainId}, not ${CHAIN.name} (${CHAIN.id}).` });
  if (does.counterparty === ZERO) w.push({ id: "zero", severity: "danger", title: "Zero address", detail: "Tokens sent to the zero address are gone for good." });
  if (does.kind === "increase-allowance") w.push({ id: "increase", severity: "danger", title: "Adds to an existing allowance", detail: total !== null ? `The spender's allowance goes from ${fmt(facts.currentAllowance ?? 0n)} to ${totalUnlimited ? "unlimited" : fmt(total)}. The drafted number is only the increase.` : "The drafted number is only the increase; the current allowance was not read, so the total the spender may take is unknown." });
  if (does.kind === "decrease-allowance") w.push({ id: "decrease", severity: "warn", title: "Allowance decrease", detail: total !== null ? `The allowance goes from ${fmt(facts.currentAllowance ?? 0n)} to ${fmt(total)}.` : "Lowers an existing allowance; the current one was not read." });
  if (totalUnlimited && (does.kind === "approve" || does.kind === "increase-allowance")) w.push({ id: "unlimited", severity: "danger", title: "Unlimited approval", detail: `The spender ${short(does.counterparty)} could move all of this token from your wallet, now and later, until you revoke it.` });
  else if (does.kind === "approve") w.push({ id: "approval", severity: "warn", title: "Spending approval", detail: "An approval moves nothing now, but lets the spender take up to the amount later. Revoke what you no longer need." });
  if (does.kind === "transfer-from") w.push({ id: "transferfrom", severity: "warn", title: "Tokens taken from another wallet", detail: `Moves tokens out of ${short(does.from)}, which only works with that wallet's allowance.` });
  if (does.kind === "unknown-call") w.push({ id: "unknown", severity: "warn", title: "Call data not decoded", detail: `Selector ${does.selector ?? "?"} on ${short(does.target)}. Vorith cannot say what it does; the dry run can only say whether it reverts.` });
  if (does.kind !== "native-send" && BigInt(does.valueWei || "0") > 0n) w.push({ id: "value", severity: "danger", title: "Ether attached to a token call", detail: `${fromRaw(does.valueWei, 18)} ETH leaves your wallet with this call on top of the tokens.` });
  if (does.asset?.kind === "erc20" && !does.asset.known) w.push({ id: "token", severity: "info", title: "Token not in Vorith's list", detail: `Symbol and decimals were read from the contract (${facts.tokenSymbol ?? "unknown"} / ${facts.tokenDecimals ?? "unknown"}). Vorith does not judge whether the token itself behaves.` });
  if (facts.counterpartyIsContract === true && (does.kind === "transfer" || does.kind === "native-send" || does.kind === "vault-queue")) w.push({ id: "contract", severity: "warn", title: "Recipient is a contract", detail: "Tokens sent to a contract are only recoverable if that contract has a way to send them back." });
  if (facts.knownCounterparty === false && (sendLike || does.kind === "approve" || does.kind === "increase-allowance")) w.push({ id: "new", severity: "warn", title: "First time to this address", detail: "This wallet has not sent to it before (vault history or this browser's approved drafts). The vault uses its long review window." });
  if (facts.balanceRaw !== null && does.amountRaw !== null && sendLike && !does.unlimited && BigInt(does.amountRaw) > facts.balanceRaw) w.push({ id: "balance", severity: "danger", title: "More than the balance", detail: `The sender holds ${dec !== null ? fromRaw(facts.balanceRaw, dec) : facts.balanceRaw.toString()} ${symbol}; the draft sends more. It would revert.` });
  if (facts.ethWei !== null && facts.feeWei !== null) {
    const need = facts.feeWei + (does.kind === "native-send" ? BigInt(does.amountRaw ?? "0") : BigInt(does.valueWei || "0"));
    if (need > facts.ethWei) w.push({ id: "gas", severity: "danger", title: "Not enough ETH", detail: "The sender's ETH does not cover the value plus the estimated fee." });
  }
  if (facts.dryRun.status === "revert") w.push({ id: "revert", severity: "danger", title: "Dry run reverts", detail: facts.dryRun.reason ?? "The transaction fails against the current chain state." });
  if (facts.dryRun.status === "failed") w.push({ id: "dryfail", severity: "info", title: "Dry run could not run", detail: facts.dryRun.reason ?? "The chain could not be reached." });
  if (facts.dryRun.status === "skipped") w.push({ id: "dryskip", severity: "info", title: "No dry run yet", detail: facts.dryRun.reason ?? "Connect or paste a sender address to run it against the chain." });

  const order: Record<Severity, number> = { danger: 0, warn: 1, info: 2 };
  w.sort((a, b) => order[a.severity] - order[b.severity]);
  return { rows, warnings: w, mismatches: rows.filter((r) => r.status === "mismatch").length, decimals: dec, assetText };
}

/** What the checks above do not cover; shown under every review. */
export const NOT_CHECKED = [
  "Who owns the recipient address. Vorith compares it with what you typed; it cannot tell you whether the person behind it is who you think.",
  "Whether a token contract behaves well (hidden fees, blocklists, upgradeable code). Unknown tokens are labelled, not judged.",
  "Changes on chain between this review and your signature. The dry run is repeated right before signing, but a block can still change things.",
  "Anything your wallet shows that differs from this page. Always read the wallet's own prompt; it is the last word.",
  "Swaps, bridges and multi-step contract calls. These are Concept in this version and show up as unknown call data.",
];

/** Every warning rule above, for the method page (warnings.test.ts keeps this list and the code in step). */
export const CHECKS: { id: string; severity: Severity; rule: string }[] = [
  { id: "chain", severity: "danger", rule: "The draft names a chain other than Robinhood Chain (4663)." },
  { id: "zero", severity: "danger", rule: "Recipient or spender is the zero address." },
  { id: "unlimited", severity: "danger", rule: "An approval (or the allowance after an increase) is 2^255 or more." },
  { id: "increase", severity: "danger", rule: "increaseAllowance: the drafted number adds to the current allowance (total read on chain)." },
  { id: "value", severity: "danger", rule: "Ether is attached to a token call." },
  { id: "balance", severity: "danger", rule: "The sender holds less than the amount drafted." },
  { id: "gas", severity: "danger", rule: "The sender's ETH does not cover value plus the estimated fee." },
  { id: "revert", severity: "danger", rule: "The dry run (eth_call from the sender) reverts." },
  { id: "approval", severity: "warn", rule: "Any spending approval (moves nothing now, allows a later pull)." },
  { id: "decrease", severity: "warn", rule: "decreaseAllowance: an allowance change, not a send." },
  { id: "transferfrom", severity: "warn", rule: "transferFrom: tokens taken from a wallet other than the signer." },
  { id: "unknown", severity: "warn", rule: "Call data that matches none of the decoded shapes." },
  { id: "contract", severity: "warn", rule: "Tokens or ETH sent to an address with contract code." },
  { id: "new", severity: "warn", rule: "First send to this address (vault history or this browser's approved drafts)." },
  { id: "decode", severity: "warn", rule: "Call data with extra bytes after the arguments." },
  { id: "token", severity: "info", rule: "A token not in Vorith's list: symbol and decimals read from the contract." },
  { id: "dryfail", severity: "info", rule: "The dry run could not reach the chain." },
  { id: "dryskip", severity: "info", rule: "No sender address yet, so no dry run." },
];
