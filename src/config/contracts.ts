import { isAddress } from "@/config/brand";

/*
 * Vorith's own contract on Robinhood Chain (chain 4663). Deployed 27 Nov 2026 by the owner; address, block and creation tx
 * below. Check it yourself: `npm run verify-deployment -- --vault <address> --vault-tx <tx>` prints MATCH.
 *   vault  VorithReviewVault (+ internal library VorithPolicyMath, inlined): a two-step ERC-20 send. queue() moves the tokens of
 *          one reviewed draft into the vault, the sender can cancel during the review window (tokens come back), execute()
 *          after the window pays the recipient fixed at queue time. Longer window for first-time recipients, per-wallet
 *          policy (max per draft, cooldown; loosening waits). No admin, no fee, no upgrade, not payable.
 */
const DEPLOYED = {
  vault: "0xabfa53410f1a6b03984428c91dd1b5c0535b69f7",
  /** Block of the deployment transaction (log scans start here). */
  block: 124236828,
  /** Creation transaction. */
  tx: "0x00f4a82761f6e61e87a66895fd7a0f861351d8a25ba290f41a0cde51f5e5186e",
};

/**
 * Local tests only: NEXT_PUBLIC_VORITH_TEST_CONTRACTS='{"vault":"0x…","block":1}' at build time points a second build at a
 * contract on an anvil chain. Never set it on Vercel.
 */
function testOverride(): typeof DEPLOYED | null {
  const raw = process.env.NEXT_PUBLIC_VORITH_TEST_CONTRACTS;
  if (!raw) return null;
  try {
    const v = { ...DEPLOYED, ...(JSON.parse(raw) as Partial<typeof DEPLOYED>) };
    return isAddress(v.vault) ? v : null;
  } catch {
    return null;
  }
}

export const CONTRACTS = testOverride() ?? DEPLOYED;
export const vaultLive = () => isAddress(CONTRACTS.vault);
export const CONTRACT_NAME = "VorithReviewVault" as const;
