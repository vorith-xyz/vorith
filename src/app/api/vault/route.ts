import { NextResponse } from "next/server";
import { isAddress } from "@/config/brand";
import { USDG } from "@/config/dex";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { vaultLive, walletView } from "@/lib/server/vault";
import { bad, fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* One wallet's review-vault drafts and policy: ?sender=0x…[&token=0x…][&to=0x…] (to = is this recipient known?). */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "vault", 30, 900))) return tooMany();
  if (!vaultLive()) return NextResponse.json({ deployed: false }, { headers: { "cache-control": "no-store" } });
  const u = new URL(request.url);
  const sender = u.searchParams.get("sender") ?? "";
  const token = u.searchParams.get("token") || USDG.address;
  const to = u.searchParams.get("to");
  if (!isAddress(sender) || !isAddress(token) || (to !== null && to !== "" && !isAddress(to))) return bad("Give ?sender=0x… (and optional token / to addresses).");
  try {
    return ok({ deployed: true, readAt: Date.now(), ...(await walletView(sender, token, to && isAddress(to) ? to : null)) }, 5);
  } catch (e) {
    return fail(e);
  }
}
