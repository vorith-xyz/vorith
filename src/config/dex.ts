/*
 * Robinhood Chain (4663) contracts Vorith reads. Each address was read on chain through the official RPC (code present, and the
 * cross-checks noted on each line answered as shown; re-read 27 Nov 2026 by the fork tests and the E2E). None of them is a Vorith contract.
 */

/** Wrapped ether, 18 decimals (SwapRouter02 WETH9() returns it). Used only by the E2E to buy test USDG on a fork. */
export const WETH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73";

/** Global Dollar (USDG): name() "Global Dollar", symbol() "USDG", decimals() 6, ERC-1967 proxy. The payment token of every
 *  listing the site offers. Many lookalikes use the same symbol; only this address is used. */
export const USDG = { address: "0x5fc5360d0400a0fd4f2af552add042d716f1d168", symbol: "USDG", decimals: 6 } as const;

/** Uniswap v3 SwapRouter02 on Robinhood Chain (factory() 0x1f7d…2efa, WETH9() above). Used only by the E2E and fork tests. */
export const SWAP_ROUTER_02 = "0xcaf681a66d020601342297493863e78c959e5cb2";

/** Chainlink ETH / USD standard proxy on Robinhood Chain, 8 decimals (description() "ETH / USD"). Gas costs in dollars. */
export const ETH_USD_FEED = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9";

/** Multicall3 at its usual address (code confirmed on Robinhood Chain). */
export const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
