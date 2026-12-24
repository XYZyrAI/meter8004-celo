# Celo Prezenti Season 3: Frontier Pool — Copy-Paste Application (`Meter8004`)

- **Live Portal:** `https://frontier.prezenti.xyz/` (Tally form `https://tally.so/r/yPA6O8`)
- **Deadline:** **December 29, 2026** *(round window: `12th Aug - 29th Dec 2026`)*
- **Grant Ask:** **`$15,000 USDm` core grant** (matches Season 3 Frontier cap in `forum.celo.org/t/13598`; `M1 $5,000` / `M2 $5,000` / `M3 $5,000` — optional `$5,000–$10,000 USDm` reserve expansion noted only if Prezenti elects to award from reserve)
- **Source of Questions:** Verbatim extraction from `docs/FRONTIER_GUIDELINES_LIVE.md` (`2026-12-19`)

> [!CAUTION]
> **DO NOT SUBMIT BEFORE REPLACING `[...]` PLACEHOLDERS & DEPLOYING TO CELO MAINNET (`42220`).**  
> Prezenti reviewers explicitly verify **Q9 (`On Celo mainnet`)**, **Q12 (`verifiable onchain transactions on Celo mainnet`)**, **Q5 (live KarmaGAP URL)**, **Q6 (public GitHub repo)**, **Q7 (ERC-8004 registration)**, **Q10 (Self Agent ID)**, and **Q26 (logo upload)**. Complete [`docs/FOUNDER_YOU_CHECKLIST.md`](./FOUNDER_YOU_CHECKLIST.md) first so every link, tx hash, and status is 100% live and independently auditable!

---

## Pre-Submission Alignment Matrix (5 Cross-Pool Dimensions)

| Prezenti Assessment Dimension | How Meter8004 Addresses It |
| :--- | :--- |
| **Verifiability** | MIT open-source repo, verified `Meter8004Settlement` source on Blockscout/Celoscan, deterministic `SmokeTestMeter8004.s.sol` mainnet tx receipts (`[PENDING_DEPLOY]`), reproducible `23/23` Foundry + `11/11` Node tests. |
| **Contribution to Celo** | Directly closes the verified **Mento USDm EIP-3009 gap** (`USDm` supports EIP-2612 only and is absent from `api.x402.celo.org/supported`), uniting **USDm** settlement, **USDC x402 v2**, **ERC-8004 v2.0.0**, and **Self Agent ID** freshness checks. |
| **Technical credibility** | `16,058 B` immutable non-custodial router (no upgrade proxy, no sweep backdoor, inflows-only pause, `MAX_FEE_BPS = 500`, `0 bps` default), `512` fuzz executions, bit-for-bit EIP-712 parity with TypeScript/`viem` gateway & stdio MCP server. |
| **Distribution & adoption** | Zero-lock-in HTTP `402` + stdio MCP + dual-rail `USDm`/`USDC` `outputSchema` (`vet402`-compatible) targeting existing Celo agent frameworks, `8004scan.io` discovery, and open-source starter templates. |
| **Measurable outcomes** | Hard M1–M3 milestones tied to live contract verifications, npm/CLI tooling, external builder integrations, settled Celo mainnet transactions, and ERC-8004 reputation attestations. |

---

## Verbatim Form Answers (`Q1–Q27`)

### Q1. Product name *(INPUT_TEXT · REQUIRED)*
```text
Meter8004
```

### Q2. Team name *(INPUT_TEXT · REQUIRED)*
```text
XYZyrAI
```

### Q3. Website *(INPUT_LINK · REQUIRED)*
```text
https://meter8004-celo.vercel.app
```
*(Live HTTPS gateway in `LIVE_ONCHAIN` mode on Celo Mainnet `42220`, serving developer console UI, `/api/health`, `/api/agents/10369`, `/api/x402/*`, and `/.well-known/agent-registration.json`.)*

### Q4. X Handle *(INPUT_LINK · REQUIRED)*
```text
https://x.com/XYZyrA0
```

### Q5. KarmaGAP profile *(INPUT_LINK · REQUIRED)*
```text
[REPLACE_WITH_PUBLIC_KARMAGAP_PROJECT_URL_AFTER_CREATING_FROM_docs/KARMAGAP_PROFILE.md]
```

### Q6. Github *(INPUT_TEXT · REQUIRED)*
```text
https://github.com/XYZyrAI/meter8004-celo
```
*(Public original MIT repo pushed; remember to tag `v1.0.0` release after updating `README.md` with Celo Mainnet contract addresses.)*

