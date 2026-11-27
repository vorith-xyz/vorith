# Vorith

Vorith puts what you asked next to what a drafted transaction actually does, before you sign it on Robinhood Chain. Assistants can draft a transaction in a second, but a wallet shows hex: a wrong amount, a lookalike recipient or a spending approval you never asked for is easy to miss. Vorith reads the request in your own words, decodes the draft from its call data, dry-runs it from your address on the current block, and shows both sides field by field with every mismatch highlighted. You decide: sign in your own wallet, send it through a review vault you can cancel in, or reject it. Every decision lands in a review queue.

Your AI drafts. You make the call. Preview onchain actions before signing for Robinhood Chain.

## Read this before anything else

This repository is the working code behind https://vorith.xyz.

- **What runs today.** The review board: a request parser, a built-in drafter, a decoder for ETH sends, ERC-20 transfers, transferFrom, approvals and allowance increases or decreases, the two-column diff, 18 fixed warning rules, a dry run (`eth_call` and `eth_estimateGas` from the sender), review links, a draft endpoint for assistants (`/api/draft`), a review queue in your browser, and a practice vault that runs the contract's rules on play money.
- **No language model.** The parser and the drafter are plain, deterministic code. Missing or vague details ("all", "max", "1k", an unknown symbol) become questions, never guesses. Drafts from your own assistant are pasted in or opened through a review link.
- **Live data.** Block, gas, the Chainlink ETH/USD feed, USDG and every dry run are read from Robinhood Chain through the site's own rate-limited relay.
- **The contract.** `VorithReviewVault` is a two-step ERC-20 send with a cancellable review window. It is written and tested (unit, fuzz, invariant and fork tests) and live on Robinhood Chain at `0xabfa53410f1a6b03984428c91dd1b5c0535b69f7` (verified source on Blockscout). It holds tokens only while a draft waits, so it needs an independent security review before real volumes.
- **Planned, not built.** Swaps and multi-step drafts, an assistant plug-in endpoint, batch simulation, reports, and token features.
- **What nothing here claims.** A clean review means the draft matches what you asked and the dry run passed. It does not tell you who owns an address, whether a token's own code behaves, or what changes on chain after the review. No promised value for $VORITH.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages (`/`, `/review`, `/queue`, `/vault`, `/method`, `/token`) and API routes (`/api/draft`, `/api/vault`, `/api/vault/activity`, `/api/chain`, `/api/rpc`). |
| `src/lib/review/` | Parser, drafter, decoder, diff and warning rules, review links, the queue, the browser dry run, practice drafts. |
| `src/lib/vault/` | Reason bits and limits of the vault (checked against the Solidity source) and the practice vault. |
| `src/lib/server/` | Chain reads, vault reads and event scan, store, responses. |
| `src/lib/` | Relay rules, rate limits, log scanner, ASCII renderer. |
| `src/components/` | Home sections, the review board, the queue, the vault panels, the wallet dialog. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (vault address), `dex.ts` (chain addresses read). |
| `contracts/` | Solidity sources (`src/`) and Foundry tests (`test/`: unit, fuzz, invariant, fork). |
| `scripts/` | `verify-deployment` and the contract artifact builder. |
| `public/` | Brand images and wallet icons. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
```

The fork tests need a Robinhood Chain RPC: `forge test --match-contract Fork --fork-url <rpc> --evm-version cancun`.

### What was checked for this snapshot

2026-11-27 (UTC), Node.js 25.8.2, forge 1.5.1: `npm run typecheck` exit 0; `npm test` 59 pass / 0 fail (parser, decoder, diff rows and warning rules incl. allowance increases, practice drafts, review links, draft hash, review queue incl. Failed and timed-out sends, reason-bit and limit parity with the Solidity source, practice vault, relay, rate limits, verify-deployment); `npm run build` 20 routes; `forge test` 27 unit and fuzz tests + 4 invariant tests passed (1,024 fuzz runs, 64 x 48 invariant calls); 3 fork tests passed against Robinhood Chain with the real USDG. An end-to-end run on an anvil fork of Robinhood Chain (chain id 4663) passed 9 of 9: wallet dialog and network add, navbar widths, a practice draft rejected for its amount, a direct 5 USDG send with a clean diff and a passing dry run, an unlimited approval and a reverting send blocked, an allowance increase shown with its total, the review vault (queue, cancel, queue, wait 24 hours, execute), the practice vault, and the draft endpoint; `verify-deployment` MATCH on the fork deployment and MISMATCH for a wrong address. Deployment check 2026-11-27: `verify-deployment` MATCH against the mainnet vault (runtime and creation input byte for byte). Not run: drafts queued on mainnet.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:6900. Everything works with no configuration: practice drafts, the review board, dry runs against Robinhood Chain (paste any address as the sender, read only), the queue, the practice vault and live chain facts. Without `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (32 hex) the wallet dialog shows WalletConnect as "Not configured on this site yet".

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| VorithReviewVault (with the internal library VorithPolicyMath) | `0xabfa53410f1a6b03984428c91dd1b5c0535b69f7` | [Blockscout](https://robinhoodchain.blockscout.com/address/0xabfa53410f1a6b03984428c91dd1b5c0535b69f7) |

`queue(token, to, amount, draftHash)` moves exactly `amount` of one ERC-20 from the sender into the vault for that draft (the amount received is measured; fee-on-transfer tokens are refused). The review window is 24 hours for a recipient the wallet never paid through the vault and 15 minutes after that, or what the wallet sets (5 minutes to 14 days). The sender can `cancel` at any time while the draft is queued and gets the tokens back; after the window the sender can `execute`, which pays the recipient fixed at queue time, for up to 7 days. Each wallet can set its own windows and, per token, a maximum per draft and a cooldown; tightening applies at once, loosening waits out the wallet's current first-time window. No owner or admin, no fee, no upgrade, not payable. Every refusal has a view that returns reason bits before anyone signs (`checkQueue`, `checkExecute`, `checkCancel`).

## Verify a deployment

```
npm run verify-deployment -- --vault <address> --vault-tx <creation tx>
```

For the live vault:

```
npm run verify-deployment -- --vault 0xabfa53410f1a6b03984428c91dd1b5c0535b69f7 --vault-tx 0x00f4a82761f6e61e87a66895fd7a0f861351d8a25ba290f41a0cde51f5e5186e
```

The script compares the runtime bytecode on Robinhood Chain with the build in this repository, checks the creation transaction byte for byte, and prints MATCH or the first difference.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- Robinhood Chain RPC (official endpoint, a public fallback). The relay answers only plain reads and the decoded draft shapes, with a gas cap; any other call data is dry-run from the browser against the public RPC. Chain facts are cached for about 10 seconds; when the chain does not answer, numbers show "…" or "—".
- Chainlink ETH/USD on Robinhood Chain: fees shown in dollars.
- Known assets by name: ETH, USDG and WETH at fixed addresses. Any other ERC-20 is accepted by address only; its symbol and decimals are read from the contract and it is labelled as not in the list.
- Balance changes on the review are derived from the decoded call and shown only after the dry run passed. Tokens with transfer fees or hooks can move a different amount.
- The review queue lives in your browser's storage. It is not on chain and not shared.
- Review links carry the draft in the URL fragment, which browsers do not send to the server.

## Token

$VORITH is the community token of Vorith on Robinhood Chain. Contract address: announced on https://vorith.xyz/token at launch. It has no promised value. Token features (extra quota for the draft API, batch simulation, deeper reports) are Concept; every feature here works without the token.

## Deploy your own

1. Import the repository into a Next.js host (framework preset Next.js, root `./`).
2. Optional environment variables:

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL` | Private RPC for server reads and event scans | `https://…` |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | Public RPC override for the browser | `https://…` |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared store for rate limits | REST URL and token |
| `STORE_KEY_PREFIX` | Key prefix in a shared store | text, default `vorith:` |

3. Point the domain at the host and check `/` (200) and `/api/chain` (JSON with a block number).
4. Contract: deploy `VorithReviewVault` (no constructor arguments) from your own wallet (one creation transaction), put the address, block and transaction into `src/config/contracts.ts`, and run `npm run verify-deployment`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contract, the decoder and diff, the API routes and the relay are in scope; wallets, RPC providers, explorers and launchpads are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). The self-hosted font JetBrains Mono is under the SIL Open Font License (`src/fonts/OFL-jetbrains-mono.txt`). Wallet logos in `public/wallets/` belong to their projects and are used only to identify the wallet. The Vorith name, logo and artwork belong to the project and are not licensed for reuse as a brand. Not affiliated with Robinhood.
