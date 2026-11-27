import type { Metadata } from "next";
import { CHAIN } from "@/config/brand";
import { CONTRACTS, vaultLive } from "@/config/contracts";
import { Kick, PageHead, Tag } from "@/components/site/Kick";
import { PracticeVault } from "@/components/vault/PracticeVault";
import { ClientOnly } from "@/components/site/ClientOnly";
import { VaultPolicy } from "@/components/vault/VaultPolicy";
import { LIMITS, windowText } from "@/lib/vault/bits";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/vault",
  title: "Review vault | Vorith",
  description: `A two-step ERC-20 send on ${CHAIN.name}: queue a reviewed transfer, cancel during the review window to get it back, execute after it to pay the fixed recipient. Longer window for first-time recipients.`,
});

const RULES = [
  ["Queue", "Pulls exactly the drafted amount of one ERC-20 into the vault for that draft, with the draft's hash. Fee-on-transfer tokens are refused (the amount received is measured)."],
  ["Review window", `${windowText(LIMITS.DEFAULT_NEW_WINDOW)} for a recipient this wallet never paid through the vault, ${windowText(LIMITS.DEFAULT_KNOWN_WINDOW)} after that, until you set your own (${windowText(LIMITS.MIN_KNOWN_WINDOW)} to ${windowText(LIMITS.MAX_WINDOW)}).`],
  ["Cancel", "Any time while the draft is queued, also after it expired. The tokens go back to the sender, nowhere else."],
  ["Execute", `Only the sender, only after the window, and within ${windowText(LIMITS.EXECUTE_GRACE)} of it. The tokens go to the recipient fixed at queue time.`],
  ["Policy", "Per wallet: windows, and per token a max per draft and a cooldown. Tightening applies at once; loosening waits out your current first-time window."],
  ["No one else", "No owner, no admin, no pause, no fee, no upgrade. Not payable: native ETH is not supported in this version."],
];

export default function VaultPage() {
  return (
    <>
      <PageHead
        n="04"
        kicker="Review vault"
        right="VorithReviewVault"
        title={
          <>
            An undo window
            <br />
            for token sends<span className="caret" aria-hidden="true" />
          </>
        }
        lead={
          <>
            Approve a reviewed transfer into the vault instead of straight to the recipient. You keep a window to change your mind. {vaultLive() ? <Tag kind="live">Deployed</Tag> : <Tag kind="concept">Contract not deployed yet</Tag>}
          </>
        }
      />
      <section className="wrap pb-16">
        <div className="cards3" style={{ marginTop: 0 }}>
          {RULES.map(([t, d], i) => (
            <article key={t} className="card" data-reveal="" style={{ ["--delay" as string]: `${(i % 3) * 80}ms` }}>
              <span className="tag">[V/{String(i + 1).padStart(2, "0")}]</span>
              <h3 className="mt-4">{t}</h3>
              <p>{d}</p>
            </article>
          ))}
        </div>
        <p className="note warn mt-6 text-[13px]">
          The vault holds tokens while a draft waits, so it needs an independent security review before real volumes; start with small amounts. {vaultLive() ? `Address: ${CONTRACTS.vault}.` : ""}
        </p>
      </section>
      <section className="wrap pb-16">
        <VaultPolicy />
      </section>
      <section className="sec alt" id="practice">
        <div className="wrap">
          <Kick label="Practice vault" right="Play money · practice clock" />
          <h2 className="h2 mt-8 mb-8" data-reveal="">
            Try every rule, nothing on chain
          </h2>
          <ClientOnly fallback={<p className="muted">Loading the practice vault…</p>}>
            <PracticeVault />
          </ClientOnly>
        </div>
      </section>
    </>
  );
}
