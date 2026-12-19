# Meter8004 Smart Contracts

Non-custodial **USDm-denominated x402 agent-to-agent settlement and receipt-verified escrow router** for Celo Mainnet (`42220`) and Celo Sepolia (`11142220`), keyed to canonical **ERC-8004** `agentId`s with optional **Self Protocol Agent ID** proof-of-human gating and settlement-backed ERC-8004 reputation attestation.

> **Why this contract matters on Celo:**
> Mento **USDm** (`StableTokenV3`, 18 decimals) supports **EIP-2612 `permit` only** (no EIP-3009 `transferWithAuthorization`) and is absent from `api.x402.celo.org/supported`. `Meter8004Settlement` enables single-transaction EIP-2612 **USDm** settlement (`settleVoucherWithPermit`, `openEscrowWithPermit`), optionally allowlists **USDC** (6 decimals) in the same deployment, and adds receipt-verified escrow, challenge windows, dispute arbitration, and ERC-8004 `ReputationRegistry` attestation.

## Architecture & Security Model

- **Zero proxy / upgrade risk:** Immutable `usdm` default token; `Ownable2Step` ownership transfer.
- **Zero custody backdoors:** No admin token-sweep or escrow-withdrawal functions exist.
- **SafeERC20 + ReentrancyGuard + CEI:** Handles both bool-returning and void-returning ERC-20s safely; effects & events occur before external token transfers.
- **Pausable inflows only:** `pause()` halts `settleVoucher*` and `openEscrow*` while leaving `submitReceipt`, `releaseEscrow`, `refundExpired`, `disputeEscrow`, and `resolveDispute` live so user funds never lock.
- **Hard fee cap + snapshot:** `MAX_FEE_BPS = 500` (5.00% hard ceiling, default `0 bps`). Fees are snapshotted per escrow at open time and never charged on refunds.
- **Dual-rail x402 + Escrow:**
  - **Rail A (`settleVoucher` / `settleVoucherWithPermit`):** EIP-712 signed voucher (`name = "Meter8004Settlement"`, `version = "1"`, dynamic fork-safe `block.chainid`) supporting both EOAs and EIP-1271 smart accounts. Replay protection is scoped per `(payer, requestId)` to prevent cross-payer griefing.
  - **Rail B (`openEscrow` / `openEscrowWithPermit`, `submitReceipt`, `releaseEscrow`, `refundExpired`, `disputeEscrow`, `resolveDispute`):** Deterministic task escrow with receipt proofs, permissionless post-challenge auto-release, timeout refunds, and arbiter splits.
  - **Reputation Bridge (`attestEscrowFeedback`):** Optional one-time call by the payer after `Released`/`Resolved` that posts `tag1 = "meter8004"`, `tag2 = "escrow-settled"` directly to canonical ERC-8004 `ReputationRegistry`.
- **Self Agent ID gating:** When `requireSelfVerification` is enabled, checks **both** `isVerifiedAgent(key) && hasHumanProof(id) && isProofFresh(id)` on `SelfAgentRegistry`.

## Canonical Celo Addresses (Verified `2026-12-19`)

| Contract | Celo Mainnet (`42220`) | Celo Sepolia (`11142220`) |
| :--- | :--- | :--- |
| **Mento USDm** (18 dec, EIP-2612) | `0x765DE816845861e75A25fCA122bb6898B8B1282a` | `0xdE9e4C3ce781b4bA68120d6261cbad65ce0aB00b` |
| **Circle USDC** (6 dec, optional extra token) | `0xcebA9300f2b948710d2653dD7B07f33A8B32118C` | `0x01C5C0122039549AD1493B8220cABEdD739BC44E` |
| **ERC-8004 IdentityRegistry** (v2.0.0) | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` | `0x8004A818BFB912233c491871b3d84c89A494BD9e` |
| **ERC-8004 ReputationRegistry** (v2.0.0) | `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63` | `0x8004B663056A597Dffe9eCcC1965A193B7388713` |
| **Self `SelfAgentRegistry`** | `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944` | `0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379` |

> **Deprecated testnet note:** Alfajores (`44787`) is retired and rejected by `DeployMeter8004.s.sol`. Always use Celo Sepolia (`11142220`) for testnet rehearsals (`https://faucet.celo.org/celo-sepolia`).

## Build & Test (Foundry)

```bash
# If lib/ is missing on a fresh clone:
forge install OpenZeppelin/openzeppelin-contracts@v5.1.0 foundry-rs/forge-std@v1.9.6 --no-git

forge build --sizes
forge test -vv --gas-report
```

