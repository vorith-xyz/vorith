import { USDG, WETH } from "@/config/dex";

/*
 * Assets the parser knows by name. Each ERC-20 here was read on Robinhood Chain (code, name, symbol, decimals; see
 * src/config/dex.ts). Any other ERC-20 is accepted by address only, and its symbol/decimals are read live before review:
 * a symbol typed by a person or an AI is never enough to pick a contract (many tokens share a symbol).
 */

export type Asset =
  | { kind: "native"; symbol: "ETH"; decimals: 18; name: "Ether"; address: null }
  | { kind: "erc20"; symbol: string; decimals: number | null; name: string | null; address: `0x${string}`; known: boolean };

export const ETH: Asset = { kind: "native", symbol: "ETH", decimals: 18, name: "Ether", address: null };

export const KNOWN: Asset[] = [
  ETH,
  { kind: "erc20", symbol: USDG.symbol, decimals: USDG.decimals, name: "Global Dollar", address: USDG.address, known: true },
  { kind: "erc20", symbol: "WETH", decimals: 18, name: "Wrapped Ether", address: WETH as `0x${string}`, known: true },
];

export function bySymbol(symbol: string): Asset | null {
  const s = symbol.trim().toUpperCase();
  return KNOWN.find((a) => a.symbol === s) ?? null;
}

export function byAddress(address: string): Asset | null {
  const a = address.toLowerCase();
  return KNOWN.find((k) => k.address !== null && k.address.toLowerCase() === a) ?? null;
}

/** An ERC-20 named only by its address; symbol and decimals come from the chain later. */
export function unknownToken(address: string): Asset {
  return { kind: "erc20", symbol: "?", decimals: null, name: null, address: address.toLowerCase() as `0x${string}`, known: false };
}

export const assetKey = (a: Asset | null) => (a ? (a.kind === "native" ? "native" : a.address.toLowerCase()) : null);
export const assetLabel = (a: Asset | null) => (!a ? "—" : a.kind === "native" ? "ETH (native)" : a.known ? a.symbol : a.symbol === "?" ? `Token ${a.address.slice(0, 6)}…${a.address.slice(-4)}` : `${a.symbol} (${a.address.slice(0, 6)}…${a.address.slice(-4)})`);
