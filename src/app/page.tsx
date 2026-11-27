import Link from "next/link";
import type { Metadata } from "next";
import { BRAND, CHAIN } from "@/config/brand";
import { Kick, Tag } from "@/components/site/Kick";
import { AsciiSphere } from "@/components/home/AsciiSphere";
import { LiveStats } from "@/components/home/LiveStats";
import { FigFoot } from "@/components/home/FigFoot";
import { frameHtml, glyphArt, sphereFrame } from "@/lib/ascii";
import { SAMPLES } from "@/lib/review/samples";
import { reviewPath } from "@/lib/review/link";
import { CHECKS } from "@/lib/review/diff";
import { HOME_DESCRIPTION, HOME_TITLE, appLd, faqLd, ldJson, pageMeta } from "@/lib/seo";
import { FAQ } from "@/lib/faq";

export const metadata: Metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

const MARQUEE = ["Ask", "Draft", "Decode", "Dry run", "Diff", "Decide", "Sign", "Queue", "Cancel"];

const STATEMENT =
  "An assistant can draft a transaction in a second. Vorith puts it in two columns, what you asked and what it would actually do, so a wrong amount, a lookalike address or an approval you never asked for shows up before your wallet opens.";

const COMPARE = [
  { tag: "C/01", title: "Network & action", body: "Which chain the draft targets and what it really calls: a send, a spending approval, a transfer out of another wallet, or call data nobody can read.", chips: ["Chain id", "Selector", "transferFrom", "Unknown data"], shape: "grid" as const },
  { tag: "C/02", title: "Asset & amount", body: "The exact token contract, not just its symbol, and the amount in the token's own decimals. Ten times too much is a mismatch, not a rounding note.", chips: ["Contract", "Decimals", "Unlimited", "Ether attached"], shape: "rings" as const },
  { tag: "C/03", title: "Recipient & spender", body: "The address you typed against the address in the call data, with lookalikes called out: same first and last characters, different wallet.", chips: ["Lookalike", "Contract code", "First time", "Zero address"], shape: "wave" as const },
  { tag: "C/04", title: "Fee & balance", body: "A dry run from your address on the current block: does it revert, what gas it needs, and whether your balance covers the amount and the fee.", chips: ["eth_call", "Estimate", "Balance", "ETH / USD"], shape: "diag" as const },
];

const STEPS = [
  { n: "01", t: "Ask", d: "Type what you want in plain words, or paste a draft from any assistant. The parser keeps only what you said and asks about the rest.", v: 25 },
  { n: "02", t: "Draft", d: "The built-in drafter builds exactly one transaction, or the pasted draft is decoded from its call data, never from its description.", v: 50 },
  { n: "03", t: "Diff", d: "Six fields side by side, each Match, Mismatch or Not stated, then the warnings from the dry run and the fixed rules.", v: 75 },
  { n: "04", t: "Decide", d: "Approve by signing in your wallet, directly or through the review vault, or reject with a reason. Either way it lands in the queue.", v: 100 },
];

