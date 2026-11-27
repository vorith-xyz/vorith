import type { Metadata } from "next";
import { PageHead, Tag } from "@/components/site/Kick";
import { QueueApp } from "@/components/queue/QueueApp";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/queue",
  title: "Review queue | Vorith",
  description: "Every draft you reviewed, Pending, Approved, Rejected or Expired, with its mismatches and the transaction it became. Plus your drafts in the review vault.",
});

export default function QueuePage() {
  return (
    <>
      <PageHead
        n="03"
        kicker="Queue"
        right="Pending · Approved · Rejected · Expired"
        title={
          <>
            Review queue<span className="caret" aria-hidden="true" />
          </>
        }
        lead={
          <>
            Every reviewed draft and what you decided, kept in this browser. Vault drafts are read from the contract. <Tag kind="proto" />
          </>
        }
      />
      <QueueApp />
    </>
  );
}