### Q7. ERC-8004 registration. *(INPUT_TEXT · REQUIRED)*
> *"Teams must register their agent/project under the ERC-8004 identity standard so it's discoverable and verifiable across the agent ecosystem. \*AI Infrastructure projects are not included in this"*
```text
eip155:42220:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432 — Agent ID #10369 | Registration JSON: https://meter8004-celo.vercel.app/.well-known/agent-registration.json | Mint TX: 0xfb74b070c7066a9e68f9bf57e8f9a086e04fdae8087eabdaba9d75a16f0462ba
```

### Q8. Is your project fully open source *(REQUIRED)*
**Select:** `Yes` *(MIT License, `Copyright (c) 2026 XYZyrAI`.)*

### Q9. Deployed on Celo mainnet. *(REQUIRED)*
> *"Your project must have a working deployment on Celo. We will verify this."*
**Select:** `On Celo mainnet` *(deployed at `0x6f43f842263637e8d7bc4d84fbe42f975b3d7a24`, Sourcify `exact_match`)*

### Q10. Self Agent ID. *(REQUIRED)*
> *"Teams must use Self Protocol's Agent ID for identity, ensuring sybil-resistant, verifiable agent identity on Celo."*
**Select:**
- `Already using Self ID` *(PREFERRED — once `[YOU]` completes the NFC passport/ID scan on Celo Mainnet `42220` via `docs/ERC8004_SELF_REGISTRATION.md`)*
- Otherwise `Planning on using Self ID` *(our contract `Meter8004Settlement.sol` and TypeScript API `app/src/celo.ts` already enforce `isVerifiedAgent(key) && hasHumanProof(id) && isProofFresh(id)` against `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944`!)*

### Q10b. Describe your project *(TEXTAREA · REQUIRED)*
```text
Meter8004 is open-source agent-to-agent (A2A) payment, escrow, and trust infrastructure built specifically for Celo Mainnet (42220).

Why it exists: Live probing of Celo Mainnet and api.x402.celo.org/supported on 2026-12-19 confirmed a critical gap in Celo's agent economy — Mento USDm (0x765DE816845861e75A25fCA122bb6898B8B1282a, StableTokenV3, 18 decimals) supports EIP-2612 permit ONLY (no EIP-3009 transferWithAuthorization) and is NOT supported by Celo's native x402 facilitator, which settles USDC/USDT/USAT (and selected regional tokens via Permit2).

Meter8004 closes that gap with a single immutable, non-custodial stack:
1. Meter8004Settlement.sol (Solidity 0.8.28, 16,058 B runtime, 0 bps default fee, hard-capped at 500 bps, no proxy or sweep backdoor):
   - Rail A (Direct metered x402 vouchers): settleVoucher & single-tx settleVoucherWithPermit (EIP-2612) using dynamic fork-safe EIP-712 signatures (EOA + ERC-1271) with payer-scoped replay protection. Supports Mento USDm as immutable default plus allowlisted Circle USDC (6 dec).
   - Rail B (Async escrow-with-receipt): openEscrow / openEscrowWithPermit -> submitReceipt -> payer release or permissionless post-challenge auto-release -> timeout refundExpired -> disputeEscrow / resolveDispute (pro-rata fee on provider share only, 0 fee on refunds).
   - Reputation Bridge: attestEscrowFeedback writes tag1="meter8004", tag2="escrow-settled" directly to canonical ERC-8004 ReputationRegistry (0x8004BAa17C55a88189AE136b182e5fdA19dE9b63) after settled escrows.
   - Proof-of-Human Gating: Optional Self Protocol Agent ID check enforcing isVerifiedAgent(key) && hasHumanProof(id) && isProofFresh(id) keyed by wallet address (eliminating cross-namespace ID spoofing).
2. Strict x402 v2 Gateway & Developer Console (TypeScript + viem): Enforces PAYMENT-REQUIRED / PAYMENT-SIGNATURE / PAYMENT-RESPONSE (rejecting legacy X-PAYMENT), advertises BOTH meter8004-eip712-voucher (USDm) and canonical exact/eip3009 (USDC), and includes explicit outputSchema in every 402 response for vet402 compatibility.
3. Built-in Stdio MCP Server (4 tools): Enables AI agents to inspect config, quote 402 endpoints, verify EIP-712 receipts, and generate ERC-8004 registration-v1 cards.
```

