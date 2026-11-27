import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CONTRACTS, vaultLive } from "@/config/contracts";
import { NAV } from "@/config/nav";
import { CaBox } from "@/components/site/CaCopy";
import { PixelWord } from "@/components/site/PixelWord";

/* The reference's closing block: "ready" kicker, a big line with the caret, contact on the right; four columns; the giant pixel
 * wordmark; a bottom line with copyright, legal-style links and "back to top". */
export function SiteFooter() {
  return (
    <footer className="ft">
      <div className="wrap">
        <p className="kick-solo">{"// Ready when you are"}</p>
        <div className="ft-cta mt-6">
          <h2 className="h1" style={{ fontSize: "clamp(38px, 5vw, 78px)" }} data-reveal="">
            Read it before
            <br />
            you sign it<span className="caret" aria-hidden="true" />
          </h2>
          <div className="grid justify-items-start gap-4 min-[900px]:justify-items-end">
            <CaBox testid="footer-ca" />
            <Link href="/review" className="btn btn-or">
              Review a draft now <span className="arr">↗</span>
            </Link>
          </div>
        </div>
        <div className="ft-cols">
          <div>
            <h4>Sitemap</h4>
            <ul>
              {NAV.map((n) => (
                <li key={n.href}>
                  <Link href={n.href}>{n.label}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4>Social</h4>
            <ul>
              <li>
                <a href={BRAND.x} target="_blank" rel="noreferrer">
                  X / {BRAND.xHandle} ↗
                </a>
              </li>
              {hasGithub ? (
                <li>
                  <a href={BRAND.github} target="_blank" rel="noreferrer">
                    GitHub ↗
                  </a>
                </li>
              ) : null}
              <li>
                <a href="/llms.txt">llms.txt</a>
              </li>
            </ul>
          </div>
          <div>
            <h4>Network</h4>
            <ul className="muted">
              <li>{CHAIN.name}</li>
              <li>Chain id {CHAIN.id}</li>
              <li>Gas: ETH</li>
              <li>
                <a href={CHAIN.explorer} target="_blank" rel="noreferrer">
                  Explorer ↗
                </a>
              </li>
            </ul>
          </div>
          <div>
            <h4>Contract</h4>
            <ul className="muted">
              <li>VorithReviewVault</li>
              <li className="break-all">{vaultLive() ? CONTRACTS.vault : "Not deployed yet"}</li>
              <li>No admin · no fee · no upgrade</li>
            </ul>
          </div>
        </div>
        <PixelWord word="VORITH" />
        <div className="ft-bottom">
          <span>© 2026 {BRAND.name} · not affiliated with Robinhood</span>
          <span>Prototype · nothing here is financial advice</span>
          <a href="#top" className="orange">
            ▲ Back to top
          </a>
        </div>
      </div>
    </footer>
  );
}
