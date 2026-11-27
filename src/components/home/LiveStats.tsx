"use client";

import { gwei, useChain } from "@/components/site/useChain";
import { Tag } from "@/components/site/Kick";

/* The reference's four-figure row, with real numbers: two facts about the checks themselves and two live chain reads. */
export function LiveStats({ checks }: { checks: number }) {
  const { data } = useChain();
  const age = data?.time && data.readAt ? Math.max(0, Math.round(data.readAt / 1000 - data.time)) : null;
  return (
    <div className="stats" data-testid="stats">
      <div className="stat">
        <div className="n" data-count="6">
          6
        </div>
        <div className="l">Fields compared per draft</div>
        <div className="src">network · action · asset · amount · recipient · ether</div>
      </div>
      <div className="stat">
        <div className="n" data-count={checks}>
          {checks}
        </div>
        <div className="l">Warning checks</div>
        <div className="src">fixed rules, listed on /method</div>
      </div>
      <div className="stat">
        <div className="n" data-testid="stat-block">
          {data?.block ? data.block.toLocaleString("en-US") : "…"}
        </div>
        <div className="l">
          Latest block <Tag kind="live" />
        </div>
        <div className="src">{age !== null ? `block was ${age}s old when read · via relay` : "reading the chain"}</div>
      </div>
      <div className="stat">
        <div className="n">{data?.gasPriceWei ? gwei(data.gasPriceWei) : "…"}</div>
        <div className="l">Gas price, gwei</div>
        <div className="src">{data?.ethUsd ? `ETH $${data.ethUsd.price.toFixed(2)} · Chainlink feed` : "eth_gasPrice on Robinhood Chain"}</div>
      </div>
    </div>
  );
}
