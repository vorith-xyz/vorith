"use client";

import { useEffect, useRef } from "react";
import { frameHtml, sphereFrame } from "@/lib/ascii";

/*
 * The hero figure: the ASCII sphere and ring, frame 0 rendered on the server (visible without JS), then animated at about
 * 20 frames a second while it is on screen and the tab is visible. Reduced motion keeps frame 0.
 */
export function AsciiSphere({ initial }: { initial: string }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let last = 0;
    let visible = true;
    const t0 = performance.now();
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(el);
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!visible || document.visibilityState === "hidden" || now - last < 50) return;
      last = now;
      el.innerHTML = frameHtml(sphereFrame((now - t0) / 1000));
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);
  return <pre ref={ref} className="ascii" aria-hidden="true" dangerouslySetInnerHTML={{ __html: initial }} />;
}
