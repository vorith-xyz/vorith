import type { Metadata } from "next";
import { BRAND, CHAIN } from "@/config/brand";
import { USDG, WETH, ETH_USD_FEED } from "@/config/dex";
import { CONTRACTS, vaultLive } from "@/config/contracts";
import { PageHead, Tag } from "@/components/site/Kick";
import { CHECKS, NOT_CHECKED } from "@/lib/review/diff";
import { SELECTORS } from "@/lib/review/decode";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/method",
  title: "Method | Vorith",
  description: "How Vorith parses a request, decodes a draft, dry-runs it and compares the two: every rule, every data source, and what it does not check.",
});

export default function MethodPage() {
  return (
    <>
      <PageHead n="05" kicker="Method" right="Every rule, every gap" title="How a review works" lead="Plain code, no language model, every number with its source. If something is not checked, it says so." />
      <div className="wrap prose pb-28">
        <h2>1 · What you asked: the parser</h2>
        <p>
          A deterministic parser reads one request. It understands <code>send|transfer|pay|give|move &lt;amount&gt; &lt;ETH|USDG|WETH|token 0x…&gt; to &lt;0x…&gt;</code>, <code>approve &lt;amount&gt; &lt;asset&gt; for &lt;0x…&gt;</code> and balance checks (<code>check my USDG balance</code>). Amounts must be exact numbers: &quot;all&quot;, &quot;max&quot;, &quot;half&quot; or &quot;1k&quot; become a question. A symbol it does not know asks for the token address, because symbols are not unique. A network other than {CHAIN.name} is recorded and shown as a mismatch.
        </p>
        <h2>2 · What it does: the decoder</h2>
        <p>The draft is read from its call data only, never from any description that came with it. Decoded shapes:</p>
        <table className="tbl mt-4">
          <thead>
            <tr>
              <th>Shape</th>
              <th>Selector</th>
              <th>Shown as</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>Empty data + value</td><td>—</td><td>Send ETH</td></tr>
            <tr><td>transfer(address,uint256)</td><td>{SELECTORS.transfer}</td><td>Token transfer</td></tr>
            <tr><td>approve(address,uint256)</td><td>{SELECTORS.approve}</td><td>Spending approval (sets the allowance)</td></tr>
            <tr><td>increaseAllowance(address,uint256)</td><td>{SELECTORS.increaseAllowance}</td><td>Allowance increase: total = current allowance read on chain + increase; never a Match for an approve ask</td></tr>
            <tr><td>decreaseAllowance(address,uint256)</td><td>{SELECTORS.decreaseAllowance}</td><td>Allowance decrease</td></tr>
            <tr><td>transferFrom(address,address,uint256)</td><td>{SELECTORS.transferFrom}</td><td>Tokens taken from another wallet</td></tr>
            <tr><td>queue(address,address,uint256,bytes32) on the vault</td><td>{SELECTORS.queue}</td><td>Queue in the review vault</td></tr>
            <tr><td>Anything else</td><td>—</td><td>Unknown call data (Concept: swaps, bridges, multicalls)</td></tr>
          </tbody>
        </table>
        <h2>3 · The diff</h2>
        <p>Six rows: Network, Action, Asset (by contract address), Amount (in the token&apos;s own decimals, never rounded), Recipient or spender (lookalikes flagged: same first four and last four hex characters), and Ether attached to a token call. Each row is Match, Mismatch, Not stated or Can&apos;t compare.</p>
        <h2>4 · Dry run and warnings</h2>
        <p>
          With a sender address (connected or pasted, read only) the browser runs <code>eth_call</code> of the exact draft from that address on the latest block, <code>eth_estimateGas</code> for the fee, and reads balances, allowance and the recipient&apos;s code. It is repeated right before the wallet opens. Balance changes are derived from the decoded call and shown only after the dry run passed.
        </p>
        <table className="tbl mt-4" data-testid="checks">
          <thead>
            <tr>
              <th>Rule</th>
              <th>Severity</th>
            </tr>
          </thead>
          <tbody>
            {CHECKS.map((c) => (
              <tr key={c.id}>
                <td>{c.rule}</td>
                <td className={c.severity === "danger" ? "text-[var(--bad)]" : c.severity === "warn" ? "text-[var(--warn)]" : "muted"}>{c.severity}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>5 · Not checked</h2>
        <ul className="plus minus">
          {NOT_CHECKED.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <h2 id="links">6 · Drafts from your assistant</h2>
        <p>
          Any assistant can hand you a review link instead of a raw transaction. The draft rides in the URL fragment, which the browser does not send to the server: <code>{BRAND.url}/review#d=&lt;base64url JSON&gt;</code> with <code>{`{"v":1,"ask":"<request text>","tx":{"to":"0x…","data":"0x…","value":"0","chainId":${CHAIN.id}}}`}</code>.
        </p>
        <p>
          Or call the draft endpoint: <code>GET /api/draft?q=send 25 USDG to 0x…</code> returns what the parser read, the questions it still has, the unsigned transaction, its draft hash and a review link. It reads no chain state, stores nothing and signs nothing. <Tag kind="proto" />
        </p>
        <h2>7 · Data sources</h2>
        <table className="tbl mt-4">
          <tbody>
            <tr><td>Network</td><td>{CHAIN.name}, chain {CHAIN.id}, gas in ETH</td></tr>
            <tr><td>Reads</td><td>The site&apos;s relay (/api/rpc, rate limited, only the shapes above) in front of the public RPC; call data the relay does not serve goes to the public RPC from your browser</td></tr>
            <tr><td>USDG</td><td className="break-all">{USDG.address} (6 decimals, read on chain)</td></tr>
            <tr><td>WETH</td><td className="break-all">{WETH}</td></tr>
            <tr><td>ETH / USD</td><td className="break-all">Chainlink feed {ETH_USD_FEED}</td></tr>
            <tr><td>Review vault</td><td className="break-all">{vaultLive() ? CONTRACTS.vault : "VorithReviewVault, not deployed yet"}</td></tr>
            <tr><td>Queue</td><td>This browser&apos;s storage only; not on chain, not shared</td></tr>
          </tbody>
        </table>
        <h2>8 · Prototype and Concept</h2>
        <p>
          Prototype (runs): parser, built-in drafter, decoder, diff, dry run, warnings, review links, /api/draft, review queue, practice vault, the vault contract with its tests. Concept (not built): swaps and multi-step drafts, an assistant plug-in endpoint, batch simulation, reports, token features.
        </p>
      </div>
    </>
  );
}
