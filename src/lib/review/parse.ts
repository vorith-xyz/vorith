import { ETH, bySymbol, unknownToken, type Asset } from "./tokens";

/*
 * The "What you asked" side. A deterministic parser (no language model) reads one plain-English request and keeps only what
 * the person actually said. Anything missing or ambiguous becomes a question; nothing is guessed. Grammar (case-insensitive):
 *
 *   transfer   send|transfer|pay|give|move  <amount> <SYMBOL | token 0x…>  to <0x…>      [on <network>]
 *              pay <0x…> <amount> <SYMBOL>
 *   approve    approve|allow <0x… spender> to spend <amount> <SYMBOL>   |   approve <amount> <SYMBOL> for <0x…>
 *   balance    (check|show|what is|what's) [my|0x…] <SYMBOL> balance   |   balance of <0x…> [in <SYMBOL>]
 *
 * Amounts are plain decimals ("25", "0.5", "1,000.25"). "all", "max", "half", "everything" and shorthand like "1k" are refused
 * with a question: a review needs an exact number.
 */

export type AskKind = "transfer" | "approve" | "balance" | "unknown";

export type Ask = {
  raw: string;
  kind: AskKind;
  /** Decimal string exactly as written (commas removed), or null when not stated. */
  amount: string | null;
  asset: Asset | null;
  /** A symbol the person typed that is not in the known list (needs a token address). */
  unknownSymbol: string | null;
  /** Recipient (transfer) or spender (approve), lower case. */
  counterparty: string | null;
  /** Owner whose balance to read (balance asks); "self" means the connected / sender wallet. */
  owner: string | "self" | null;
  /** Network named in the request, or null when none was named (Robinhood Chain is then assumed and shown as assumed). */
  network: string | null;
  questions: string[];
};

const ADDR = /0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g;
const NUM = /(?<![\w.])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?![\w.])/;
const VAGUE = /\b(all|max|maximum|everything|half|whole|entire|rest)\b/;
const SHORTHAND = /\b\d+(?:\.\d+)?\s?(k|m|b|bn|mm)\b/;
const NETWORKS: [RegExp, string][] = [
  [/\brobinhood(\s+chain)?\b|\brh\b|\b4663\b/, "Robinhood Chain"],
  [/\b(ethereum|mainnet|eth mainnet|l1)\b/, "Ethereum"],
  [/\bbase\b/, "Base"],
  [/\barbitrum\b/, "Arbitrum One"],
  [/\b(solana|sol chain)\b/, "Solana"],
  [/\b(bsc|bnb chain|binance smart chain)\b/, "BNB Chain"],
  [/\bpolygon\b/, "Polygon"],
  [/\boptimism\b/, "OP Mainnet"],
];
const WORD_SYMBOL = /^[a-z][a-z0-9]{1,9}$/;
const NOT_SYMBOLS = new Set(["to", "for", "on", "of", "my", "the", "a", "an", "and", "please", "now", "token", "tokens", "coins", "coin", "in", "from", "balance", "worth", "address", "wallet", "chain", "network", "dollars", "usd", "bucks"]);

function questionsFor(ask: Ask): string[] {
  const q: string[] = [];
  if (ask.kind === "unknown") q.push("What should happen: send, approve or check a balance?");
  if (ask.kind === "transfer" || ask.kind === "approve") {
    if (ask.amount === null) q.push("How much exactly? Write a number, for example 25.");
    if (!ask.asset && !ask.unknownSymbol) q.push("Which asset? Name ETH, USDG or WETH, or write token 0x… for any other ERC-20.");
    if (ask.unknownSymbol) q.push(`"${ask.unknownSymbol.toUpperCase()}" is not a token this parser knows by name. Paste its contract address (token 0x…): symbols are not unique.`);
    if (!ask.counterparty) q.push(ask.kind === "transfer" ? "To which address? Write to 0x… (40 hex characters)." : "Which spender? Write the 0x… address that may spend.");
    if (ask.kind === "approve" && ask.asset?.kind === "native") q.push("ETH (native) cannot be approved; only ERC-20 tokens have allowances.");
  }
  if (ask.kind === "balance" && !ask.asset && !ask.unknownSymbol) q.push("Which asset's balance? ETH, USDG, WETH or token 0x….");
  if (ask.network && ask.network !== "Robinhood Chain") q.push(`You named ${ask.network}. Vorith reviews Robinhood Chain (4663) only; anything drafted for another network is a mismatch.`);
  return q;
}

