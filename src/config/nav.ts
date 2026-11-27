import { BRAND } from "@/config/brand";

export const NAV = [
  { href: "/", label: "Home", n: "01" },
  { href: "/review", label: "Review", n: "02" },
  { href: "/queue", label: "Queue", n: "03" },
  { href: "/vault", label: "Vault", n: "04" },
  { href: "/method", label: "Method", n: "05" },
  { href: "/token", label: BRAND.symbol, n: "06" },
] as const;

/** Every public route, for the sitemap. */
export const ROUTES = ["/", "/review", "/queue", "/vault", "/method", "/token"] as const;
