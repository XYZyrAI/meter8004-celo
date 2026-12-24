# Meter8004 — KarmaGAP Project Profile & Milestone Plan

- **Platform:** `https://karmahq.org` *(exact Celo Prezenti Season 3 Frontier pool slug: verify inside KarmaGAP UI when linking project)*
- **Required By:** Prezenti Frontier Pool **Q5 (`KarmaGAP profile`, REQUIRED)**
- **Grant Scope:** **`$15,000 USDm` core grant** (aligned with Season 3 Frontier cap in `forum.celo.org/t/13598`)

> **Before publishing on KarmaGAP:** Replace all `[...]` placeholders with your live GitHub URL, deployed Celo Mainnet contract address, live HTTPS app URL, ERC-8004 `agentId`, and Self Agent ID. Never publish private phone numbers, keys, or unverified claims.

---

## 1. Profile Fields (Copy-Paste Ready)

| Field | Value |
| :--- | :--- |
| **Project Title** | `Meter8004` |
| **Tagline (1-liner)** | `Dual-rail USDm (EIP-2612 voucher + receipt escrow) & USDC (x402 v2) settlement router keyed to ERC-8004 and Self Agent ID on Celo.` |
| **Team / Org** | `XYZyrAI` |
| **Category / Tags** | `AI`, `AI Agents`, `x402`, `ERC-8004`, `Payments`, `Stablecoins`, `USDm`, `MCP`, `Self Protocol`, `Infrastructure` |
| **GitHub Repo** | `https://github.com/XYZyrAI/meter8004-celo` *(live public MIT repo)* |
| **Website / Live Demo** | `https://meter8004-celo.vercel.app` *(live `LIVE_ONCHAIN` gateway on Celo Mainnet `42220`)* |
| **X (Twitter)** | `https://x.com/XYZyrA0` |
| **Contact Email** | `zyrathegreat@proton.me` |
| **License** | `MIT` |
| **Primary Network** | `Celo Mainnet (Chain ID 42220)` · Testnet: `Celo Sepolia (Chain ID 11142220)` |
| **Payout / Team Wallet** | `0x7dA66ca0D44B08f11C03dA324915A3a4316c949b` |

### Short Summary (2–3 sentences)
> Meter8004 is open-source agent-to-agent (A2A) settlement, receipt-verified escrow, and trust infrastructure on Celo. Because Mento USDm (`StableTokenV3`) supports EIP-2612 `permit` only (no EIP-3009) and is absent from `api.x402.celo.org/supported`, Meter8004 pairs single-transaction USDm EIP-712 vouchers and async escrow with canonical USDC x402 v2, `vet402`-ready `outputSchema`, ERC-8004 v2.0.0 identity/reputation attestation, Self Agent ID freshness checks, and a built-in stdio MCP server.

### Problem Statement
Autonomous AI agents on Celo need HTTP-native stablecoin micropayments, verifiable async task escrow, and sybil-resistant identity. However, live probes on `2026-12-19` show that **Mento USDm** (`0x765DE816845861e75A25fCA122bb6898B8B1282a`, 18 decimals) does not implement EIP-3009 `transferWithAuthorization` and is not supported by Celo's native x402 facilitator (`api.x402.celo.org`). Furthermore, instant HTTP payments do not cover multi-minute agent jobs needing receipts, disputes, or portable on-chain reputation, and checking Self Protocol Agent ID without proof-freshness or namespace isolation introduces spoofing risks.

### Solution
1. **`Meter8004Settlement.sol` (Immutable, Non-Custodial, `0 bps` Default Fee):**
   - Rail A: `settleVoucher` & single-tx `settleVoucherWithPermit` (EIP-2612) for Mento USDm + allowlisted Circle USDC, fork-safe EIP-712 (`EOA` + `ERC-1271`), payer-scoped replay protection.
   - Rail B: `openEscrow` / `openEscrowWithPermit` → `submitReceipt` → `releaseEscrow` (or permissionless post-challenge auto-release) / `refundExpired` (`0` fee) / `disputeEscrow` / `resolveDispute` (pro-rata fee on provider share only).
   - Reputation Bridge: `attestEscrowFeedback` writes `tag1="meter8004"`, `tag2="escrow-settled"` to canonical ERC-8004 `ReputationRegistry`.
   - Self Agent ID Hook: Enforces `isVerifiedAgent(key) && hasHumanProof(id) && isProofFresh(id)` keyed by wallet address.
2. **x402 v2 Gateway, Console UI & Stdio MCP Server (`app/`):**
   - Strict x402 v2 headers (`PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE`, `PAYMENT-RESPONSE`), rejecting legacy `X-PAYMENT`.
   - Dual-rail `accepts[]` (`meter8004-eip712-voucher` USDm + canonical `exact`/`eip3009` USDC) and explicit `outputSchema` in every `402` response.
   - 4-tool stdio MCP server (`meter8004_get_config`, `meter8004_quote_endpoint`, `meter8004_verify_receipt`, `meter8004_build_agent_card`).

### Pre-Grant Baseline Already Shipped (Verifiable Before Funding)
- **Foundry (`1.10.1`, Solc `0.8.28`, OZ `v5.1.0`):** `23/23` tests passing (incl. `512` fuzz executions), `16,058 B` runtime size (`8,518 B` under EIP-170 cap).
- **TypeScript Gateway & MCP (`Node v26.15.0`, `viem`-only):** `tsc` `0` errors, `11/11` Node tests passing, bit-for-bit EIP-712 & `PaymentSettled` parity, real stdio MCP smoke test.
- **Primary Research (`docs/CELO_SPECS.md`):** Live RPC & facilitator verification across Celo Mainnet (`42220`), Celo Sepolia (`11142220`), ERC-8004 v2.0.0, Self Agent ID, Permit2, and `api.x402.celo.org`.