export function parseAsk(input: string): Ask {
  const raw = input.replace(/\s+/g, " ").trim().slice(0, 400);
  const text = raw.toLowerCase();
  const ask: Ask = { raw, kind: "unknown", amount: null, asset: null, unknownSymbol: null, counterparty: null, owner: null, network: null, questions: [] };
  if (!text) {
    ask.questions = ["Type a request, for example: send 25 USDG to 0x…"];
    return ask;
  }

  for (const [re, name] of NETWORKS) {
    if (re.test(text) && !(name === "Ethereum" && /\beth\b/.test(text) && !/\b(ethereum|mainnet|l1)\b/.test(text))) {
      ask.network = name;
      break;
    }
  }

  if (/\b(approve|allow|allowance|permit)\b/.test(text)) ask.kind = "approve";
  else if (/\b(send|transfer|pay|give|move|tip|withdraw to)\b/.test(text)) ask.kind = "transfer";
  else if (/\b(balance|how much|holdings|holding)\b/.test(text)) ask.kind = "balance";

  // Addresses: "token 0x…" names an asset; the rest are counterparties / owners.
  const tokenAddr = /\btoken\s+(0x[0-9a-fA-F]{40})(?![0-9a-fA-F])/i.exec(raw)?.[1] ?? null;
  const addrs = [...raw.matchAll(ADDR)].map((m) => m[0].toLowerCase()).filter((a) => a !== tokenAddr?.toLowerCase());
  const uniq = [...new Set(addrs)];

  if (tokenAddr) ask.asset = unknownToken(tokenAddr);

  // Symbol: the word right after the amount, else any known symbol word.
  const stripped = text.replace(ADDR, " ").replace(/\btoken\s+/g, " ");
  const num = NUM.exec(stripped);
  if (!ask.asset) {
    let sym: string | null = null;
    if (num) {
      const after = stripped.slice(num.index + num[0].length).trim().split(/[\s,.;!?]+/)[0] ?? "";
      if (WORD_SYMBOL.test(after) && !NOT_SYMBOLS.has(after)) sym = after;
    }
    const known = stripped.split(/[^a-z0-9]+/).find((w) => bySymbol(w));
    if (sym && bySymbol(sym)) ask.asset = bySymbol(sym);
    else if (known) ask.asset = bySymbol(known);
    else if (sym && sym !== "eth") ask.unknownSymbol = sym;
    if (!ask.asset && /\bether\b/.test(stripped)) ask.asset = ETH;
  }

  if (ask.kind === "transfer" || ask.kind === "approve") {
    if (VAGUE.test(stripped) || SHORTHAND.test(stripped)) {
      ask.amount = null;
      ask.questions.push("Vague amounts (all, max, half, 1k) are not reviewed. Write the exact number.");
    } else if (num) {
      ask.amount = num[1].replace(/,/g, "");
    }
    if (uniq.length === 1) ask.counterparty = uniq[0];
    else if (uniq.length > 1) {
      // "to 0x…" / "for 0x…" wins when exactly one address follows it.
      const marked = [...raw.matchAll(/\b(?:to|for|spender)\s+(0x[0-9a-fA-F]{40})(?![0-9a-fA-F])/gi)].map((m) => m[1].toLowerCase());
      const set = [...new Set(marked)];
      if (set.length === 1) ask.counterparty = set[0];
      else ask.questions.push("The request names more than one address. Keep one recipient per draft.");
    }
  }

  if (ask.kind === "balance") {
    if (uniq.length === 1) ask.owner = uniq[0];
    else if (uniq.length > 1) ask.questions.push("Name one address per balance check.");
    else ask.owner = "self";
  }

  if (ask.amount !== null && Number(ask.amount) === 0) {
    ask.questions.push("The amount is zero. Write the amount you mean to send.");
  }

  ask.questions = [...ask.questions, ...questionsFor(ask)];
  return ask;
}

/** True when the ask is complete enough for the built-in drafter to build a transaction. */
export const draftable = (a: Ask) =>
  (a.kind === "transfer" || a.kind === "approve") &&
  a.amount !== null &&
  Number(a.amount) > 0 &&
  a.asset !== null &&
  a.counterparty !== null &&
  !(a.kind === "approve" && a.asset.kind === "native") &&
  (a.network === null || a.network === "Robinhood Chain");
