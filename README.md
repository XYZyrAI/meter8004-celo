# Meter8004 — Dual-Rail x402 v2 & Escrow Settlement Router on Celo

[![License: MIT](https://img.shields.io/badge/License-MIT-14F195.svg)](./LICENSE)
[![Solidity](https://img.shields.io/badge/Solidity-0.8.28-363636.svg)](./contracts/src/Meter8004Settlement.sol)
[![Foundry Tests](https://img.shields.io/badge/Foundry%20Tests-23%2F23%20passing-35D07F.svg)](./contracts/README.md)
[![App Tests](https://img.shields.io/badge/Node%20%2F%20TS%20Tests-11%2F11%20passing-35D07F.svg)](./app/README.md)
[![Network](https://img.shields.io/badge/Celo-Mainnet%2042220%20%7C%20Sepolia%2011142220-FCFF52.svg)](./docs/CELO_SPECS.md)

**Meter8004** is open-source agent-to-agent (A2A) payment, escrow, and identity verification infrastructure for **Celo**. It pairs **HTTP 402 (`x402 v2`)** metered API monetization, **single-transaction EIP-2612 USDm vouchers & receipt-verified escrow**, **canonical ERC-8004 identity & reputation registries**, **Self Protocol Agent ID proof-of-human freshness checks**, and a built-in **stdio MCP server**.

> **Live on Celo Mainnet (`42220`) — Verified `2026-12-25` (`v1.0.0`):**
> - **Live HTTPS Gateway & Console (`LIVE_ONCHAIN`):** [`https://meter8004-celo.vercel.app`](https://meter8004-celo.vercel.app) — serves UI (`/`), health (`/api/health`), live ERC-8004 discovery (`/.well-known/agent-registration.json`, `/api/agents/10369`), and HTTP `402` (`PAYMENT-REQUIRED` + dual `USDm`/`USDC` + `outputSchema`) on `/api/x402/agent-quote`.
> - **`Meter8004Settlement` Contract (Celo Mainnet `42220`):** [`0x6f43f842263637e8d7bc4d84fbe42f975b3d7a24`](https://celo.blockscout.com/address/0x6f43f842263637e8d7bc4d84fbe42f975b3d7a24) · **Sourcify `exact_match`** (`matchId: 63597793`, [repo](https://repo.sourcify.dev/contracts/full_match/42220/0x6f43f842263637e8d7bc4d84fbe42f975b3d7a24/)) · [Celoscan](https://celoscan.io/address/0x6f43f842263637E8D7bC4D84Fbe42F975B3d7a24)
> - **Canonical ERC-8004 Agent ID:** **`#10369`** on [`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`](https://celo.blockscout.com/address/0x8004A169FB4a3325136EB29fA0ceB6D2e539a432) · Mint TX [`0xfb74b070...0462ba`](https://celo.blockscout.com/tx/0xfb74b070c7066a9e68f9bf57e8f9a086e04fdae8087eabdaba9d75a16f0462ba)
> - **Verified Mainnet Transactions (`7/7` confirmed `status: 0x1`):**
>   - Deploy `Meter8004Settlement` (`block 86234571`): [`0xd38be7df...56d6c`](https://celo.blockscout.com/tx/0xd38be7dfdfbbc0514c094f26a0dc052c0d743f92df5a2a92c38924a98f856d6c)
>   - Allowlist Circle USDC (`setAllowedToken`, `block 86234571`): [`0xe52655c0...df84c`](https://celo.blockscout.com/tx/0xe52655c0e062c75283d2c027aee5819c9be7b03afa66f9e86e548d4357fdf84c)
>   - `0.01 USDm` smoke test (`block 86234665`): [`approve`](https://celo.blockscout.com/tx/0xe50898ab18491767092647a8a5afba8cbf7a0306710edf55e56a5f856f418679) · [`openEscrow`](https://celo.blockscout.com/tx/0x6208dad641205cc52fc614c1773c721f910dd2879e93377609c9ab8555e2dcdf) · [`submitReceipt`](https://celo.blockscout.com/tx/0x027c95059c835a4f729d1737fef72d10a24cb647a9b603c856a6770fe6e46666) · [`releaseEscrow`](https://celo.blockscout.com/tx/0x2a9ef0031c8ad7fc2ba7f8f15936395dfe1c0be404c14b4a7984077f77f62dfd)
>   - ERC-8004 `register(string)` (`block 86234704`, Agent `#10369`): [`0xfb74b070...0462ba`](https://celo.blockscout.com/tx/0xfb74b070c7066a9e68f9bf57e8f9a086e04fdae8087eabdaba9d75a16f0462ba)
> - **Local Tests:** `23/23` Foundry tests (incl. `512` fuzz executions) + `11/11` Node/TS tests (`0` TS errors).

---

## Why Celo Needs Meter8004

Live RPC and facilitator probes on `2026-12-19` (documented in [`docs/CELO_SPECS.md`](./docs/CELO_SPECS.md)) surfaced a concrete protocol gap in Celo's agent economy:

- **Mento USDm** (`StableTokenV3`, `0x765DE816845861e75A25fCA122bb6898B8B1282a`, 18 decimals) — the stablecoin used to fund Celo ecosystem grants — implements **EIP-2612 `permit` only** and does **not** implement EIP-3009 `transferWithAuthorization`.
- **Celo's native x402 facilitator (`https://api.x402.celo.org/supported`)** supports EIP-3009 **USDC**, **USDT**, and **USAT** (and selected Permit2 regional tokens) — **USDm is absent** on both Mainnet and Celo Sepolia.

**Meter8004 bridges that exact gap** in one clean, non-custodial stack:
1. **USDm native rail (`meter8004-eip712-voucher`):** EIP-712 signed vouchers settled via `settleVoucher` or single-tx `settleVoucherWithPermit` (EIP-2612), plus async **receipt-verified escrow** (`openEscrow`, `submitReceipt`, `releaseEscrow`, `refundExpired`, `disputeEscrow`, `resolveDispute`).
2. **USDC native x402 v2 rail (`exact` / `eip3009`):** Advertised alongside USDm in every HTTP `402` challenge for drop-in compatibility with `https://api.x402.celo.org`.
3. **`vet402`-ready `outputSchema`:** Every `402` response declares an explicit output schema alongside strict x402 v2 headers (`PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE`, `PAYMENT-RESPONSE`).
4. **Trust & Sybil resistance:** Keys payouts and escrow feedback directly to canonical **ERC-8004 v2.0.0** `IdentityRegistry` / `ReputationRegistry`, with optional **Self Protocol Agent ID** freshness gating (`isVerifiedAgent && hasHumanProof && isProofFresh`).

---

## Architecture

```mermaid
flowchart LR
    Agent["Buyer Agent or Client (MCP / HTTP)"] -->|"1. GET /api/x402/*"| GW["Meter8004 Gateway (x402 v2 + outputSchema)"]
    GW -->|"2. 402 PAYMENT-REQUIRED (USDm + USDC)"| Agent
    Agent -->|"3. Sign EIP-712 Voucher (or USDC EIP-3009)"| GW
    GW -->|"4a. LOCAL_SANDBOX verify"| Ledger["In-Memory Replay Guard"]
    GW -->|"4b. LIVE_ONCHAIN verify logs"| Router["Meter8004Settlement.sol (Celo 42220)"]
    Router -->|"settleVoucherWithPermit / Escrow"| Tokens["Mento USDm (EIP-2612) & Circle USDC"]
    Router -->|"getAgentWallet / attestEscrowFeedback"| ERC8004["ERC-8004 Identity & Reputation v2.0.0"]
    Router -->|"isVerifiedAgent + isProofFresh"| SelfID["SelfAgentRegistry (Proof-of-Human)"]
    GW -->|"5. 200 OK + PAYMENT-RESPONSE"| Agent
```

---

## Repository Structure

| Path | Description |
| :--- | :--- |
| [`contracts/`](./contracts/) | Foundry (`1.10.1`, Solc `0.8.28`) smart contracts, OZ `v5.1.0` primitives, unit/fuzz tests, `DeployMeter8004.s.sol`, and `SmokeTestMeter8004.s.sol`. |
| [`app/`](./app/) | Minimal-dependency TypeScript (`viem` + `node:http`) x402 v2 gateway, ERC-8004 discovery API, stdio MCP server (4 tools), and dark developer console UI. |
| [`docs/CELO_SPECS.md`](./docs/CELO_SPECS.md) | Live-verified Celo network, token, EIP-2612/EIP-3009, ERC-8004 v2.0.0, Self Agent ID, x402 v2, and Prezenti S3 benchmark specification. |
| [`docs/FRONTIER_GUIDELINES_LIVE.md`](./docs/FRONTIER_GUIDELINES_LIVE.md) | Verbatim Tally form questions (`Q1–Q27`) and eligibility gates extracted from `https://frontier.prezenti.xyz/`. |
| [`docs/PREZENTI_APPLICATION.md`](./docs/PREZENTI_APPLICATION.md) | Copy-paste-ready application answers mapped 1-to-1 to `Q1–Q27` and Frontier scoring criteria. |
| [`docs/KARMAGAP_PROFILE.md`](./docs/KARMAGAP_PROFILE.md) | KarmaGAP profile copy and milestone plan (`M1–M3`, `$15,000 USDm` core ask). |
| [`docs/ERC8004_SELF_REGISTRATION.md`](./docs/ERC8004_SELF_REGISTRATION.md) | Step-by-step registration guide for canonical ERC-8004 + Self Protocol Agent ID. |
| [`docs/agent-registration.json`](./docs/agent-registration.json) | Ready-to-host ERC-8004 `registration-v1` JSON payload for `/.well-known/agent-registration.json`. |
| [`docs/FOUNDER_YOU_CHECKLIST.md`](./docs/FOUNDER_YOU_CHECKLIST.md) | Founder-only (`[YOU]`) launch, deployment, verification, GitHub completeness, and submission checklist. |

---

## Canonical Celo Addresses (Verified `2026-12-19`)

| Contract / Standard | Celo Mainnet (`42220`) | Celo Sepolia (`11142220`) |
| :--- | :--- | :--- |
| **Mento USDm** (18 dec, EIP-2612 only) | `0x765DE816845861e75A25fCA122bb6898B8B1282a` | `0xdE9e4C3ce781b4bA68120d6261cbad65ce0aB00b` |
| **Circle USDC** (6 dec, EIP-3009 v2) | `0xcebA9300f2b948710d2653dD7B07f33A8B32118C` | `0x01C5C0122039549AD1493B8220cABEdD739BC44E` |
| **Uniswap Permit2** | `0x000000000022D473030F116dDEE9F6B43aC78BA3` | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| **`x402ExactPermit2Proxy`** | `0x402085c248EeA27D92E8b30b2C58ed07f9E20001` | `0x402085c248EeA27D92E8b30b2C58ed07f9E20001` |
| **ERC-8004 `IdentityRegistry`** (v2.0.0) | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` | `0x8004A818BFB912233c491871b3d84c89A494BD9e` |
| **ERC-8004 `ReputationRegistry`** (v2.0.0) | `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63` | `0x8004B663056A597Dffe9eCcC1965A193B7388713` |
| **Self `SelfAgentRegistry`** | `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944` | `0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379` |
| **Self `SelfValidationRegistry`** | `0x71a025e0e338EAbcB45154F8b8CA50b41e7A0577` | `0x84cA20B8A1559F136dA03913dbe6A7F68B6B240B` |
| **Celo x402 Facilitator** | `https://api.x402.celo.org` | `https://api.x402.sepolia.celo.org` |
| **`Meter8004Settlement`** | `[PENDING_MAINNET_DEPLOY]` | `[PENDING_SEPOLIA_DEPLOY]` |

> **Retired Testnet:** Alfajores (`44787`) is retired and explicitly rejected by both `DeployMeter8004.s.sol` and `app/src/config.ts`. Use **Celo Sepolia (`11142220`)** for testnets.

---

## Quick Start

### 1. Smart Contracts (`contracts/`)

```bash
cd contracts
forge build --sizes
forge test -vv --gas-report
```

See [`contracts/README.md`](./contracts/README.md) for encrypted keystore setup, Celo Sepolia rehearsal, Celo Mainnet deployment, Blockscout/Celoscan verification, and the `0.01 USDm` `SmokeTestMeter8004.s.sol` script.

### 2. Gateway, Developer Console & MCP Server (`app/`)

```bash
cd app
cp .env.example .env
npm install
npm run build
npm test
npm start
```

- **Developer Console UI:** `http://127.0.0.1:8787` (interactive `402` → Demo Burner / Browser Wallet sign → `200` → Replay `409` → Tamper `402` flow, ERC-8004 & Self inspector, `agent-registration.json` viewer, copyable MCP/curl/viem snippets).
- **Stdio MCP Server:** `npm run mcp` — exposes `meter8004_get_config`, `meter8004_quote_endpoint`, `meter8004_verify_receipt`, and `meter8004_build_agent_card`.
- **Metered x402 Routes:** `GET /api/x402/agent-quote` (`0.005`), `POST /api/x402/risk-score` (`0.02`), `GET /api/x402/trust-bundle/:agentId` (`0.01`).

---

## Verified Test & Gas Results

All results below were run locally after final code edits (`2026-12-19`):

### Foundry Smart Contract Suite (`forge 1.10.1`, Solc `0.8.28`, `evm_version = "shanghai"`, optimizer `200` runs)
- **Tests:** **`23 / 23` passed**, `0` failed, `0` skipped (`31.80 ms`, including 2 fuzz suites × 256 runs = `512` fuzz executions).
- **Contract Size:** Runtime **`16,058` bytes** (initcode `17,853` bytes) — **`8,518` bytes margin** under the EIP-170 `24,576`-byte limit.
- **Local Deploy Dry-Run:** `DeployMeter8004.s.sol` succeeded on local chainId `31337` (`3,866,855` gas, printing the live EIP-712 `domainSeparator`).

| Function | Verified Gas (`--gas-report`) |
| :--- | :---: |
| Deployment (`Meter8004Settlement`) | `3,720,770` |
| `settleVoucher` | `130,939` avg / `139,219` median |
| `settleVoucherWithPermit` (USDm EIP-2612) | `145,124` avg |
| `openEscrow` | `311,187` avg / `312,205` median |
| `openEscrowWithPermit` | `364,652` |
| `submitReceipt` | `59,660` median |
| `releaseEscrow` | `74,598` avg / `85,000` median |
| `refundExpired` | `45,871` avg |
| `disputeEscrow` | `39,466` median |
| `resolveDispute` | `121,983` median |
| `attestEscrowFeedback` (ERC-8004 write) | `295,680` max |

### TypeScript Gateway, EIP-712 Parity & MCP Suite (`Node v26.15.0`, `TS 5.7.2`, `viem`-only — 17 packages)
- **Build:** `tsc -p tsconfig.json` → **`0` errors**.
- **Tests:** `node --test dist/test/*.test.js` → **`11 / 11` passed**, `0` failed (`960.96 ms`).
- **Bit-for-bit EIP-712 Parity:** Verified `keccak256` typehash matching `PaymentVoucher(address payer,address payTo,address token,uint256 clientAgentId,uint256 providerAgentId,bytes32 resourceHash,bytes32 requestId,uint256 amount,uint256 deadline)` with domain `{ name: "Meter8004Settlement", version: "1", chainId, verifyingContract }` and exact 11-field `PaymentSettled` event signature.
- **MCP Smoke Test:** Verified stdio JSON-RPC 2.0 `tools/list` & `tools/call` across a real child process.

---

## Security & Privacy Model

- **Immutable & non-custodial:** No upgrade proxy, no admin token-sweep or escrow-seizure functions; immutable default `usdm`.
- **Safe inflows-only pause:** `pause()` stops new `settleVoucher*` / `openEscrow*` inflows while keeping `submitReceipt`, `releaseEscrow`, `refundExpired`, `disputeEscrow`, and `resolveDispute` open so funds are never trapped.
- **Hard fee cap:** `MAX_FEE_BPS = 500` (`5.00%` ceiling, default **`0 bps`**); fees are snapshotted per escrow at open and never charged on refunds.
- **Replay & signature safety:** Dynamic fork-safe EIP-712 domain, EOA + ERC-1271 via `SignatureChecker`, payer-scoped replay map `usedRequestIds[payer][requestId]`, front-run-resilient `try/catch` EIP-2612 `permit`.
- **Separate-namespace Self ID verification:** Queries `isVerifiedAgent(key) && hasHumanProof(id) && isProofFresh(id)` keyed by wallet address (`bytes32(uint256(uint160(wallet)))`) to prevent cross-registry ID spoofing.
- **Strict x402 v2 enforcement:** Rejects legacy `X-PAYMENT` header with `402`; enforces `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE`, and `PAYMENT-RESPONSE`.
- **Zero secrets in repo:** `.env.example` contains placeholders only; ephemeral sandbox demo keys are generated purely in memory via CSPRNG only when `MODE=LOCAL_SANDBOX` and never touch live funds.

---

## Builder & License

- **Builder / Org:** **XYZyrAI** · Thailand
- **GitHub:** [https://github.com/XYZyrAI](https://github.com/XYZyrAI) *(target repo: `XYZyrAI/meter8004-celo`)*
- **X (Twitter):** [@XYZyrA0](https://x.com/XYZyrA0)
- **Telegram:** `@Super18User`
- **License:** [MIT](./LICENSE) — Copyright (c) 2026 XYZyrAI
