"use client";

import { gwei, useChain } from "@/components/site/useChain";

/* Footer line of the hero figure: live block and gas instead of the reference's coordinates. */
export function FigFoot() {
  const { data } = useChain();
  return (
    <div className="fig-foot">
      <span>
        Blk {data?.block ? data.block.toLocaleString("en-US") : "…"} · Gas {gwei(data?.gasPriceWei)} gwei
      </span>
      <span className="live">Live</span>
    </div>
  );
}
