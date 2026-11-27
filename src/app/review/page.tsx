import type { Metadata } from "next";
import { CHAIN } from "@/config/brand";
import { PageHead, Tag } from "@/components/site/Kick";
import { ReviewApp } from "@/components/review/ReviewApp";
import { ClientOnly } from "@/components/site/ClientOnly";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/review",
  title: "Review a draft | Vorith",
  description: `Type a request or paste a transaction an assistant drafted. Vorith decodes it, dry-runs it on ${CHAIN.name} and shows what you asked next to what it does, with every mismatch highlighted.`,
});

export default function ReviewPage() {
  return (
    <>
      <PageHead
        n="02"
        kicker="Review"
        right="Ask → draft → diff → decide"
        title={
          <>
            What you asked,
            <br />
            what it does<span className="caret" aria-hidden="true" />
          </>
        }
        lead={
          <>
            One draft at a time: ETH sends, token sends and spending approvals on {CHAIN.name}. Swaps and multi-step calls are Concept and show up as unknown call data. <Tag kind="proto" />
          </>
        }
      />
      <ClientOnly fallback={<div className="wrap pb-28"><p className="muted">Loading the review board…</p></div>}>
        <ReviewApp />
      </ClientOnly>
    </>
  );
}
