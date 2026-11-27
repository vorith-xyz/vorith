/*
 * Reason bits and constants of VorithReviewVault (contracts/src/VorithPolicyMath.sol), with plain words. bits.test.ts reads
 * the Solidity file and fails when anything here drifts from the contract.
 */

export type BitWord = { bit: number; key: string; label: string; help: string };

export const QUEUE_BITS: BitWord[] = [
  { bit: 0, key: "Q_ZERO_AMOUNT", label: "Amount is zero", help: "Queue a positive amount." },
  { bit: 1, key: "Q_ZERO_RECIPIENT", label: "No recipient", help: "The recipient is the zero address." },
  { bit: 2, key: "Q_BAD_RECIPIENT", label: "Recipient not allowed", help: "The recipient is the sender, the vault or the token contract itself." },
  { bit: 3, key: "Q_TOKEN_NOT_CONTRACT", label: "Token has no code", help: "The token address is not a contract (native ETH is not supported by the vault)." },
  { bit: 4, key: "Q_OVER_MAX", label: "Over your max per draft", help: "Your own token rule caps one draft below this amount." },
  { bit: 5, key: "Q_COOLDOWN", label: "Cooldown running", help: "Your own token rule asks for a pause between two drafts of this token." },
  { bit: 6, key: "Q_LOW_ALLOWANCE", label: "Allowance too low", help: "Approve the vault for exactly this amount first." },
  { bit: 7, key: "Q_LOW_BALANCE", label: "Balance too low", help: "The wallet holds less than the amount." },
  { bit: 8, key: "Q_TOO_MANY_OPEN", label: "Too many open drafts", help: "Execute or cancel some of your 50 open drafts first." },
  { bit: 9, key: "Q_AMOUNT_TOO_LARGE", label: "Amount too large", help: "Above 2^128 − 1 units." },
  { bit: 10, key: "Q_ZERO_DRAFT_HASH", label: "No draft hash", help: "A queued transfer must carry the hash of the reviewed draft." },
];

export const NOTE_BITS: BitWord[] = [{ bit: 16, key: "N_FIRST_TIME", label: "First-time recipient", help: "The long review window applies." }];

export const ACTION_BITS: BitWord[] = [
  { bit: 0, key: "A_UNKNOWN", label: "No such draft", help: "There is no queued draft with this number." },
  { bit: 1, key: "A_NOT_SENDER", label: "Sender only", help: "Only the wallet that queued the draft can execute or cancel it." },
  { bit: 2, key: "A_NOT_QUEUED", label: "Already closed", help: "The draft was executed or cancelled." },
  { bit: 3, key: "A_TOO_EARLY", label: "Review window still running", help: "Execute opens when the window ends; cancel works now." },
  { bit: 4, key: "A_EXPIRED", label: "Expired", help: "Execute closed 7 days after the window; cancel to get the tokens back." },
];

export const POLICY_BITS: BitWord[] = [
  { bit: 0, key: "P_KNOWN_RANGE", label: "Known-recipient window out of range", help: "Between 5 minutes and 14 days." },
  { bit: 1, key: "P_NEW_RANGE", label: "First-time window out of range", help: "Between 1 hour and 14 days." },
  { bit: 2, key: "P_NEW_SHORTER", label: "First-time window shorter than the known one", help: "First-time recipients get at least the known-recipient window." },
  { bit: 3, key: "P_COOLDOWN_RANGE", label: "Cooldown too long", help: "At most 7 days." },
  { bit: 4, key: "P_TOKEN_ZERO", label: "No token", help: "Pick a token for the rule." },
];

export const Q_REFUSALS = (1 << 11) - 1;
export const N_FIRST_TIME = 1 << 16;

export const LIMITS = {
  MIN_KNOWN_WINDOW: 5 * 60,
  MIN_NEW_WINDOW: 60 * 60,
  MAX_WINDOW: 14 * 24 * 3600,
  DEFAULT_KNOWN_WINDOW: 15 * 60,
  DEFAULT_NEW_WINDOW: 24 * 3600,
  EXECUTE_GRACE: 7 * 24 * 3600,
  MAX_COOLDOWN: 7 * 24 * 3600,
  MAX_OPEN: 50,
} as const;

export function namesOf(bits: bigint | number, table: BitWord[]): BitWord[] {
  const b = BigInt(bits);
  return table.filter((w) => (b >> BigInt(w.bit)) & 1n);
}

/** Draft view states of stateOf(id): the contract's View enum order. */
export const VIEW = ["None", "In review", "Ready", "Expired", "Executed", "Cancelled"] as const;
export type ViewName = (typeof VIEW)[number];

export function windowText(s: number) {
  if (s % 86400 === 0) return `${s / 86400} day${s === 86400 ? "" : "s"}`;
  if (s % 3600 === 0) return `${s / 3600} hour${s === 3600 ? "" : "s"}`;
  if (s % 60 === 0) return `${s / 60} min`;
  return `${s} s`;
}
