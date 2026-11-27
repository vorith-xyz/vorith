import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { recentActivity, vaultLive } from "@/lib/server/vault";
import { fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* Recent queue / execute / cancel events of the review vault (all wallets), with the block range read and any gaps. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "vault-activity", 20, 600))) return tooMany();
  if (!vaultLive()) return NextResponse.json({ deployed: false }, { headers: { "cache-control": "no-store" } });
  try {
    return ok({ deployed: true, readAt: Date.now(), ...(await recentActivity("all")) }, 15);
  } catch (e) {
    return fail(e);
  }
}
