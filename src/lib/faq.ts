import { BRAND, CHAIN } from "@/config/brand";

export const FAQ = [
  { q: `What does ${BRAND.name} actually do?`, a: `It reviews one drafted transaction at a time. You say what you want (or paste a draft an assistant made); ${BRAND.name} decodes the call data, dry-runs it on ${CHAIN.name} from your address and shows "What you asked" next to "What this transaction does", field by field, with every mismatch highlighted.` },
  { q: "Is there an AI inside?", a: "No language model runs on this site. The request parser and the built-in drafter are plain, deterministic code: missing or vague details become questions, never guesses. Drafts from your own assistant are pasted in, or opened through a review link it builds." },
  { q: "Does it sign or hold my keys?", a: `No. ${BRAND.name} has nothing to sign with. Every approval happens in your own wallet, and the wallet's own prompt is the last word.` },
  { q: "What is the review vault?", a: "An optional two-step send for ERC-20 tokens. Queuing moves the tokens into the vault for that one draft; you can cancel during the review window and get them back, and only you can execute after it, to the recipient fixed at queue time. The window is 24 hours for a first-time recipient and 15 minutes after that, or what you set yourself." },
  { q: "Does a clean review mean a transaction is fine?", a: "It means the draft matches what you asked and the dry run passed. It does not tell you who owns an address, whether a token's own code behaves, or what changes on chain after the review. The method page lists every check and every gap." },
  { q: `Do I need ${BRAND.symbol}?`, a: "No. Reviews, dry runs, the queue and the vault work without any token. Token features (extra API quota, batch simulation, deeper reports) are Concept and not built." },
];
