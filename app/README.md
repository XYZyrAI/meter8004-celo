# Meter8004 App — x402 HTTP 402 Gateway, ERC-8004 API, MCP Server & Console

Minimal-dependency TypeScript backend (`viem` + pure `node:http`), built-in stdio MCP server, and zero-build dark developer console for **Meter8004** on Celo (USDm).

> **Honest Mode Disclosure:** By default the gateway runs in **`LOCAL_SANDBOX`** mode (verifies real EIP-712 cryptographic signatures and enforces replay-nonce rejection off-chain with **no mainnet USDm moved**). Switching to **`LIVE_ONCHAIN`** requires `CELO_RPC_URL`, `USDM_ADDRESS`, and a deployed `SETTLEMENT_CONTRACT` — if any are unset, the gateway honestly downgrades back to `LOCAL_SANDBOX`.

## Quick Start

```bash
cp .env.example .env
npm install
npm run build
npm test
npm start
```

Open `http://127.0.0.1:8787` to use the interactive developer console.

## API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/` | Interactive developer console UI |
| `GET` | `/api/health` | Health status, active mode, replay tracker stats |
| `GET` | `/api/config` | Public non-secret network, USDm, registry, EIP-712, and x402 config |
| `GET` | `/api/endpoints` | Machine-readable catalog of metered routes & USDm pricing |
| `GET` | `/api/receipts` | Recent replay-protected settlement receipts |
| `GET` | `/.well-known/agent-registration.json` | Standards-compliant ERC-8004 registration card |
| `GET` | `/api/agents` | Provider agent summary (read-only Celo RPC or labeled fallback) |
| `GET` | `/api/agents/:agentId` | Read-only ERC-8004 + Self Agent ID lookup |
| `POST` | `/api/verify-receipt` | Standalone EIP-712 voucher signature & deadline verifier |
| `GET` | `/api/sandbox/info` | Ephemeral sandbox demo signer info (`LOCAL_SANDBOX` only) |
| `POST` | `/api/sandbox/sign-voucher` | Signs a voucher with an in-memory CSPRNG demo key (`DEMO KEY — NOT REAL FUNDS`) |
| `GET` | `/api/x402/agent-quote` | Metered endpoint (`0.005 USDm`) — pricing & live Celo gas quote |
| `POST` | `/api/x402/risk-score` | Metered endpoint (`0.02 USDm`) — counterparty risk assessment |
| `GET` | `/api/x402/trust-bundle/:agentId` | Metered endpoint (`0.01 USDm`) — identity & Self hook bundle |

## x402 v2 Headers & Dual Rail

Strict **x402 v2** headers (legacy `X-PAYMENT` is rejected):
- **Challenge (`402`):** `PAYMENT-REQUIRED` (base64-encoded JSON body, includes explicit `outputSchema` for `vet402` compatibility)
- **Payment proof:** `PAYMENT-SIGNATURE` (base64-encoded JSON payload)
- **Settlement receipt (`200`):** `PAYMENT-RESPONSE` (base64-encoded JSON receipt)

Every `402` response advertises **both** rails in `accepts[]`:
1. **`meter8004-eip712-voucher` (`USDm`, 18 dec):** Mento USDm (`StableTokenV3`) supports **EIP-2612 `permit` only — NO EIP-3009** — and is NOT supported by `api.x402.celo.org`. Meter8004 settles USDm via EIP-712 vouchers and escrow-with-receipt (with canonical Permit2 / `x402ExactPermit2Proxy` constants exposed).
2. **`exact` (`USDC`, 6 dec, `eip3009`):** Canonical x402 v2 gasless USDC flow matching `https://api.x402.celo.org` (Mainnet `42220`) and `https://api.x402.sepolia.celo.org` (Sepolia `11142220`).

> **Note:** Celo Alfajores (`44787`) is retired — `loadConfig()` rejects `CHAIN_ID=44787` and recommends Celo Sepolia (`11142220`).

## Built-in Stdio MCP Server

```bash
npm run mcp
```

Tools exposed via JSON-RPC 2.0 stdio:
1. `meter8004_get_config`
2. `meter8004_quote_endpoint`
3. `meter8004_verify_receipt`
4. `meter8004_build_agent_card`

## Security & Privacy Guardrails

- Zero hardcoded private keys, seeds, API keys, or phone numbers.
- Ephemeral sandbox signer keys are generated in memory via `viem`'s `generatePrivateKey()` only when `MODE=LOCAL_SANDBOX` and `ALLOW_SANDBOX_SIGNER !== 'false'`.
- Automatically disabled in `LIVE_ONCHAIN` mode.
