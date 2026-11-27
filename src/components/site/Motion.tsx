"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/*
 * Site-wide scroll motion (referensi/recon-ui/MOTION.txt). Loops (caret blink, status dots, marquee, the ASCII sphere) are CSS or
 * their own components; this adds what needs scroll position:
 *   [data-reveal]    fades up once in view (.in); --delay staggers siblings
 *   [data-kickline]  the hairline under a kicker draws from left to right
 *   .step            bracket progress bars fill when the process row comes in
 *   [data-pixword]   the footer wordmark's cells assemble in a diagonal wave
 *   [data-words]     the statement paragraph brightens word by word as it scrolls through the middle of the screen
 *   [data-count]     numbers count up from zero once (value in data-count)
 *   .hd-progress     header hairline = scroll progress
 * Everything is visible by default: start states apply only under html.motion, which MOTION_BOOT sets before paint (and removes
 * again if this never runs). With prefers-reduced-motion nothing moves; a hidden tab gets everything shown at once.
 */

const SEL = "[data-reveal],[data-kickline],.step,[data-pixword],[data-count]";

function countUp(el: HTMLElement) {
  const target = Number(el.dataset.count);
  if (!Number.isFinite(target)) return;
  const decimals = Number(el.dataset.decimals ?? 0);
  const prefix = el.dataset.prefix ?? "";
  const suffix = el.dataset.suffix ?? "";
  const start = performance.now();
  const dur = 1400;
  const fmt = (v: number) => `${prefix}${v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${suffix}`;
  const step = (now: number) => {
    const p = Math.min(1, (now - start) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(target * e);
    if (p < 1) requestAnimationFrame(step);
    else el.textContent = fmt(target);
  };
  requestAnimationFrame(step);
}

export function Motion() {
  const path = usePathname();

  useEffect(() => {
    (window as unknown as { __vrMotion?: boolean }).__vrMotion = true;
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bar = document.querySelector<HTMLElement>(".hd-progress");
    const words = [...document.querySelectorAll<HTMLElement>("[data-words]")];
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) bar.style.setProperty("--p", String(max > 0 ? Math.min(1, window.scrollY / max) : 0));
      if (reduced) return;
      for (const w of words) {
        const r = w.getBoundingClientRect();
        const vh = window.innerHeight;
        const p = Math.max(0, Math.min(1, (vh * 0.85 - r.top) / (r.height + vh * 0.4)));
        const spans = w.querySelectorAll<HTMLElement>(".w");
        const lit = Math.round(p * spans.length);
        spans.forEach((s, i) => s.classList.toggle("dim", i >= Math.max(lit, Number(w.dataset.words) || 0)));
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    if (reduced) {
      root.classList.remove("motion");
      return () => window.removeEventListener("scroll", onScroll);
    }
    root.classList.add("motion");

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          io.unobserve(el);
          el.classList.add("in");
          if (el.dataset.count !== undefined) countUp(el);
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    const watched = new WeakSet<Element>();
    const observe = (scope: ParentNode) => {
      scope.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (watched.has(el)) return;
        watched.add(el);
        io.observe(el);
      });
    };
    observe(document);
    const mo = new MutationObserver((list) => {
      for (const m of list)
        m.addedNodes.forEach((n) => {
          if (n instanceof HTMLElement) {
            if (n.matches(SEL) && !watched.has(n)) {
              watched.add(n);
              io.observe(n);
            }
            observe(n);
          }
        });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    const onHide = () => {
      if (document.visibilityState === "hidden") document.querySelectorAll<HTMLElement>(SEL).forEach((el) => el.classList.add("in"));
    };
    document.addEventListener("visibilitychange", onHide);
    onHide();
    return () => {
      io.disconnect();
      mo.disconnect();
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [path]);

  return null;
}