### Public Contract Registry Section (Live on Celo Mainnet `42220`)
- **`Meter8004Settlement` (Celo Mainnet `42220`):** `0x6f43f842263637e8d7bc4d84fbe42f975b3d7a24` · Sourcify `exact_match` (`matchId: 63597793`) · Blockscout: `https://celo.blockscout.com/address/0x6f43f842263637e8d7bc4d84fbe42f975b3d7a24`
- **Deploy TX (`block 86234571`):** `0xd38be7dfdfbbc0514c094f26a0dc052c0d743f92df5a2a92c38924a98f856d6c`
- **Allowlist USDC TX (`setAllowedToken`, `block 86234571`):** `0xe52655c0e062c75283d2c027aee5819c9be7b03afa66f9e86e548d4357fdf84c`
- **`0.01 USDm` Smoke Test (`block 86234665`):** `approve` `0xe50898ab18491767092647a8a5afba8cbf7a0306710edf55e56a5f856f418679` · `openEscrow` `0x6208dad641205cc52fc614c1773c721f910dd2879e93377609c9ab8555e2dcdf` · `submitReceipt` `0x027c95059c835a4f729d1737fef72d10a24cb647a9b603c856a6770fe6e46666` · `releaseEscrow` `0x2a9ef0031c8ad7fc2ba7f8f15936395dfe1c0be404c14b4a7984077f77f62dfd`
- **Mento USDm (Mainnet):** `0x765DE816845861e75A25fCA122bb6898B8B1282a`
- **Circle USDC (Mainnet):** `0xcebA9300f2b948710d2653dD7B07f33A8B32118C`
- **ERC-8004 `IdentityRegistry` (Mainnet):** `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` *(Agent ID: **`#10369`** · Mint TX: `0xfb74b070c7066a9e68f9bf57e8f9a086e04fdae8087eabdaba9d75a16f0462ba`)*
- **ERC-8004 `ReputationRegistry` (Mainnet):** `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63`
- **Self `SelfAgentRegistry` (Mainnet):** `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944` *(Self ID: `#[SELF_AGENT_ID]` — optional NFC scan)*
- **Self `SelfValidationRegistry` (Mainnet):** `0x71a025e0e338EAbcB45154F8b8CA50b41e7A0577`

---

## 2. Milestone Plan (`$15,000 USDm` Core Grant)

| Milestone | Timeline | Payout (`USDm`) | Deliverables | Measurable KPIs & Verification Evidence |
| :--- | :---: | :---: | :--- | :--- |
| **M1 — Hardened Mainnet v1 & Developer SDK** | Weeks 1–4 | **`$5,000`** | Public static-analysis report (Slither/Aderyn) + remediation PRs; verified Celo Mainnet `v1.0` contract deployment; Permit2 USDm facilitator adapter evaluation; published npm middleware (`@meter8004/x402-middleware`) + `meter8004-mcp` package; 3 runnable starter templates (seller API, buyer agent, escrow worker). | `100%` high/medium static-analysis items resolved; `>= 1` verified Blockscout contract; `2` published npm packages; `3` CI-tested starter repos/examples; `>= 5` Celo Sepolia + Mainnet rehearsal tx hashes linked on KarmaGAP. |
| **M2 — Live Multi-Agent Beta & Validation Anchoring** | Weeks 5–8 | **`$5,000`** | Public read-only settlement & reputation explorer view; `SelfValidationRegistry` (`0x71a025e0...0577`) receipt-proof attestation adapter; Self Agent ID freshness enforcement live on hosted demo; direct onboarding of external Celo x402 sellers & buyers. | **`>= 10` distinct buyer/seller wallets** transacting on Celo Mainnet; **`>= 250` settled mainnet vouchers/escrows** (USDm + USDC); **`>= 25` ERC-8004 `NewFeedback` attestations** tagged `meter8004`; `0` critical incidents; KarmaGAP update with reproducible Blockscout queries. |
| **M3 — Ecosystem Scale & Reference Standard** | Weeks 9–12 | **`$5,000`** | Production hardening of MCP discovery + `8004scan.io` indexing docs; published **Celo USDm EIP-2612 x402 Integration Guide / RFC** (open-source for any Celo team); live case study with `>= 2` external Celo builders; transparent Frontier completion report on Celo Forum (`forum.celo.org`). | **`>= 50` distinct agent wallets** OR **`>= 1,000` settled mainnet transactions**; **`>= 2` external third-party repos/deployments** integrating Meter8004 middleware or settlement router; public Celo Forum completion post with auditable SQL/RPC verification scripts. |
| **Total Core Ask** | **12 Weeks** | **`$15,000 USDm`** | Full open-source stack (MIT) | Aligned with Season 3 Frontier cap (`forum.celo.org/t/13598`) |

> **Optional Reserve Expansion (`+$5,000–$10,000 USDm`, only if awarded from Season 3 reserve):** Independent third-party smart contract audit of `Meter8004Settlement.sol` + production gas-sponsored Permit2 USDm relayer service (`eip2612GasSponsoring` compatible with `api.x402.celo.org` conventions).

---

## 3. Team Member Entry
- **Name / Handle:** `XYZyrAI` (`[YOUR_FULL_LEGAL_NAME]` if required privately)
- **Role:** Solo Founder, Smart Contract & Agent Tooling Engineer
- **Location:** Thailand
- **Links:** GitHub `https://github.com/XYZyrAI` · X `https://x.com/XYZyrA0` · Telegram `@Super18User`
