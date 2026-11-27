"use client";

import { useState } from "react";
import artifacts from "@/lib/contracts/artifacts.json";
import { CHAIN } from "@/config/brand";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { explain, waitForReceipt } from "@/lib/client";

/* Deploys VorithReviewVault from the owner's wallet and prints what to paste into src/config/contracts.ts. */
export function DeployPanel() {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const [out, setOut] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const a = artifacts.contracts.VorithReviewVault;

  async function deploy() {
    setErr(null);
    setOut(null);
    setBusy(true);
    try {
      const hash = await wallet.sendTransaction({ data: a.creation });
      const r = await waitForReceipt(hash, 300_000);
      if (!r.ok || !r.contractAddress) throw new Error("The deployment reverted.");
      setOut(`vault: "${r.contractAddress}",\nblock: ${r.blockNumber},\ntx: "${hash}",`);
    } catch (e) {
      setErr(explain(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap pb-28">
      <section className="panel grid max-w-[720px] gap-4">
        <p className="text-[13.5px] muted">
          Creation code {(a.creation.length - 2) / 2} bytes, sha256 {a.sha256.slice(0, 16)}…. Network: {CHAIN.name} ({CHAIN.id}).
        </p>
        {!wallet.address ? (
          <button type="button" className="btn btn-or" onClick={open}>
            Connect the owner wallet
          </button>
        ) : !wallet.onChain ? (
          <button type="button" className="btn" onClick={wallet.switchNetwork}>
            Switch to {CHAIN.name}
          </button>
        ) : (
          <button type="button" className="btn btn-or" disabled={busy} onClick={deploy} data-testid="deploy-go">
            {busy ? "Waiting for the receipt…" : "Deploy VorithReviewVault"}
          </button>
        )}
        {err ? <p className="note bad">{err}</p> : null}
        {out ? (
          <pre className="block" data-testid="deploy-out">
            {out}
          </pre>
        ) : null}
        <p className="text-[12.5px] faint">Then: paste the three lines into DEPLOYED in src/config/contracts.ts, run npm run verify-deployment, and verify the source with the kit in referensi/explorer.</p>
      </section>
    </div>
  );
}
