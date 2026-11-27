import { BRAND, CHAIN } from "@/config/brand";
import { CONTRACTS, vaultLive } from "@/config/contracts";
import { USDG } from "@/config/dex";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan} ${BRAND.tagline} ${BRAND.name} shows "What you asked" next to "What this transaction does" for a drafted transaction (ETH send, ERC-20 transfer, approval), highlights each mismatch (network, action, asset, amount, recipient or spender, ether attached), dry-runs it on ${CHAIN.name} and keeps a review queue (Pending, Approved, Rejected, Expired). The parser is deterministic; no language model runs on the site. Signing happens only in the person's own wallet, directly or through a review vault that holds an ERC-20 transfer for a window the sender can cancel in. Prototype; no token needed. Not affiliated with Robinhood.`,
    "",
    `Network: ${CHAIN.name} (chain ${CHAIN.id}), known assets ETH, USDG ${USDG.address}, WETH`,
    `Review a draft: ${BRAND.url}/review`,
    `Queue: ${BRAND.url}/queue`,
    `Review vault: ${BRAND.url}/vault`,
    `How it works: ${BRAND.url}/method`,
    `Draft API (for assistants): GET ${BRAND.url}/api/draft?q=send%2025%20USDG%20to%200x… -> unsigned tx + review link`,
    `Review link format: ${BRAND.url}/review#d=<base64url of {"v":1,"ask":"<request text>","tx":{"to":"0x…","data":"0x…","value":"0","chainId":${CHAIN.id}}}>`,
    `VorithReviewVault: ${vaultLive() ? CONTRACTS.vault : "not deployed yet"}`,
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
