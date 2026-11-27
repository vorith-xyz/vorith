import { BRAND, CHAIN, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { CaBox } from "@/components/site/CaCopy";
import { PageHead, Tag } from "@/components/site/Kick";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbLd, pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol}: the community token of Vorith`,
  description: `${BRAND.symbol} on ${BRAND.chainName}: contract address, launch status and token features (Concept). Reviews, dry runs, the queue and the vault work without the token.`,
});

const FEATURES = [
  ["Extra quota for the draft API", "Concept"],
  ["Batch simulation of many drafts", "Concept"],
  ["Deeper analysis reports", "Concept"],
  ["Review, dry run, queue, review vault", "Works without the token"],
];

export default function TokenPage() {
  const live = TOKEN.isLive;
  const chart = chartUrl(BRAND.ca);
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: BRAND.symbol, path: "/token" }])} />
      <PageHead n="06" kicker={`${BRAND.tokenName} · ${CHAIN.name}`} right="Community token" title={<>{BRAND.symbol}<span className="caret" aria-hidden="true" /></>} lead={`The community token of ${BRAND.name}. Every feature on this site works without it.`} />
      <div className="wrap grid gap-6 pb-28 lg:grid-cols-2">
        <section className="panel grid content-start gap-5" data-testid="token-panel">
          <div className="flex items-center gap-4">
            <img src="/brand/mark-tile.webp?v=613be1ce" alt={`${BRAND.symbol} token logo`} width={52} height={52} className="rounded-[10px]" data-testid="token-logo" />
            <div>
              <p className="text-[22px]">{BRAND.tokenName}</p>
              <p className="text-[12.5px] muted">
                {BRAND.symbol} · {CHAIN.name} · gas ETH
              </p>
            </div>
          </div>
          <CaBox testid="token-ca" />
          <p className="text-[13.5px] muted">
            {live
              ? "This is the only contract of the token. Anything trading under the name at another address is not this project. We never send direct messages first."
              : "Not launched yet. The address is published here and on X at launch; anything earlier is not this project. Launchpad: TBA."}
          </p>
          <div className="flex flex-wrap gap-3">
            <a className="btn btn-or btn-sm" href={buyUrl()} target="_blank" rel="noreferrer">
              {live ? "Open on the launchpad" : "At launch"}
            </a>
            {chart ? (
              <a className="btn btn-sm" href={chart} target="_blank" rel="noreferrer">
                Chart
              </a>
            ) : null}
            <a className="btn btn-sm" href={BRAND.x} target="_blank" rel="noreferrer">
              {BRAND.xHandle}
            </a>
          </div>
        </section>
        <section className="panel">
          <div className="panel-h">
            <span className="l">Token features</span>
            <Tag kind="concept" />
          </div>
          <table className="tbl">
            <tbody>
              {FEATURES.map(([f, s]) => (
                <tr key={f}>
                  <td>{f}</td>
                  <td className="text-right">
                    <Tag kind={s === "Concept" ? "concept" : "proto"}>{s}</Tag>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-5 text-[13.5px] muted">
            Token features are Concept and come only after the review tools prove useful on their own. Holding the token gives no share of fees or income, and nothing here is a promise of value.
          </p>
        </section>
      </div>
    </>
  );
}
