"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NAV } from "@/config/nav";
import { BRAND, CHAIN } from "@/config/brand";
import { Wordmark } from "@/components/site/Mark";
import { CloseIcon, MenuIcon } from "@/components/site/Icons";
import { NavWallet } from "@/components/wallet/WalletButton";
import { CaBox } from "@/components/site/CaCopy";
import { useFocusTrap } from "@/components/site/useFocusTrap";
import { gwei, useChain } from "@/components/site/useChain";

/*
 * The reference's top: a thin status bar (left: availability, middle: identity, right: local time + system state; here the live
 * chain block and gas), then the header: pixel logo, bracketed numbered navigation, an orange call to action, the wallet.
 */
function useClock() {
  const [t, setT] = useState<string | null>(null);
  useEffect(() => {
    const f = () => {
      const d = new Date();
      const off = -d.getTimezoneOffset() / 60;
      setT(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} UTC${off >= 0 ? "+" : ""}${off}`);
    };
    f();
    const id = setInterval(f, 15_000);
    return () => clearInterval(id);
  }, []);
  return t;
}

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const { data, error } = useChain();
  const clock = useClock();
  return (
    <>
      <div className="topbar" data-testid="net-strip">
        <span>
          <span className="dot" aria-hidden="true" />
          Review open · no wallet needed to try
        </span>
        <span className="mid">
          {`${BRAND.domain} // chain ${CHAIN.id} // block ${data?.block ? data.block.toLocaleString("en-US") : "…"}`}
        </span>
        <span className="end">
          {`Local ${clock ?? "--:--"} // gas ${gwei(data?.gasPriceWei)} gwei // ${error && !data ? "rpc.busy" : data ? "sys.ok" : "sys.…"}`}
        </span>
      </div>
      <header className="hd">
        <div className="wrap hd-in">
          <Link href="/" aria-label={`${BRAND.name} home`} className="shrink-0">
            <Wordmark />
          </Link>
          <nav aria-label="Main" className="nav">
            {NAV.map((n) => {
              const cur = n.href === "/" ? path === "/" : path === n.href || path.startsWith(`${n.href}/`);
              return (
                <Link key={n.href} href={n.href} aria-current={cur ? "page" : undefined}>
                  <span className="br">[</span>
                  {n.n} {n.label}
                  <span className="br">]</span>
                </Link>
              );
            })}
          </nav>
          <div className="hd-r">
            <Link href="/review" className="btn btn-or hd-cta">
              Review a draft <span className="arr">↗</span>
            </Link>
            <NavWallet label="Connect" />
            <button type="button" className="burger" aria-label="Open the menu" aria-expanded={open} onClick={() => setOpen(true)} data-testid="menu-open">
              <MenuIcon size={18} />
            </button>
          </div>
        </div>
        <span className="hd-progress" aria-hidden="true" />
      </header>
      {open ? <MobileMenu onClose={() => setOpen(false)} path={path} /> : null}
    </>
  );
}

function MobileMenu({ onClose, path }: { onClose: () => void; path: string }) {
  const trap = useRef<HTMLDivElement>(null);
  useFocusTrap(trap, true, onClose);
  return createPortal(
    <div className="drawer" role="dialog" aria-modal="true" aria-label="Menu" ref={trap} data-testid="menu">
      <div className="flex h-[52px] items-center justify-between">
        <Wordmark />
        <button type="button" className="rq-iconbtn" aria-label="Close the menu" onClick={onClose}>
          <CloseIcon size={16} />
        </button>
      </div>
      <nav className="mt-6" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} onClick={onClose} className="it" aria-current={path === n.href ? "page" : undefined}>
            {n.label} <span>{n.n}</span>
          </Link>
        ))}
      </nav>
      <div className="mt-8 grid gap-3">
        <Link href="/review" className="btn btn-or w-full" onClick={onClose}>
          Review a draft ↗
        </Link>
        <CaBox testid="menu-ca" />
      </div>
    </div>,
    document.body,
  );
}