export default function Home() {
  const words = STATEMENT.split(" ");
  const bright = 12;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ldJson([appLd, faqLd(FAQ)])} />

      <section className="hero">
        <div className="wrap">
          <div className="hero-grid">
            <div className="hero-in">
              <p className="kick-solo">{"// Human-in-the-loop transaction review_"}</p>
              <h1 className="h1 mt-8">
                Your AI drafts.
                <br />
                You make
                <br />
                the call<span className="caret" aria-hidden="true" />
              </h1>
              <p className="lead mt-8">
                {BRAND.tagline} {BRAND.name} reads a drafted transaction, runs it against {CHAIN.name} and shows every place it differs from what you asked. It never signs for you.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <Link href="/review" className="btn btn-or" data-testid="hero-review">
                  Review a draft <span className="arr">↗</span>
                </Link>
                <Link href="#board" className="btn">
                  Practice drafts [{String(SAMPLES.length).padStart(2, "0")}]
                </Link>
              </div>
              <p className="faint mt-5 text-[12px]">
                No wallet needed to try: practice drafts are <Tag kind="sample" />. Prototype on {CHAIN.name} ({CHAIN.id}).
              </p>
            </div>
            <figure className="fig" aria-label="Animated ASCII figure">
              <div className="fig-head">
                <span>[ Fig.01 — Draft under review ]</span>
                <span>Render 72×36</span>
              </div>
              <AsciiSphere initial={frameHtml(sphereFrame(0))} />
              <FigFoot />
            </figure>
          </div>
          <LiveStats checks={CHECKS.length} />
        </div>
        <div className="marq mt-0" aria-hidden="true">
          <div className="marq-track">
            {[0, 1].map((k) => (
              <span key={k}>
                {MARQUEE.map((m) => (
                  <span key={m}>
                    <i>✦</i> {m}
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="sec" id="why">
        <div className="wrap">
          <Kick n="01" label="Why" right="Read before you sign" />
          <p className="statement mt-14" data-words={bright}>
            {words.map((w, i) => (
              <span key={i} className={`w${i >= bright ? " dim" : ""}`}>
                {w}{" "}
              </span>
            ))}
          </p>
        </div>
      </section>

      <section className="sec" id="board" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <Kick n="02" label="Review board" right="Practice drafts" />
          <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
            <h2 className="h2" data-reveal="">
              Drafts under review
            </h2>
            <Tag kind="sample">Sample data · made-up addresses</Tag>
          </div>
          <div className="rows">
            {SAMPLES.slice(0, 5).map((s, i) => (
              <Link key={s.id} href={reviewPath(s.ask, s.tx)} className="row" data-reveal="" style={{ ["--delay" as string]: `${i * 70}ms` }} data-testid={`board-${s.id}`}>
                <span className="idx">/{String(i + 1).padStart(3, "0")}</span>
                <span className="thumb" aria-hidden="true">
                  {glyphArt(i * 3 + 1, 40, 12, (["blob", "wave", "rings", "grid", "diag"] as const)[i % 5])}
                </span>
                <span className="t">{s.title}</span>
                <span className="meta m1">{s.catchLine.split(":")[0]}</span>
                <span className="meta m2">{s.id === "clean" ? "0 mismatches" : "1+ mismatch"}</span>
                <span className="go" aria-hidden="true">
                  ↗
                </span>
              </Link>
            ))}
          </div>
          <Link href="/review" className="btn btn-sm mt-10">
            Open all practice drafts →
          </Link>
        </div>
      </section>

      <section className="sec alt" id="compare">
        <div className="wrap">
          <Kick n="03" label="What gets compared" right="04 field groups" />
          <h2 className="h2 mt-8" data-reveal="">
            What it compares
          </h2>
          <div className="cards4">
            {COMPARE.map((c, i) => (
              <article key={c.tag} className="card" data-reveal="" style={{ ["--delay" as string]: `${i * 90}ms` }}>
                <span className="tag">[{c.tag}]</span>
                <span className="corner" aria-hidden="true">
                  ↗
                </span>
                <div className="art" aria-hidden="true">
                  {glyphArt(i * 5 + 2, 34, 13, c.shape)}
                </div>
                <h3>{c.title}</h3>
                <p>{c.body}</p>
                <div className="chips">
                  {c.chips.map((x) => (
                    <span key={x} className="chip">
                      {x}
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="sec" id="process">
        <div className="wrap">
          <Kick n="04" label="Process" right="~ one minute per draft" />
          <h2 className="h2 mt-8" data-reveal="">
            How a draft moves
          </h2>
          <div className="steps">
            {STEPS.map((s) => (
              <div key={s.n} className="step">
                <div className="num">{s.n}</div>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
                <div className={`bar ${s.v === 100 ? "full" : ""}`} aria-hidden="true">
                  [<span className="track"><span className="fill" style={{ ["--v" as string]: s.v }} /></span>] {s.v}%
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec alt" id="limits">
        <div className="wrap">
          <Kick n="05" label="Check log" right={`${CHECKS.length} fixed rules`} />
          <h2 className="h2 mt-8" data-reveal="">
            Checked, and not checked.
          </h2>
          <div className="cards3">
            <article className="card" data-reveal="">
              <span className="tag">[ Checked ]</span>
              <ul className="plus">
                <li>Call data decoded on its own, never from the draft&apos;s description</li>
                <li>Dry run from your address on the current block</li>
                <li>Lookalike, zero and contract recipients</li>
                <li>Unlimited approvals and allowance increases, with the resulting total</li>
              </ul>
            </article>
            <article className="card" data-reveal="" style={{ ["--delay" as string]: "90ms" }}>
              <span className="tag">[ Not checked ]</span>
              <ul className="plus minus">
                <li>Who owns the recipient address</li>
                <li>Whether a token&apos;s own code behaves</li>
                <li>Changes between the review and your signature</li>
                <li>Swaps and multi-step calls (Concept)</li>
              </ul>
            </article>
            <article className="card" data-reveal="" style={{ ["--delay" as string]: "180ms" }}>
              <span className="tag">[ Where you sign ]</span>
              <ul className="plus">
                <li>Only in your own wallet; {BRAND.name} holds no keys</li>
                <li>No language model runs on this site; the parser is plain code</li>
                <li>The wallet&apos;s own prompt is the last word: read it too</li>
              </ul>
            </article>
          </div>
        </div>
      </section>

      <section className="sec" id="sign">
        <div className="wrap">
          <Kick n="06" label="Ways to sign" right="No token needed" />
          <h2 className="h2 mt-8" data-reveal="">
            Three ways to approve
          </h2>
          <div className="cards3">
            <article className="card plan" data-reveal="">
              <span className="tag">[ Direct ]</span>
              <div className="big">0 min</div>
              <p className="sub">Sign the reviewed transaction now, from your wallet. It is final once mined.</p>
              <ul className="plus">
                <li>ETH sends, token sends, approvals</li>
                <li>Dry run repeated before the wallet opens</li>
                <li>Logged as Approved in your queue</li>
              </ul>
              <Link href="/review" className="btn">
                Review a draft ↗
              </Link>
            </article>
            <article className="card plan hot" data-reveal="" style={{ ["--delay" as string]: "90ms" }}>
              <span className="tag">[ Review vault ]</span>
              <span className="badge-hot">Undo window</span>
              <div className="big">24 h</div>
              <p className="sub">First time to an address; 15 min after that. Cancel any time before you execute.</p>
              <ul className="plus">
                <li>Token moves into the vault for that one draft</li>
                <li>Cancel returns it; execute pays the fixed recipient</li>
                <li>Your own caps and cooldowns per token</li>
                <li>No admin, no fee, no upgrade</li>
              </ul>
              <Link href="/vault" className="btn btn-or">
                See the vault ↗
              </Link>
            </article>
            <article className="card plan" data-reveal="" style={{ ["--delay" as string]: "180ms" }}>
              <span className="tag">[ Practice ]</span>
              <div className="big">Play money</div>
              <p className="sub">The same vault rules on a practice clock, in your browser. Nothing goes on chain.</p>
              <ul className="plus">
                <li>Queue, wait, cancel, execute</li>
                <li>Move the clock forward to test windows</li>
                <li>Every number marked Sample data</li>
              </ul>
              <Link href="/vault#practice" className="btn">
                Try the practice vault ↗
              </Link>
            </article>
          </div>
        </div>
      </section>

      <section className="sec alt" id="faq">
        <div className="wrap faq-grid">
          <div>
            <p className="kick-solo">{"// 07 — FAQ"}</p>
            <h2 className="h2 mt-6" data-reveal="">
              Questions,
              <br />
              answered.
            </h2>
            <p className="muted mt-6 text-[13px]">
              Not here? Ask on X:{" "}
              <a className="lnk" href={BRAND.x} target="_blank" rel="noreferrer">
                {BRAND.xHandle}
              </a>
            </p>
          </div>
          <div className="faq">
            {FAQ.map((f, i) => (
              <details key={f.q} open={i === 0}>
                <summary>
                  <span className="i">{String(i + 1).padStart(2, "0")}</span>
                  <span className="q">{f.q}</span>
                  <span className="pm" aria-hidden="true" />
                </summary>
                <p className="a">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