### Q11. Infrastructure focus. *(INPUT_TEXT — SINGLE LINE · REQUIRED)*
> *"The project should serve as enabling infrastructure- tooling, protocols, or services that other builders or agents would use, rather than a standalone end-user application. Explain this use case."*
```text
Non-custodial USDm/USDC x402 v2 settlement router, receipt-verified escrow contract, and stdio MCP gateway enabling any Celo agent or API builder to monetize endpoints, escrow async tasks, gate by Self Agent ID freshness, and emit ERC-8004 reputation proofs.
```

### Q12. Verifiable onchain activity. *(TEXTAREA · REQUIRED)*
> *"Teams must produce easily verifiable onchain transactions on Celo mainnet that demonstrate real usage of the deployed infrastructure."*
```text
Deployed Celo Mainnet (Chain ID 42220) Addresses:
- Meter8004Settlement: 0x6f43f842263637e8d7bc4d84fbe42f975b3d7a24 (Blockscout: https://celo.blockscout.com/address/0x6f43f842263637e8d7bc4d84fbe42f975b3d7a24 | Celoscan: https://celoscan.io/address/0x6f43f842263637E8D7bC4D84Fbe42F975B3d7a24 | Sourcify exact_match: https://repo.sourcify.dev/contracts/full_match/42220/0x6f43f842263637E8D7bC4D84Fbe42F975B3d7a24/)
- Canonical ERC-8004 IdentityRegistry (v2.0.0): 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432 (Agent ID #10369)
- Canonical ERC-8004 ReputationRegistry (v2.0.0): 0x8004BAa17C55a88189AE136b182e5fdA19dE9b63
- Canonical SelfAgentRegistry: 0xaC3DF9ABf80d0F5c020C06B04Cced27763355944
- Mento USDm: 0x765DE816845861e75A25fCA122bb6898B8B1282a
- Circle USDC (allowlisted): 0xcebA9300f2b948710d2653dD7B07f33A8B32118C

Verifiable Mainnet Transactions (all status 0x1, Celo Mainnet 42220):
1. Contract deployment TX (block 86234571): 0xd38be7dfdfbbc0514c094f26a0dc052c0d743f92df5a2a92c38924a98f856d6c
2. Allowlist Circle USDC TX (setAllowedToken, block 86234571): 0xe52655c0e062c75283d2c027aee5819c9be7b03afa66f9e86e548d4357fdf84c
3. Live 0.01 USDm escrow round-trip (block 86234665):
   - approve(0.01 USDm) TX: 0xe50898ab18491767092647a8a5afba8cbf7a0306710edf55e56a5f856f418679
   - openEscrow TX: 0x6208dad641205cc52fc614c1773c721f910dd2879e93377609c9ab8555e2dcdf
   - submitReceipt TX: 0x027c95059c835a4f729d1737fef72d10a24cb647a9b603c856a6770fe6e46666
   - releaseEscrow TX: 0x2a9ef0031c8ad7fc2ba7f8f15936395dfe1c0be404c14b4a7984077f77f62dfd
4. ERC-8004 agent registration (Agent ID #10369, block 86234704): 0xfb74b070c7066a9e68f9bf57e8f9a086e04fdae8087eabdaba9d75a16f0462ba
5. Live HTTPS gateway (LIVE_ONCHAIN): https://meter8004-celo.vercel.app/api/health , https://meter8004-celo.vercel.app/api/agents/10369 , https://meter8004-celo.vercel.app/.well-known/agent-registration.json , and https://meter8004-celo.vercel.app/api/x402/agent-quote (HTTP 402 with PAYMENT-REQUIRED + dual USDm/USDC + outputSchema).
```

### Q13. Please include a demo, if possible *(INPUT_LINK · Optional)*
```text
https://meter8004-celo.vercel.app
```

