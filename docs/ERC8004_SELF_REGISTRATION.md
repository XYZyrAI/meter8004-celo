# ERC-8004 & Self Protocol Agent ID Registration Guide — Meter8004

This guide walks **`[YOU]`** step by step through registering **Meter8004** on both canonical **ERC-8004 v2.0.0** and **Self Protocol Agent ID** on **Celo Sepolia (`11142220`)** and **Celo Mainnet (`42220`)**.

> **Important Architecture Note (`docs/CELO_SPECS.md`):**
> - **ERC-8004** (`0x8004A169...a432`) and **Self Protocol Agent ID** (`0xaC3DF9AB...5944`) are **separate registries with separate `agentId` namespaces**. Never pass an ERC-8004 `agentId` directly to `SelfAgentRegistry`. `Meter8004Settlement.sol` avoids ID-spoofing by resolving Self verification via the wallet address (`bytes32(uint256(uint160(wallet)))`).
> - Canonical ERC-8004 **does not deploy a `ValidationRegistry`** on Celo. For validation attestations, use Self Protocol's `SelfValidationRegistry`.
> - **Alfajores (`44787`) is retired.** Always use **Celo Sepolia (`11142220`)** for testnets.

---

## 1. Verified Canonical Registry Addresses (`2026-12-19`)

| Registry | Celo Mainnet (`42220`) | Celo Sepolia (`11142220`) |
| :--- | :--- | :--- |
| **ERC-8004 `IdentityRegistry` (v2.0.0)** | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` | `0x8004A818BFB912233c491871b3d84c89A494BD9e` |
| **ERC-8004 `ReputationRegistry` (v2.0.0)** | `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63` | `0x8004B663056A597Dffe9eCcC1965A193B7388713` |
| **Self `SelfAgentRegistry` (UUPS)** | `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944` | `0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379` |
| **Self `SelfHumanProofProvider`** | `0x4b036aFD959B457A208F676cf44Ea3ef73Ea3E3d` | `0x5E61c3051Bf4115F90AacEAE6212bc419f8aBB6c` |
| **Self `SelfReputationRegistry`** | `0x69Da18CF4Ac27121FD99cEB06e38c3DC78F363f4` | `0x3Bb0A898C1C0918763afC22ff624131b8F420CC2` |
| **Self `SelfValidationRegistry`** | `0x71a025e0e338EAbcB45154F8b8CA50b41e7A0577` | `0x84cA20B8A1559F136dA03913dbe6A7F68B6B240B` |
| **Official RPC** | `https://forno.celo.org` | `https://forno.celo-sepolia.celo-testnet.org` |
| **Explorer (Blockscout)** | `https://celo.blockscout.com` | `https://celo-sepolia.blockscout.com` |

---

## 2. Part A — Canonical ERC-8004 Registration (`IdentityRegistry`)

### Step A1: Prepare & Host `agent-registration.json`
1. Copy [`docs/agent-registration.json`](./agent-registration.json) and replace:
   - `https://YOUR_PUBLIC_DOMAIN` → your live HTTPS app domain (or pin the JSON to IPFS and use `ipfs://<cid>`).
   - `[DEPLOYED_METER8004_SETTLEMENT_ADDRESS]` → deployed `Meter8004Settlement` address on Celo Mainnet (`42220`).
   - `[CONFIRM_CELO_MAINNET_WALLET_ADDRESS]` → confirmed Celo Mainnet payout address (or remove field if keeping payout address private in the Tally form only).
2. Confirm `https://<your-domain>/.well-known/agent-registration.json` serves HTTP `200` with `Content-Type: application/json` and CORS enabled.

> **Spec Note:** `docs/agent-registration.json` intentionally sets `"supportedTrust": ["reputation", "crypto-economic"]` (without `"tee-attestation"`, because Meter8004 does not currently use TEE attestation). Also set `AGENT_IMAGE_URL` in `app/.env` if hosting the brand avatar image at `https://<your-domain>/meter8004-avatar.png`.

### Step A2: Mint `agentId` via `register(string agentURI)`
*(Always test on Celo Sepolia first with faucet CELO from `https://faucet.celo.org/celo-sepolia`!)*

```bash
# Celo Mainnet (42220) — uses encrypted Foundry keystore `celo-deployer`
cast send 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432 \
  "register(string)" \
  "https://<YOUR_PUBLIC_DOMAIN>/.well-known/agent-registration.json" \
  --rpc-url https://forno.celo.org \
  --account celo-deployer
```

*(For Celo Sepolia rehearsal, swap address to `0x8004A818BFB912233c491871b3d84c89A494BD9e` and RPC to `https://forno.celo-sepolia.celo-testnet.org`.)*

