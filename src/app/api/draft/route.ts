import { NextResponse } from "next/server";
import { BRAND } from "@/config/brand";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { parseAsk } from "@/lib/review/parse";
import { buildDraft, draftHash } from "@/lib/review/draft";
import { reviewPath } from "@/lib/review/link";

export const dynamic = "force-dynamic";

/*
 * Draft endpoint for assistants and scripts: GET /api/draft?q=send 25 USDG to 0x… returns what the deterministic parser read, the
 * unsigned transaction the built-in drafter made from it (or the questions to answer first) and a review link. It reads no chain
 * state, stores nothing and never signs: the link opens the review page, which decodes and dry-runs the draft again.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "draft", 30, 900))) return tooMany();
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 400);
  if (!q.trim()) return NextResponse.json({ error: "Give ?q=<request>, for example ?q=send 25 USDG to 0x…" }, { status: 400 });
  const ask = parseAsk(q);
  const built = buildDraft(ask);
  const asset = ask.asset ? { kind: ask.asset.kind, symbol: ask.asset.symbol, address: ask.asset.address, decimals: ask.asset.decimals } : null;
  return NextResponse.json(
    {
      parser: "deterministic (no language model)",
      ask: { kind: ask.kind, amount: ask.amount, asset, counterparty: ask.counterparty, network: ask.network ?? "Robinhood Chain (assumed)" },
      questions: ask.questions,
      tx: built.tx,
      draftHash: built.tx ? draftHash(ask.raw, built.tx) : null,
      review: built.tx ? `${BRAND.url}${reviewPath(ask.raw, built.tx)}` : null,
      note: "Unsigned. Open the review link, compare both columns, and sign only in your own wallet.",
    },
    { headers: { "cache-control": "no-store" } },
  );
}