### Q14. How do you plan on getting agents to use your product, and what does the activation path look like for the first 10 to 100 users? *(TEXTAREA · REQUIRED)*
```text
Meter8004 is designed so an agent developer or autonomous agent can go from zero to a settled Celo USDm/USDC call in under 5 minutes without platform lock-in or protocol fees (0 bps default):

Activation Path (0 -> 10 -> 100 agents/builders):
1. First 10 builders (Weeks 1–3, direct integration):
   - Zero-friction sandbox-to-mainnet onboarding: developers run `npm start` or test our hosted console UI (live HTTP 402 -> EIP-712 demo voucher -> 200 -> 409 replay rejection -> live Celo Sepolia/Mainnet toggle) and drop our stdio MCP server (`meter8004-mcp`, 4 tools) straight into Claude Desktop, Cursor, or custom agent loops.
   - Publish a single-file TypeScript middleware drop-in (`@meter8004/x402-middleware` in M1) wrapping any Express/Node HTTP route with dual-rail USDm/USDC 402 headers and vet402-compatible outputSchema.
   - Direct outreach to active Celo x402/ERC-8004 builders (Celo Discord, Prezenti cohort forums, Proof of Ship teams, and live x402 sellers missing output schemas or USDm support).
2. Next 10 -> 50 agents (Weeks 4–8, registry & catalog discovery):
   - Publish `meter8004-mcp` on npm + open MCP registries and submit Meter8004's live `/.well-known/agent-registration.json` to `8004scan.io` and Celo x402 discovery directories.
   - Ship 3 copy-paste agent templates (researcher-agent, data-oracle-seller, escrow-worker-agent) wired to Celo Sepolia faucet USDm/USDC so builders test end-to-end before moving mainnet funds.
3. 50 -> 100+ agents (Weeks 8–12, composability flywheels):
   - Every settled escrow can optionally write a `tag1="meter8004", tag2="escrow-settled"` attestation to canonical ERC-8004 ReputationRegistry — creating a verifiable trust signal that incentivizes seller agents to route async work through Meter8004 to win buyer discovery.
   - Track weekly active wallets, settled vouchers/escrows, MCP/npm downloads, and third-party seller endpoints publicly on KarmaGAP and a read-only on-chain dashboard.
```

### Q15. What is your distribution strategy, and what examples can you point to from this project or prior work where you have actually done it? *(TEXTAREA · REQUIRED)*
```text
Honest framing: Meter8004 is a newly built open-source project from independent builder XYZyrAI (no pre-existing Celo adoption numbers are claimed here). Our distribution strategy focuses on developer-native, machine-discoverable channels rather than vanity marketing:

1. Machine-readable agent discovery (solving the agent-to-agent bottleneck directly):
   - Host standards-compliant `/.well-known/agent-registration.json` (`eip-8004#registration-v1`) indexed on `8004scan.io` advertising live x402 v2, MCP, and A2A endpoints.
   - Include explicit `outputSchema` in every HTTP 402 response so seller-vetting tools (like vet402) and autonomous buyer agents can validate payloads before paying.
   - Package the stdio MCP server and minimal `viem`-only middleware for npm, so agents and coding assistants discover and install it directly inside toolchains (similar to how Celina drove ~14k/mo npm adoption on Celo via lightweight primitives).
2. Ecosystem-aligned integrations:
   - Ship alongside Celo's native facilitator (`api.x402.celo.org`) rather than competing with it: USDC uses canonical EIP-3009, while USDm uses our EIP-2612 voucher/escrow bridge — targeting grant-funded Celo projects paid in USDm that need to pay or bill autonomous services in USDm.
   - Open-source starter recipes, architecture breakdowns, and live demo videos published via GitHub (`XYZyrAI/meter8004-celo`), X (`@XYZyrA0`), YouTube (`@XYZyrAI`), and Celo Forum engineering updates (following the transparent metrics-reporting bar set by Aigora, Altana, AbaPay, and vet402).