### Step A3: Record Minted `agentId` & Update `agent-registration.json`
1. Inspect the tx receipt on `https://celo.blockscout.com` and read the `Registered(uint256 indexed agentId, string agentURI, address indexed owner)` event log.
2. Replace `"agentId": 0` in your hosted `agent-registration.json` (and set `PROVIDER_AGENT_ID=<agentId>` in `app/.env`) with the minted integer `agentId`, then redeploy/re-pin so `registrations[0]` matches on-chain state.
3. **Reserved key note:** `agentWallet` is automatically set to `msg.sender` on mint and **cannot** be written via `setMetadata()`. If transferring the NFT later, note `agentWallet` clears on transfer and must be re-bound using `setAgentWallet(agentId, newWallet, deadline, signature)` (`MAX_DEADLINE_DELAY = 5 minutes`).
4. **Verify on 8004scan:** Confirm indexing at `https://8004scan.io` *(note: check indexing delay after mint)*.
5. **Optional Reputation Verification:** After running a real `0.01 USDm` escrow smoke test with a separate provider wallet/agent (remember `giveFeedback` **blocks self-feedback** via `!isAuthorizedOrOwner(msg.sender, agentId)`!), call `attestEscrowFeedback(escrowId, ...)` to emit a verified ERC-8004 `NewFeedback` record tagged `tag1="meter8004"`, `tag2="escrow-settled"`.

---

## 3. Part B — Self Protocol Agent ID (Proof-of-Human on Celo)

**Official Docs:** `https://docs.self.xyz/docs/agent-id/overview/` · **Repo:** `https://github.com/selfxyz/self-agent-id`

### Human Passport / ID Requirement (`[YOU]`)
- **Celo Mainnet (`42220`):** Requires a **real human scanning an NFC biometric passport or supported national ID card** in the **Self mobile app**. Zero raw PII leaves the phone — ZK proofs verify locally and record only a scoped nullifier + opted-in disclosures (`minimumAge: 18`, `ofac: true`, etc.).
- **Celo Sepolia (`11142220`):** Accepts **mock passports/IDs** for dev/CI testing (unlimited agents per mock human).
- **Sybil caps:** On-chain cap is **10 agents per human on Mainnet** (unlimited on Sepolia). Note that `@selfxyz/agent-sdk` middleware defaults to `.sybilLimit(1)` — pass `.sybilLimit(0)` if integrating middleware for multi-agent operators.
- **Proof freshness:** Proofs expire at `min(document expiry, registration + 365 days)`. Always verify **both** `hasHumanProof(agentId) && isProofFresh(agentId)` (already enforced in `Meter8004Settlement.sol` and `app/src/celo.ts`).

### CLI Quickstart (`@selfxyz/agent-sdk`)

```bash
# 1. Initialize registration session (wallet-free mode; or use --mode linked with your 0x wallet)
npx -p @selfxyz/agent-sdk self-agent register init --mode wallet-free --minimum-age 18 --out self-session.json

# 2. Display QR / deepLink and scan with the Self mobile app (NFC passport/ID on Mainnet; mock ID on Sepolia)
npx -p @selfxyz/agent-sdk self-agent register open

# 3. Wait for on-chain ZK attestation confirmation
npx -p @selfxyz/agent-sdk self-agent register wait

# 4. If using wallet-free mode, export your generated agent key within 30 minutes
#    Store it securely in an offline password manager / encrypted keystore — NEVER commit to Git!
npx -p @selfxyz/agent-sdk self-agent register export --unsafe --print-private-key
```

> **Security Guardrail:** Delete `self-session.json` or keep it strictly outside the Git repository, and **never** commit exported private keys or paste them into chat/docs.

### Verify On-Chain with `cast call`

```bash
# Replace <WALLET_ADDRESS> with the agent's 0x wallet (zero-padded to bytes32):
AGENT_KEY=$(cast --to-bytes32 <WALLET_ADDRESS>)

# 1. Check verification status
cast call 0xaC3DF9ABf80d0F5c020C06B04Cced27763355944 \
  "isVerifiedAgent(bytes32)(bool)" "$AGENT_KEY" \
  --rpc-url https://forno.celo.org

# 2. Fetch Self Agent ID
SELF_AGENT_ID=$(cast call 0xaC3DF9ABf80d0F5c020C06B04Cced27763355944 \
  "getAgentId(bytes32)(uint256)" "$AGENT_KEY" \
  --rpc-url https://forno.celo.org)

# 3. Check proof freshness (must return true!)
cast call 0xaC3DF9ABf80d0F5c020C06B04Cced27763355944 \
  "isProofFresh(uint256)(bool)" "$SELF_AGENT_ID" \
  --rpc-url https://forno.celo.org
```

*(Once verified, paste both your **ERC-8004 `agentId` + registry link** and your **Self Agent ID** into `PREZENTI_APPLICATION.md` Q7 & Q10 — flipping Q10 from `Planning on using Self ID` to `Already using Self ID`!)*