Verified with **Solc `0.8.28`** (`evm_version = "shanghai"`, optimizer `200` runs, Foundry `1.10.1`):
- **23 / 23 tests passing** (21 unit + 2 fuzz suites × 256 runs = 512 fuzz executions)
- **Runtime size:** `16,058` bytes (`8,518` bytes margin under EIP-170 `24,576` B cap)
- **Key median gas:** `settleVoucher` `139,219`, `settleVoucherWithPermit` avg `145,124`, `openEscrow` `312,205`, `submitReceipt` `59,660`, `releaseEscrow` `85,000`, `refundExpired` avg `45,871`, `disputeEscrow` `39,466`, `resolveDispute` `121,983`

Exported ABIs are generated at `out/Meter8004Settlement.sol/Meter8004Settlement.json`.

## Deploy (No Hardcoded Private Keys)

1. Import your deployer key into an encrypted Foundry keystore (recommended):
   ```bash
   cast wallet import celo-deployer --interactive
   ```
2. Copy `.env.example` to `.env` and populate `OWNER_ADDRESS` (and verify the canonical addresses above).
3. Load `.env` in your shell, then simulate first on Celo Sepolia (`11142220`) before broadcasting on Celo Mainnet (`42220`):

   **Celo Sepolia dry-run & broadcast:**
   ```bash
   forge script script/DeployMeter8004.s.sol:DeployMeter8004 \
     --rpc-url "$CELO_SEPOLIA_RPC_URL" \
     --account celo-deployer \
     --broadcast
   ```

   **Celo Mainnet (`42220`) deploy & verify (Blockscout):**
   ```bash
   forge script script/DeployMeter8004.s.sol:DeployMeter8004 \
     --rpc-url "$CELO_MAINNET_RPC_URL" \
     --account celo-deployer \
     --broadcast \
     --verify \
     --verifier blockscout \
     --verifier-url https://celo.blockscout.com/api/
   ```

   **Optional Celoscan verification (requires `CELOSCAN_API_KEY`):**
   ```bash
   forge verify-contract <DEPLOYED_ADDRESS> src/Meter8004Settlement.sol:Meter8004Settlement \
     --chain-id 42220 \
     --etherscan-api-key "$CELOSCAN_API_KEY" \
     --constructor-args $(cast abi-encode \
       "constructor(address,address,address,address,address,address,uint16)" \
       "$USDM_ADDRESS" "$ERC8004_IDENTITY_REGISTRY" "$ERC8004_REPUTATION_REGISTRY" \
       "$SELF_AGENT_VERIFIER" "$OWNER_ADDRESS" "$FEE_RECIPIENT" "$FEE_BPS")
   ```

## Post-Deploy On-Chain Smoke Test (`0.01 USDm`)

Prezenti Frontier requires **verifiable on-chain transactions on Celo Mainnet**. Run `SmokeTestMeter8004.s.sol` after setting `SETTLEMENT_CONTRACT` and `PAY_TO` in `.env` (setting `PAY_TO` equal to your broadcaster executes `approve -> openEscrow -> submitReceipt -> releaseEscrow` atomically; add `ATTEST_REPUTATION=true` and `PROVIDER_AGENT_ID=<id>` to also log an ERC-8004 reputation record):

```bash
forge script script/SmokeTestMeter8004.s.sol:SmokeTestMeter8004 \
  --rpc-url "$CELO_MAINNET_RPC_URL" \
  --account celo-deployer \
  --broadcast
```

Or run individual steps directly with `cast send`:

```bash
# 1. Approve 0.01 USDm (1e16 wei)
cast send "$USDM_ADDRESS" "approve(address,uint256)" "$SETTLEMENT_CONTRACT" 10000000000000000 \
  --rpc-url "$CELO_MAINNET_RPC_URL" --account celo-deployer

# 2. Check domainSeparator & usdm()
cast call "$SETTLEMENT_CONTRACT" "domainSeparator()(bytes32)" --rpc-url "$CELO_MAINNET_RPC_URL"
cast call "$SETTLEMENT_CONTRACT" "usdm()(address)" --rpc-url "$CELO_MAINNET_RPC_URL"
```

## EIP-712 Integration Spec

- **Domain:** `{ name: "Meter8004Settlement", version: "1", chainId: <42220|11142220>, verifyingContract: <address> }`
- **PrimaryType:** `PaymentVoucher`
- **Type String:**
  `PaymentVoucher(address payer,address payTo,address token,uint256 clientAgentId,uint256 providerAgentId,bytes32 resourceHash,bytes32 requestId,uint256 amount,uint256 deadline)`