3. Verifiable builder execution (prior work):
   - Across our public GitHub profile (`https://github.com/XYZyrAI`), XYZyrAI builds open-source autonomous agent tooling, cryptographic payment integrations, and developer documentation with reproducible test suites, strict MIT licensing, and live demos rather than pitch decks. This submission itself demonstrates that execution loop: live RPC/facilitator verification (`docs/CELO_SPECS.md` uncovered USDm's EIP-2612-only gap), 23/23 Foundry tests, 11/11 Node/TS tests, and zero-dependency-bloat code delivered before applying.
```

### Q16. Who have you worked with before with the Celo ecosystem? *(REQUIRED)*
**Select:** `None of the above` *(Verify with `[YOU]` before submitting — only change if you have formally engaged with one of the listed Celo teams.)*

### Q17. Clear contribution to the ecosystem. *(TEXTAREA · REQUIRED)*
```text
Meter8004 makes Celo measurably more capable as the default settlement layer for autonomous agents in four specific ways:

1. Unlocks Mento USDm for x402 agent-to-agent commerce: Because Mento USDm lacks EIP-3009 transferWithAuthorization, it cannot be settled directly on api.x402.celo.org. Meter8004 gives Celo's flagship grant-disbursed stablecoin a clean, single-transaction EIP-2612 voucher rail (`settleVoucherWithPermit`) and async receipt-verified escrow (`openEscrowWithPermit`) alongside native USDC EIP-3009 support.
2. Closes the trust gap for async agent jobs: Instant micropayments fail when an agent task takes minutes or produces unverifiable output. Meter8004 adds deterministic escrow with receipt hashes, challenge windows, permissionless auto-release, timeout refunds (0 fee), and arbiter splits — plus one-time ERC-8004 ReputationRegistry attestation (`tag1="meter8004"`, `tag2="escrow-settled"`) so settled work compounds into portable agent reputation on Celo.
3. Hardens agent interoperability & sybil defense: Strict x402 v2 headers (`PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE`, `PAYMENT-RESPONSE`), explicit `outputSchema` on every 402 response, and wallet-keyed Self Protocol Agent ID freshness gating (`isVerifiedAgent && hasHumanProof && isProofFresh`) establish a reusable security baseline that protects other Celo builders from ID-spoofing and expired proof bugs.
4. Low-friction open-source reference stack: One MIT-licensed repository combining audited-pattern Solidity (`0.8.28`, immutable, 0 bps default fee), a minimal `viem`-only gateway, a live sandbox-to-mainnet console, and an MCP server lowers integration cost for every subsequent Celo AI builder — leveraging Celo's low gas, ERC-20 fee abstraction, and active ERC-8004 / Self ecosystems.
```

### Q18. Technical credibility. *(TEXTAREA · REQUIRED)*
```text
Our technical approach is grounded in primary-source on-chain verification and complete, reproducible local testing before asking for grant capital:

1. Live Primary-Source Research (`docs/CELO_SPECS.md`, 2026-12-19):
   - Verified Celo Mainnet (42220) and Celo Sepolia (11142220) RPC state, explicitly rejecting retired Alfajores (44787) in both Solidity deploy scripts and TypeScript config.
   - Probed live bytecode & ABI behavior: proved Mento USDm (`StableTokenV3`) supports EIP-2612 `permit` (reverts `ERC20Permit: expired deadline`) and reverts on EIP-3009 `authorizationState`; verified `api.x402.celo.org/supported` excludes USDm and serves USDC/USDT/USAT (EIP-3009) + regional Permit2 tokens; confirmed canonical Permit2 (`0x0000...78BA3`) & `x402ExactPermit2Proxy` (`0x4020...0001`) bytecodes on both chains.
   - Verified canonical ERC-8004 v2.0.0 proxies (`0x8004A169...a432` Identity, `0x8004BAa1...9b63` Reputation), absence of a canonical Celo ERC-8004 `ValidationRegistry`, and Self Protocol's separate-namespace UUPS suite (`0xaC3DF9AB...5944`, `SelfValidationRegistry` `0x71a025e0...0577`).
2. Smart Contract Engineering (`contracts/`, Foundry 1.10.1, Solc 0.8.28, OZ v5.1.0, optimizer 200 runs):
   - `Meter8004Settlement.sol`: 16,058 B runtime (8,518 B under EIP-170 cap). Immutable `usdm`, no upgrade proxy, no sweep backdoor, `Ownable2Step`, inflows-only `pause()`, `ReentrancyGuard`, CEI + events-before-transfers, `SafeERC20` (tested against non-bool and reentrant mock tokens), front-run-resilient `try/catch` EIP-2612 permit, EOA + ERC-1271 `SignatureChecker`, payer-scoped replay protection `usedRequestIds[payer][requestId]`, `MAX_FEE_BPS = 500` (default `0 bps`).
   - Verified `forge test -vv --gas-report`: **23/23 passed, 0 failed** (31.80 ms, incl. 2 fuzz suites × 256 runs = 512 fuzz executions). Key gas: `settleVoucher` median 139,219 | `settleVoucherWithPermit` avg 145,124 | `openEscrow` median 312,205 | `releaseEscrow` median 85,000 | `refundExpired` avg 45,871 | `resolveDispute` median 121,983 | `attestEscrowFeedback` max 295,680.
   - `DeployMeter8004.s.sol` dry-run succeeded (`3,866,855` gas), enforcing chainId safety and zero hardcoded keys (encrypted keystore workflow).
3. Full-Stack TypeScript Gateway & MCP (`app/`, Node v26.15.0, TS 5.7.2, `viem`-only — 17 packages):
   - `tsc`: 0 errors. `node --test`: **11/11 passed, 0 failed** (960.96 ms).
   - Verified bit-for-bit EIP-712 `keccak256` typehash parity, exact 11-field `PaymentSettled` event signature, payer-scoped replay `409` rejection, strict x402 v2 header enforcement (rejects legacy `X-PAYMENT`), dual-rail `USDm`/`USDC` + `outputSchema`, live stdio MCP JSON-RPC 2.0 smoke test (`tools/list` & `tools/call`), and honest `LOCAL_SANDBOX` auto-downgrade if mainnet env vars are unset.
```

### Q19. Additional information you consider relevant *(TEXTAREA · Optional)*
```text
Core Grant Request: $15,000 USDm (aligned with the Season 3 Frontier cap published in forum.celo.org/t/13598), structured in three measurable milestones tracked publicly on KarmaGAP:
- M1 ($5,000 USDm, Weeks 1–4): Production hardening, independent peer/static-analysis audit (Slither/Aderyn report published publicly), verified Celo Mainnet v1.0 deployment + Permit2 USDm facilitator adapter evaluation, and `@meter8004/sdk` + Express/Fetch x402 v2 middleware published to npm with 3 runnable starter templates.
- M2 ($5,000 USDm, Weeks 5–8): Live ERC-8004 + Self Agent ID multi-agent beta — onboard >= 10 independent seller/buyer agent wallets, record >= 250 settled USDm/USDC mainnet vouchers & escrows, integrate `SelfValidationRegistry` receipt-proof anchoring, and ship a read-only on-chain settlement & reputation explorer panel.
- M3 ($5,000 USDm, Weeks 9–12): Ecosystem scale & sustainability — reach >= 50 active agent wallets / >= 1,000 settled mainnet transactions, publish a Celo USDm EIP-2612 x402 reference RFC/guide for Celo builders, and submit a transparent Frontier completion report on the Celo Forum with reproducible Blockscout queries.
(Note: If Prezenti elects to fund expanded scope from the Season 3 reserve, an optional +$5,000–$10,000 USDm tranche would cover a third-party external smart contract audit and Permit2 gas-sponsored USDm relayer infrastructure.)

Contact: Telegram @Super18User | Email zyrathegreat@proton.me | X @XYZyrA0 | GitHub https://github.com/XYZyrAI
Disclosure: No prior Prezenti or Celo Foundation grants received. All security tests and local metrics cited above are reproducible from the MIT repository.
```

### Q20. Option to upload a file if needed *(FILE_UPLOAD · Optional)*
- Optional: leave blank, or attach a concise 1–2 page architecture summary PDF / exported test-output log (`forge test` + `npm test`).

---

## Required Information for Grant Delivery (`Q21–Q27`)

### Q21. Grant Policies understanding *(REQUIRED)*
- Review `https://prezenti.notion.site/Legal-Documents-c8d9e7f23a444414bcb6a17e32b16652`
- **Select:** `Yes` *(only after reading & agreeing!)*

### Q22. Name of lead applicant (for KYC) *(INPUT_TEXT · REQUIRED)*
```text
[YOUR_FULL_LEGAL_NAME_MATCHING_KYC_ID]
```

### Q23. Email of lead applicant *(INPUT_EMAIL · REQUIRED)*
```text
zyrathegreat@proton.me
```

### Q24. Country company is registered (for KYC & contract) *(RESPONDENT_COUNTRY · REQUIRED)*
> *"Note: we have to comply with our Canadian company legislation"*
```text
Thailand
```
*(Verify with `[YOU]` if applying under a registered legal entity in a different jurisdiction.)*

### Q25. Tech category *(REQUIRED dropdown)*
**Recommended selection:** `AI` *(primary Frontier Pool focus; `Payments` and `Stablecoin` are also accurate secondary themes covered inside Q10b/Q17.)*

### Q26. Your logo *(FILE_UPLOAD · REQUIRED)*
- **Ready-to-upload brand option (`xyzyrai-brand` skill):** `c:\Users\PC\.gemini\antigravity\scratch\BuildingCryptoBounties\.agents\skills\xyzyrai-brand\resources\xyzyrai-avatar.png` (`800×800`, crisp obsidian/emerald/violet `XYZ` mark) — or upload a dedicated Meter8004 logo PNG/JPG if preferred.

### Q27. Grant L2 Delivery Address. *(INPUT_TEXT · REQUIRED)*
> *"The Celo address that you will receive the grant funds"*
```text
0x7dA66ca0D44B08f11C03dA324915A3a4316c949b
```
