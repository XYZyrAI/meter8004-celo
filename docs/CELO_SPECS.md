# Celo Prezenti Season 3: Frontier Pool — Verified Technical & Grant Standards Specification

> **Verified:** `2026-12-19` via live read-only RPC probes (`forno.celo.org`, `forno.celo-sepolia.celo-testnet.org`), live x402 facilitator API queries (`api.x402.celo.org`, `api.x402.sepolia.celo.org`), Blockscout v2 API, official GitHub raw sources, Celo Forum Discourse JSON, and `prezenti.xyz`.  
> **Rule:** Every address, ABI signature, header, and rubric rule below is verified verbatim from primary sources. Anything not directly verified is explicitly marked **`UNVERIFIED — verify on-chain/docs`**.

---

## 0. Critical Engineering Alerts (Read First!)

> [!CAUTION]
> **1. Mento USDm (`cUSD`) does NOT support EIP-3009 and is NOT supported by Celo's native x402 facilitator (`api.x402.celo.org`).**
> - Verified live on-chain (`StableTokenV3`): USDm supports **EIP-2612 (`permit`, `nonces`, `DOMAIN_SEPARATOR`)**, **NOT** EIP-3009 (`transferWithAuthorization` / `authorizationState` revert).
> - Verified live from `GET https://api.x402.celo.org/supported`: Supported **USD** tokens are **USDC** (6 dec, EIP-3009 v2), **USDT** (6 dec, EIP-3009 v1), and **USAT** (6 dec, EIP-3009 v1). **USDm is absent** from both mainnet and Sepolia facilitators.
> - **Architectural implication:**
>   - Use **USDC** (both mainnet & Sepolia) — plus optionally **USDT/USAT** (mainnet) — for gasless **x402 v2 EIP-3009** settlement via `https://api.x402.celo.org` / `https://api.x402.sepolia.celo.org` (matches funded Frontier winners **AbaPay**, **Aigora**, and **vet402**).
>   - If accepting **USDm**, use **EIP-2612 `permit` + Permit2 (`0x000000000022D473030F116dDEE9F6B43aC78BA3`) + `x402ExactPermit2Proxy` (`0x402085c248EeA27D92E8b30b2C58ed07f9E20001`)** or a custom escrow/settlement contract (do **not** assume `api.x402.celo.org` will settle USDm!). Note that Prezenti **disburses grants** in USDm (18 decimals), while x402 agent-economy flows settle in USDC (6 decimals).

> [!WARNING]
> **2. Alfajores Testnet (`44787`) is DEPRECATED and RETIRED.**
> - Use **Celo Sepolia (`11142220` / `0xaa044c`)** exclusively for testnet deployments. Fresh genesis state (no Alfajores state carried over).

> [!IMPORTANT]
> **3. Dual Registry Ecosystem on Celo (ERC-8004 Canonical vs. Self Agent ID):**
> - **Canonical ERC-8004** (`erc-8004/erc-8004-contracts` v2.0.0) has live `IdentityRegistry` and `ReputationRegistry` proxies on both Celo Mainnet & Sepolia — **no canonical `ValidationRegistry` address is published** for Celo in that repo.
> - **Self Protocol** deploys its own separate UUPS proxy suite (`SelfAgentRegistry`, `SelfReputationRegistry`, `SelfValidationRegistry`, `SelfHumanProofProvider`) on both Celo Mainnet & Sepolia implementing `IERC8004ProofOfHuman`.
> - **Frontier Pool requirement:** Projects must register on ERC-8004 (unless pure AI infrastructure rather than an agent) **and** use or commit to integrate **Self Protocol Agent ID** for sybil-resistant proof-of-human identity.

---

## 1. Celo Networks (Mainnet & Testnet)

| Parameter | Celo Mainnet | Celo Sepolia Testnet (Official) | Celo Alfajores (DEPRECATED) |
| :--- | :--- | :--- | :--- |
| **Status** | Production | **Active Official Testnet** | **Retired / Sunset — DO NOT USE** |
| **Chain ID (dec / hex)** | `42220` / `0xa4ec` *(RPC verified)* | `11142220` / `0xaa044c` *(RPC verified)* | `44787` |
| **CAIP-2 Network ID** | `eip155:42220` | `eip155:11142220` | N/A |
| **Native Gas Token** | `CELO` (fee abstraction supports ERC-20 gas payment) | `CELO` | N/A |
| **Official Public RPC** | `https://forno.celo.org` | `https://forno.celo-sepolia.celo-testnet.org` | Retired |
| **Latest Block at Probe** | `0x51cf145` (`2026-12-19`) | `0x2a57c08` (`2026-12-19`) | N/A |
| **Block Explorer (Celoscan)** | `https://celoscan.io` | `https://sepolia.celoscan.io` *(linked by ERC-8004 README; availability UNVERIFIED — prefer Blockscout)* | N/A |
| **Block Explorer (Blockscout)** | `https://celo.blockscout.com` | `https://celo-sepolia.blockscout.com` | N/A |
| **Testnet Faucet** | N/A | `https://faucet.celo.org/celo-sepolia` | N/A |

**Sources:** `docs.celo.org` network pages, live `eth_chainId` / `eth_blockNumber` RPC responses.

---

## 2. Stablecoins & Approval Primitives on Celo

All bytecodes, names, symbols, decimals, and EIP probes below were executed live on `2026-12-19`.

### 2.1 Token Matrix

| Token | Network | Address | `name()` | `symbol()` | `decimals()` | EIP-2612 (`permit`) | EIP-3009 (`transferWithAuthorization`) | Bytecode |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **Mento USDm** *(formerly cUSD)* | Mainnet (`42220`) | `0x765DE816845861e75A25fCA122bb6898B8B1282a` | `Mento Dollar` | `USDm` | `18` | **YES** *(see note)* | **NO** | `2585 B` (`StableTokenProxy` → impl `0x815795C30D0758A297B08cD4e0643620c974c318`, `StableTokenV3`) |
| **Mento USDm** *(formerly cUSD)* | Sepolia (`11142220`) | `0xdE9e4C3ce781b4bA68120d6261cbad65ce0aB00b` | `Mento Dollar` | `USDm` | `18` | **YES** *(see note)* | **NO** | `1765 B` |
| **Circle USDC** | Mainnet (`42220`) | `0xcebA9300f2b948710d2653dD7B07f33A8B32118C` | `USDC` | `USDC` | `6` | **YES** (`version: "2"`) | **YES** (`authorizationState` live, `x402` default) | `1798 B` (`FiatTokenProxy` → impl `0xdA06D4e3F59fE2C8ff3077A9D50D5BE5E231BEcD`, `FiatTokenCeloV2_2`) |
| **Circle USDC** | Sepolia (`11142220`) | `0x01C5C0122039549AD1493B8220cABEdD739BC44E` | `USDC` | `USDC` | `6` | **YES** (`version: "2"`) | **YES** (`authorizationState` live, `x402` default) | `1798 B` |
| **Tether USD₮** | Mainnet (`42220`) | `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e` | `Tether USD` | `USD₮` | `6` | **NO** (`PERMIT_TYPEHASH` reverts) | **YES** (`version: "1"` in x402; `authorizationState` live) | `2227 B` |
| **Tether America USA₮** | Mainnet (`42220`) | `0xD2ab3C9A02DBBAB236BfEC45D1d755DF4267F771` | `Tether America USD` *(from x402)* | `USAT` *(from x402)* | `6` | `UNVERIFIED` | **YES** (`version: "1"` in x402; `authorizationState` live) | live *(x402 verified)* |

### 2.2 USDm EIP-2612 Verification Details
Live `eth_call` probes on **both** Mainnet and Sepolia USDm returned:
- `nonces(address(0))` → `0x0...0`
- `DOMAIN_SEPARATOR()` → Mainnet: `0x87dc81e9af25fccc08210ea13f812e6f04c060051856b7e2ccc405063f6d2f97` | Sepolia: `0x9f522633724298b5592816f71d112a0fb87b82790ed4bf46c858f550e4e535c7`
- `permit(0,0,0,0,0,0,0)` → reverted with **`ERC20Permit: expired deadline`** (proves `permit(address,address,uint256,uint256,uint8,bytes32,bytes32)` is implemented via OpenZeppelin `ERC20Permit`).
- Blockscout verified ABI of `StableTokenV3` (`0x815795C30D0758A297B08cD4e0643620c974c318`) confirms functions: `DOMAIN_SEPARATOR()`, `decimals()`, `name()`, `nonces(address)`, `permit(address,address,uint256,uint256,uint8,bytes32,bytes32)`, `symbol()`.
- `version()`, `eip712Domain()`, `PERMIT_TYPEHASH()`, `authorizationState(address,bytes32)`, `RECEIVE_WITH_AUTH_TYPEHASH()` all **revert**.
- **Important:** Exact EIP-712 domain `version` string used inside `StableTokenV3` `permit` signature hashing (typically `"1"`, since OZ v4 `ERC20Permit` defaults to `"1"`) is **`UNVERIFIED — verify against StableTokenV3 source / test sign against DOMAIN_SEPARATOR() above before production EIP-2612 signing`**.

### 2.3 Canonical Permit2 & x402 Permit2 Proxy (Identical on Both Chains)

| Contract | Celo Mainnet (`42220`) | Celo Sepolia (`11142220`) | Bytecode Verified |
| :--- | :--- | :--- | :---: |
| **Uniswap Permit2** | `0x000000000022D473030F116dDEE9F6B43aC78BA3` | `0x000000000022D473030F116dDEE9F6B43aC78BA3` | `9152 B` (both) |
| **`x402ExactPermit2Proxy`** | `0x402085c248EeA27D92E8b30b2C58ed07f9E20001` | `0x402085c248EeA27D92E8b30b2C58ed07f9E20001` | `2913 B` (both) |

### 2.4 USDC EIP-712 Domain Constants (for x402 `eip3009`)
- Mainnet `DOMAIN_SEPARATOR()` = `0xb2ce31d2838445fa765a491f550e7c78ac7280ab0f3bc9d6063a86df9c3fb578`, `name` = `"USDC"`, `version` = `"2"`, `decimals` = `6`
- Sepolia `DOMAIN_SEPARATOR()` = `0x23f491197bb8c5ea4fe8dd4c2293b600f073553f9814015e7a5eb57724df9578`, `name` = `"USDC"`, `version` = `"2"`, `decimals` = `6`
- Both verified live: `PERMIT_TYPEHASH` = `0x6e71edae12b1b97f4d1f60370fef10105fa2faae0126114a169c64845d6126c9`, `RECEIVE_WITH_AUTH_TYPEHASH` = `0xd099cc98ef71107a616c4f0f941f04c322d8e254fe26b3c6668db87aae413de8`.
- **USDt** Mainnet: `DOMAIN_SEPARATOR()` = `0xbcb4d62e4834b598d0eacecd84c0b397a0254e077c41cf2143e394d5701d1088`, `name` = `"Tether USD"`, `version` = `"1"` (per `api.x402.celo.org/supported`), `decimals` = `6`.

**Sources:** `docs.celo.org`, live `eth_getCode` / `eth_call` probes, Blockscout v2 API, `coinbase/x402` `scheme_exact_evm.md`.

---

## 3. ERC-8004: Trustless Agents (Canonical Standard)

- **EIP Spec:** `https://eips.ethereum.org/EIPS/eip-8004` (`https://raw.githubusercontent.com/ethereum/ERCs/master/ERCS/erc-8004.md`, Status: Draft, created `2025-08-13`, requires EIPs 155, 712, 721, 1271)
- **Official Contracts Repo:** `https://github.com/erc-8004/erc-8004-contracts`
- **Deployed Contract Version:** `"2.0.0"` *(verified live via `getVersion()` on Mainnet IdentityRegistry)*
- **Explorer Ecosystem:** `https://8004scan.io` *(cited by Celo Forum)*

### 3.1 Canonical Celo Deployments (UUPS Proxies via CREATE2)

| Contract | Celo Mainnet (`42220`) | Celo Sepolia (`11142220`) | EIP-1967 Impl (Both Chains) | On-Chain Verification |
| :--- | :--- | :--- | :--- | :--- |
| **`IdentityRegistry`** | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` | `0x8004A818BFB912233c491871b3d84c89A494BD9e` | `0x7274e874ca62410a93bd8bf61c69d8045e399c02` | `130 B` proxy; `name()="AgentIdentity"`, `symbol()="AGENT"`, `getVersion()="2.0.0"` |
| **`ReputationRegistry`** | `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63` | `0x8004B663056A597Dffe9eCcC1965A193B7388713` | `0x16e0fa7f7c56b9a767e34b192b51f921be31da34` | `130 B` proxy |
| **`ValidationRegistry`** | **NOT DEPLOYED / NOT LISTED** in `erc-8004-contracts/README.md` (`UNVERIFIED — no canonical Celo address`) | **NOT DEPLOYED / NOT LISTED** | N/A | Use Self's `SelfValidationRegistry` (Section 4) or deploy your own `ValidationRegistryUpgradeable` if needed |

*(EIP-712 domain for `IdentityRegistryUpgradeable`: `name = "ERC8004IdentityRegistry"`, `version = "1"`.)*

### 3.2 Verbatim Solidity Signatures (`erc-8004/erc-8004-contracts/main/contracts/`)

#### `IdentityRegistryUpgradeable.sol`
```solidity
struct MetadataEntry {
    string metadataKey;
    bytes metadataValue;
}

event Registered(uint256 indexed agentId, string agentURI, address indexed owner);
event MetadataSet(uint256 indexed agentId, string indexed indexedMetadataKey, string metadataKey, bytes metadataValue);
event URIUpdated(uint256 indexed agentId, string newURI, address indexed updatedBy);

function register() external returns (uint256 agentId);
function register(string memory agentURI) external returns (uint256 agentId);
function register(string memory agentURI, MetadataEntry[] memory metadata) external returns (uint256 agentId);
function getMetadata(uint256 agentId, string memory metadataKey) external view returns (bytes memory);
function setMetadata(uint256 agentId, string memory metadataKey, bytes memory metadataValue) external;
function setAgentURI(uint256 agentId, string calldata newURI) external;
function getAgentWallet(uint256 agentId) external view returns (address);
function setAgentWallet(uint256 agentId, address newWallet, uint256 deadline, bytes calldata signature) external;
function unsetAgentWallet(uint256 agentId) external;
function isAuthorizedOrOwner(address spender, uint256 agentId) external view returns (bool);
function getVersion() external pure returns (string memory);
```
Notes verified from source:
- `"agentWallet"` is a **reserved** metadata key — cannot be set via `setMetadata()` or `register()`. Automatically initialized to `abi.encodePacked(msg.sender)` on mint and **cleared on ERC-721 transfer**.
- `setAgentWallet` checks EIP-712 typehash `AgentWalletSet(uint256 agentId,address newWallet,address owner,uint256 deadline)` with `MAX_DEADLINE_DELAY = 5 minutes`, supporting ECDSA (EOAs/EIP-7702) and ERC-1271 (`0x1626ba7e`).

#### `ReputationRegistryUpgradeable.sol`
```solidity
event NewFeedback(
    uint256 indexed agentId,
    address indexed clientAddress,
    uint64 feedbackIndex,
    int128 value,
    uint8 valueDecimals,
    string indexed indexedTag1,
    string tag1,
    string tag2,
    string endpoint,
    string feedbackURI,
    bytes32 feedbackHash
);
event FeedbackRevoked(uint256 indexed agentId, address indexed clientAddress, uint64 indexed feedbackIndex);
event ResponseAppended(
    uint256 indexed agentId,
    address indexed clientAddress,
    uint64 feedbackIndex,
    address indexed responder,
    string responseURI,
    bytes32 responseHash
);

function getIdentityRegistry() external view returns (address);
function giveFeedback(
    uint256 agentId,
    int128 value,
    uint8 valueDecimals,
    string calldata tag1,
    string calldata tag2,
    string calldata endpoint,
    string calldata feedbackURI,
    bytes32 feedbackHash
) external;
function revokeFeedback(uint256 agentId, uint64 feedbackIndex) external;
function appendResponse(
    uint256 agentId,
    address clientAddress,
    uint64 feedbackIndex,
    string calldata responseURI,
    bytes32 responseHash
) external;
function getLastIndex(uint256 agentId, address clientAddress) external view returns (uint64);
function readFeedback(uint256 agentId, address clientAddress, uint64 feedbackIndex)
    external view returns (int128 value, uint8 valueDecimals, string memory tag1, string memory tag2, bool isRevoked);
function getSummary(
    uint256 agentId,
    address[] calldata clientAddresses,
    string calldata tag1,
    string calldata tag2
) external view returns (uint64 count, int128 summaryValue, uint8 summaryValueDecimals);
function readAllFeedback(
    uint256 agentId,
    address[] calldata clientAddresses,
    string calldata tag1,
    string calldata tag2,
    bool includeRevoked
) external view returns (
    address[] memory clients,
    uint64[] memory feedbackIndexes,
    int128[] memory values,
    uint8[] memory valueDecimals,
    string[] memory tag1s,
    string[] memory tag2s,
    bool[] memory revokedStatuses
);
function getClients(uint256 agentId) external view returns (address[] memory);
function getVersion() external pure returns (string memory);
// getResponseCount(...) — UNVERIFIED verbatim parameter list; inspect ReputationRegistryUpgradeable.sol before calling
```
Notes verified from source:
- `giveFeedback` enforces `valueDecimals <= 18`, `|value| <= 1e38`, **1-indexed** `feedbackIndex`, and blocks self-feedback (`!isAuthorizedOrOwner(msg.sender, agentId)`).
- `getSummary` **reverts** if `clientAddresses.length == 0` (`"clientAddresses required"` — prevents Sybil-skewed unfiltered aggregation!).

#### `ValidationRegistryUpgradeable.sol` *(reference interface — not deployed at canonical Celo address)*
```solidity
event ValidationRequest(address indexed validatorAddress, uint256 indexed agentId, string requestURI, bytes32 indexed requestHash);
event ValidationResponse(
    address indexed validatorAddress,
    uint256 indexed agentId,
    bytes32 indexed requestHash,
    uint8 response,
    string responseURI,
    bytes32 responseHash,
    string tag
);

function validationRequest(address validatorAddress, uint256 agentId, string calldata requestURI, bytes32 requestHash) external;
function validationResponse(bytes32 requestHash, uint8 response, string calldata responseURI, bytes32 responseHash, string calldata tag) external;
function getValidationStatus(bytes32 requestHash)
    external view returns (address validatorAddress, uint256 agentId, uint8 response, bytes32 responseHash, string memory tag, uint256 lastUpdate);
function getSummary(uint256 agentId, address[] calldata validatorAddresses, string calldata tag)
    external view returns (uint64 count, uint8 avgResponse);
function getAgentValidations(uint256 agentId) external view returns (bytes32[] memory);
function getValidatorRequests(address validatorAddress) external view returns (bytes32[] memory);
function getVersion() external pure returns (string memory);
```
Notes: `response` is `0..100`; only `s.validatorAddress` may call `validationResponse`; only owner/approved operator may call `validationRequest`.

### 3.3 Registration URI JSON Schema (`agentURI` — verbatim from `erc-8004.md`)
Allowed schemes: `ipfs://<cid>`, `https://...`, or `data:application/json;base64,...` (fully on-chain).  
Optional domain verification: publish `https://{endpoint-domain}/.well-known/agent-registration.json` containing matching `registrations`.

```json
{
  "type": "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  "name": "myAgentName",
  "description": "A natural language description of the Agent, including capabilities, pricing, and interaction methods",
  "image": "https://example.com/agentimage.png",
  "services": [
    { "name": "web", "endpoint": "https://web.agentxyz.com/" },
    { "name": "A2A", "endpoint": "https://agent.example/.well-known/agent-card.json", "version": "0.3.0" },
    { "name": "MCP", "endpoint": "https://mcp.agent.eth/", "version": "2025-06-18" },
    { "name": "OASF", "endpoint": "ipfs://{cid}", "version": "0.8", "skills": [], "domains": [] },
    { "name": "ENS", "endpoint": "name.eth", "version": "v1" },
    { "name": "DID", "endpoint": "did:method:foobar", "version": "v1" },
    { "name": "email", "endpoint": "mail@myagent.com" }
  ],
  "x402Support": true,
  "active": true,
  "registrations": [
    {
      "agentId": 22,
      "agentRegistry": "eip155:42220:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432"
    }
  ],
  "supportedTrust": [
    "reputation",
    "crypto-economic",
    "tee-attestation"
  ]
}
```
*(Use `eip155:11142220:0x8004A818BFB912233c491871b3d84c89A494BD9e` for Celo Sepolia test registrations.)*

---

## 4. Self Protocol Agent ID & SelfClaw (Proof-of-Human on Celo)

- **Official Docs:** `https://docs.self.xyz/docs/agent-id/overview/` (CLI: `/cli/`, Troubleshooting: `/troubleshooting/`)
- **Official Repo:** `https://github.com/selfxyz/self-agent-id` *(License: `contracts/` and `mcp/` are **MIT**; `app/` API is **BUSL-1.1**, converts to Apache-2.0 on `2029-06-11`)*
- **SDKs:** `@selfxyz/agent-sdk` (npm, includes `self-agent` CLI), `@selfxyz/mcp-server` (local signer MCP server), hosted MCP: `https://agent-api.self.xyz/api/mcp`, health: `https://agent-api.self.xyz/api/health`
- **Postman demo workspace:** `https://www.postman.com/self-labs/self-agent-id/overview` (demo agent ID `5` on Celo Sepolia)

### 4.1 Deployed Contract Addresses (ALL Bytecode-Verified Live on `2026-12-19`)

| Contract | Celo Mainnet (`42220`) | Bytes | Celo Sepolia (`11142220`) | Bytes |
| :--- | :--- | :---: | :--- | :---: |
| **`SelfAgentRegistry`** *(UUPS proxy, ERC-721 `"Self Agent ID"` / `"SAID"`)* | `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944` *(impl `0xbe81bd95...fbec4c66`)* | `135 B` | `0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379` *(impl `0x6802a22e...65fdc68a`)* | `135 B` |
| **`SelfHumanProofProvider`** *(strength `100`)* | `0x4b036aFD959B457A208F676cf44Ea3ef73Ea3E3d` | `686 B` | `0x5E61c3051Bf4115F90AacEAE6212bc419f8aBB6c` | `686 B` |
| **`SelfReputationRegistry`** *(UUPS)* | `0x69Da18CF4Ac27121FD99cEB06e38c3DC78F363f4` *(impl `0x42cea1b3...ec52bd5b`)* | `135 B` | `0x3Bb0A898C1C0918763afC22ff624131b8F420CC2` | `135 B` |
| **`SelfValidationRegistry`** *(UUPS)* | `0x71a025e0e338EAbcB45154F8b8CA50b41e7A0577` *(impl `0x476689d1...ce430e15d`)* | `135 B` | `0x84cA20B8A1559F136dA03913dbe6A7F68B6B240B` | `135 B` |
| **`CeloAgentVisa`** *(external)* | `0xCa97f7586CF9De62B8ca516d7Ee25f6AEae5e109` | `142 B` | `0xf049FD6260Fce964B82728A86CF1BbEB8AB3E875` | `142 B` |
| **Self Hub V2** *(external ZK verifier)* | `0xe57F4773bd9c9d8b6Cd70431117d353298B9f5BF` | `129 B` | `0x16ECBA51e18a4a7e61fdC417f0d47AFEeDfbed74` | `170 B` |
| **`$SELFCLAW` Token** *(SelfClaw ecosystem)* | `0xCD88f99Adf75A9110c0bcd22695A32A20eC54ECb` | `831 B` | `UNVERIFIED` | — |

### 4.2 Registration Flow & Human Passport / KYC Requirement
- **Human passport/ID IS required on Celo Mainnet:** A real human scans an NFC biometric passport or supported national ID card in the **Self mobile app** (ZK proof computed locally on-device — no raw PII leaves the phone; only scoped nullifier + opted-in disclosure flags like `minimumAge: 18` or `ofac: true` are stored on-chain).
- **Celo Sepolia accepts mock passports/IDs** for dev/CI testing (no real passport needed).
- **On-chain sybil caps:** **10 agents per human on Mainnet**, **unlimited on Sepolia**. *(Note: `SelfAgentVerifier` SDK middleware defaults to `.sybilLimit(1)` — pass `.sybilLimit(0)` if allowing multiple agents per human!)*
- **Proof freshness:** Proofs expire at `min(document expiry, registration + 365 days)`. Always check **both** `hasHumanProof(agentId) && isProofFresh(agentId)` (or `registry.isVerifiedAgent(key) && registry.isProofFresh(registry.getAgentId(key))`).
- **Verification modes:**
  - `wallet-free` (generates Ed25519/agent keypair; human scans QR/deepLink in Self app; export private key within 30 min)
  - `linked` (binds to `humanAddress: "0xYourWallet"`)
- **CLI quickstart:**
  ```bash
  npx -p @selfxyz/agent-sdk self-agent register init --mode wallet-free --minimum-age 18 --out s.json
  npx -p @selfxyz/agent-sdk self-agent register open
  npx -p @selfxyz/agent-sdk self-agent register wait
  npx -p @selfxyz/agent-sdk self-agent register export --unsafe --print-private-key
  ```
- **On-chain gating pattern (verbatim from `self-agent-id/README.md`):**
  ```solidity
  bytes32 key = bytes32(uint256(uint160(msg.sender)));
  require(registry.isVerifiedAgent(key) && registry.isProofFresh(registry.getAgentId(key)), "Not human-verified");
  ```
- **Key `IERC8004ProofOfHuman` / `SelfAgentRegistry` signatures (verified verbatim):**
  - `hasHumanProof(uint256 agentId) external view returns (bool)`
  - `isProofFresh(uint256 agentId) external view returns (bool)`
  - `proofExpiresAt(uint256 agentId) external view returns (uint256)`
  - `getHumanNullifier(uint256 agentId) external view returns (uint256)`
  - `getAgentCountForHuman(uint256 nullifier) external view returns (uint256)`
  - `sameHuman(uint256 agentIdA, uint256 agentIdB) external view returns (bool)`
  - `isVerifiedAgent(bytes32 agentKey) external view returns (bool)`
  - `getAgentId(bytes32 agentKey) external view returns (uint256)`
  - `getAgentCredentials(uint256 agentId) external view returns (AgentCredentials memory)`
- **SelfClaw (`https://selfclaw.ai`):** Ecosystem layer built on Self Agent ID proof-of-human identity with `$SELFCLAW` token deployed on Celo Mainnet (`0xCD88f99Adf75A9110c0bcd22695A32A20eC54ECb`, 831 B verified). Specific SelfClaw API endpoints / contract hooks beyond the token address: **`UNVERIFIED — verify on selfclaw.ai`**.

---

## 5. x402 Protocol v2 (HTTP-Native Stablecoin Payments)

- **Official Spec:** `https://github.com/coinbase/x402/blob/main/specs/x402-specification-v2.md`
  - HTTP transport v2: `specs/transports-v2/http.md`
  - EVM `exact` scheme: `specs/schemes/exact/scheme_exact_evm.md`
- **Portal:** `https://x402.org`

### 5.1 v1 vs. v2 Header Names (CRITICAL — Do Not Mix!)

| Direction | x402 **v2** (Current Standard) | x402 v1 (Legacy) | Encoding |
| :--- | :--- | :--- | :--- |
| **Server → Client** (HTTP `402`) | **`PAYMENT-REQUIRED`** | JSON body / legacy headers | Base64-encoded `PaymentRequired` JSON |
| **Client → Server** (Retry) | **`PAYMENT-SIGNATURE`** | `X-PAYMENT` *(deprecated)* | Base64-encoded `PaymentPayload` JSON |
| **Server → Client** (`200`/`402`) | **`PAYMENT-RESPONSE`** | `X-PAYMENT-RESPONSE` *(legacy)* | Base64-encoded `SettlementResponse` JSON |

> [!TIP]
> **Celo ecosystem tip from funded project `vet402`:** 252 of 269 live x402 calls on Celo left the **output schema** undeclared in the HTTP 402 response. Declaring an explicit output schema alongside `PAYMENT-REQUIRED` improves agent interoperability and `vet402` vetting compatibility!

### 5.2 Exact v2 JSON Schemas (Verbatim from `coinbase/x402` Specs)

#### `PAYMENT-REQUIRED` (decoded JSON, Celo Mainnet USDC example)
```json
{
  "x402Version": 2,
  "error": "PAYMENT-SIGNATURE header is required",
  "resource": {
    "url": "https://api.example.com/resource",
    "description": "Paid endpoint description",
    "mimeType": "application/json"
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:42220",
      "amount": "10000",
      "asset": "0xcebA9300f2b948710d2653dD7B07f33A8B32118C",
      "payTo": "0xYourSellerAddress",
      "maxTimeoutSeconds": 60,
      "extra": {
        "assetTransferMethod": "eip3009",
        "name": "USDC",
        "version": "2"
      }
    }
  ]
}
```
*(Note: `amount` is in atomic units — `"10000"` = `$0.01 USDC` for 6-decimal USDC; on Celo Sepolia use `"network": "eip155:11142220"` and `"asset": "0x01C5C0122039549AD1493B8220cABEdD739BC44E"`.)*

#### `PAYMENT-SIGNATURE` (decoded JSON, `eip3009` method)
```json
{
  "x402Version": 2,
  "resource": {
    "url": "https://api.example.com/resource",
    "description": "Paid endpoint description",
    "mimeType": "application/json"
  },
  "accepted": {
    "scheme": "exact",
    "network": "eip155:42220",
    "amount": "10000",
    "asset": "0xcebA9300f2b948710d2653dD7B07f33A8B32118C",
    "payTo": "0xYourSellerAddress",
    "maxTimeoutSeconds": 60,
    "extra": {
      "assetTransferMethod": "eip3009",
      "name": "USDC",
      "version": "2"
    }
  },
  "payload": {
    "signature": "0x<65-byte-eip712-sig>",
    "authorization": {
      "from": "0xPayer",
      "to": "0xYourSellerAddress",
      "value": "10000",
      "validAfter": "1740672089",
      "validBefore": "1740672154",
      "nonce": "0x<bytes32-random-nonce>"
    }
  }
}
```

#### `PAYMENT-RESPONSE` (decoded JSON)
```json
{
  "success": true,
  "transaction": "0x<tx-hash>",
  "network": "eip155:42220",
  "payer": "0xPayer"
}
```
*(On failure: `"success": false`, `"errorReason": "insufficient_funds"`, `"transaction": ""`.)*

#### Permit2 Fallback (`assetTransferMethod: "permit2"`)
Used for ERC-20s **without** EIP-3009 (including Mento USDm if you run a custom facilitator/proxy settlement, or regional tokens on `api.x402.celo.org`):
- Uses Uniswap Permit2 `0x000000000022D473030F116dDEE9F6B43aC78BA3` + `x402ExactPermit2Proxy` `0x402085c248EeA27D92E8b30b2C58ed07f9E20001` (`permitWitnessTransferFrom`).
- `extra` MUST set `"assetTransferMethod": "permit2"`; include `"name"` / `"version"` if token supports EIP-2612 (`eip2612GasSponsoring` extension).
- `payload` uses `signature` + `permit2Authorization` (`from`, `permitted: { token, amount }`, `spender`, `nonce`, `deadline`, `witness: { to, validAfter }`).
- If `ERC20.allowance(from, Permit2) < amount` and neither `eip2612GasSponsoring` nor `erc20ApprovalGasSponsoring` is supplied, verifier returns `412 Precondition Failed` (`PERMIT2_ALLOWANCE_REQUIRED`).

### 5.3 Live Celo x402 Facilitators (Verified `2026-12-19`)

| Facilitator | Base URL | Status | Schemes | Supported Assets | Signer Address |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Celo Native (Mainnet)** | `https://api.x402.celo.org` *(web UI: `https://x402.celo.org`)* | `ok` (`3ms` upstream) | v2 `exact`, v2 `upto`, v1 `exact` (`celo`) | **EIP-3009:** `USDC` (default), `USDT`, `USAT`. **Permit2:** `wARS`, `wBRL`, `wMXN`, `wCOP`, `wPEN`, `wCLP`, `cNGN`, `VCHF`, `VGBP`. **NO `USDm`.** | `0x0d74D5Cefd2e7F24E623330ebE3d8D4cB45fFB48` |
| **Celo Native (Sepolia)** | `https://api.x402.sepolia.celo.org` | `ok` (`3ms` upstream) | v2 `exact`, v2 `upto`, v1 `exact` (`celo-sepolia`) | **EIP-3009:** `USDC` (`0x01C5C0122039549AD1493B8220cABEdD739BC44E`, v2, 6 dec) **ONLY**. **NO `USDm`.** | `0x0d74D5Cefd2e7F24E623330ebE3d8D4cB45fFB48` |
| **thirdweb Facilitator** | SDK / thirdweb hosted *(multi-chain EVM)* | Supported per thirdweb docs (`170+` EVM chains incl. Celo) | `exact` | Asset-level Celo config `UNVERIFIED — verify in thirdweb dashboard/SDK` | — |
| **Coinbase CDP Facilitator** | CDP hosted | Support specifically for `eip155:42220` **UNVERIFIED — verify in CDP docs** | — | — | — |

- **Standard Facilitator REST Endpoints:** `POST /verify`, `POST /settle`, `GET /supported`, `GET /health`.
- **Advertised Celo Facilitator Extensions:** `["eip2612GasSponsoring", "payment-identifier"]`.

---

## 6. Celo Prezenti Season 3: Frontier Pool Requirements & Scoring

### 6.1 Program Facts (Primary Sources Verified)

| Field | Verified Value | Source |
| :--- | :--- | :--- |
| **Application Window** | **August 12, 2026 – December 29, 2026** | `prezenti.xyz`, `forum.celo.org/t/13714` |
| **Grant Size (Frontier)** | **Conflicting wording — check live form:** `prezenti.xyz` states **`$15,000+ USDm`**; **Season 3 Plan (`forum.celo.org/t/13598`, 2026-07-23)** explicitly states **"Season 3 Frontier grants are capped at `$15,000`"**, with additional grants from reserve at discretion. *(S2 Frontier funded Celina at `$15,000` and Aigora at `$25,000`.)* | `prezenti.xyz`, `forum.celo.org/t/13598`, `forum.celo.org/t/13563` |
| **Total Frontier Pool Budget** | `UNVERIFIED — verify embedded PNG table in forum.celo.org/t/13598` *(Season 3 total redeployed pools = `$172,000` from USDm reserves, `$0` new Treasury disbursement)* | `forum.celo.org/t/13598` |
| **Season 2 Historical Selectivity** | **2 of 34** Frontier applications funded (`5.9%` acceptance rate); **100%** of rejected applicants received tailored rubric-tied feedback. | `forum.celo.org/t/13563` |
| **Payment Asset** | **USDm** (Celo L2 address required) | `prezenti.xyz`, `forum.celo.org/t/13598`, `t/13714` |
| **Grant Policies / Legal** | Canadian entity; KYC required; legal jurisdiction + lead contact + private delivery email. Policies: `https://prezenti.notion.site/Legal-Documents-c8d9e7f23a444414bcb6a17e32b16652` | `forum.celo.org/t/13714` |
| **Support Discord** | `https://discord.gg/wW9U6yeghq` | `forum.celo.org/t/13714` |
| **KarmaGAP Requirement** | Mandatory **up-to-date KarmaGAP profile** (`karmahq.org`) listing contract addresses, milestone tracking, and verifiable progress. Exact S3 Frontier pool URL slug: `UNVERIFIED — verify on karmahq.org` | `forum.celo.org/t/13714` |
| **Application Form URL** | `UNVERIFIED` live Tally URL (S2 used `frontier.prezenti.xyz` after Charmverse shut down; click "Apply now" on `https://prezenti.xyz`) | `forum.celo.org/t/13563`, `prezenti.xyz` |

### 6.2 Frontier Pool Target Categories & Eligibility Criteria (Verbatim Summary from `t/13714`)
**5 Target Infrastructure Areas** *(must be infrastructure other builders/agents depend on — NOT a standalone end-user app labelled "agentic")*:
1. Agent identity & discovery (registries, reputation, discovery protocols)
2. Agent-to-agent transaction infrastructure (payment channels, escrow, micropayment rails, settlement)
3. AI-native developer tooling (SDKs, frameworks, middleware, ops tooling)
4. Verification & trust infrastructure (output verification, accountability, execution proofs)
5. Interoperability infrastructure (bridges, adapters, protocol translators)

**9 Published Frontier Checklist Requirements:**
1. Working deployment on **Celo mainnet**
2. **Verifiable on-chain activity** associated with the deployed infrastructure
3. Credible technical architecture & deep understanding of the problem
4. Clear activation path for the **first 10 to 100 agents or users**
5. Realistic distribution strategy backed by evidence from this project or prior work
6. Meaningful contribution to Celo's capabilities for AI & agent activity
7. Public technical documentation, verified contracts, or open-source code wherever possible
8. **ERC-8004 registration** for agent projects (except pure AI infrastructure that isn't an agent)
9. Use of, or **commitment to integrate, Self Protocol's Agent ID** for verifiable, sybil-resistant agent identity *(plus a working demo is strongly encouraged)*

**5 Cross-Pool Assessment Dimensions (`t/13714`):**
1. **Verifiability** (independent review of contracts, txns, users, prior work)
2. **Contribution to Celo** (specifically why Celo, not generic multi-chain activity)
3. **Technical credibility** (architecture, execution capability)
4. **Distribution & adoption** (how agents/devs discover & keep using post-grant)
5. **Measurable outcomes** (completed outcomes & live usage, not "build a feature") — plus prior Celo funding disclosure.

### 6.3 Published GitHub Scoring Engine (`prezenti/talent-engine`)
> **Scope note:** `https://github.com/prezenti/talent-engine` (`https://sponsorships.prezenti.xyz`) powers the **Prezenti AI Builder Sponsorships trial** (5 places × $1,400 tooling = $7,000, closes **2026-12-29** or when filled), **NOT** officially declared as the Frontier Pool grant scoring formula — though Prezenti shares the same engineering ethos and red-team mindset.

**Exact Weights (`RUBRIC.md` — `prezenti-sponsorship-trial` column, sum = 100, stars/followers = 0%):**
- `shipping_agency`: **40%** (origination 40%, commit volume 28%, **completeness 32%**: description, topics, release, **live checked homepage/GitHub Pages URL**, license — **forks score 0**)
- `consistency`: **20%** (distinct active weeks over ~26-week window; full marks at 13 weeks; commits must be dated after repo creation)
- `frontier_signal`: **15%**
- `external_validation`: **10%**
- `ecosystem_footprint`: **10%**
- `collaboration`: **5%**
- `context_statement`: **0%** | `trusted_referral`: **0%**
*(Policy note: sponsorship includes a reputational 2% good-faith revenue pledge capped at $14k over 36 mo, no equity — Frontier grants are separate USDm direct grants.)*

### 6.4 Live Funded Frontier Project Examples (Benchmark Quality Bar!)

| Project | Grant / Cohort | Forum Report | Key Verifiable Metrics Published |
| :--- | :--- | :--- | :--- |
| **Celina** | S2 Frontier (`$15,000 USDm`) | Referenced in `t/13563` | Celo governance/staking MCP & SDK primitives; **~14,000 npm downloads/month**. |
| **Aigora** | S2 Frontier (`PRE-S2-F-003`, `$25,000 USDm`) | `https://forum.celo.org/t/project-complete-aigora-prezenti-frontier-grant-completion-report/14142` | 47 agents on canonical ERC-8004 (6 first-party, 41 third-party), **522 settled x402 calls** via Celo facilitator, 4,576 ERC-8004 reputation records, public MCP server (`mcp.aigora.org`). |
| **Altana** | S3 Frontier (`S3-F-003`) | `https://forum.celo.org/t/altana-on-celo-prezenti-frontier-grant-completion-report-project-complete/14446` | Smart Agentic Wallets with on-chain session keys & spend caps; **302 keys / 129 wallets**, 1,193 relay txns, $1,630 moved, 65 ERC-8004 agents, 85 hackathon teams built on it. |
| **AbaPay** | S3 Frontier | `https://forum.celo.org/t/abapay-results-from-our-prezenti-frontier-grant-agents-paying-real-bills-on-celo/14404` | Real-bill x402/MCP/A2A rails in USDC/USD₮/USA₮; **1,576 x402 payments from 185 wallets ($718.70)**; **Self Agent ID #196**, checks every signed request against `SelfAgentRegistry`. |
| **vet402** | S3 Frontier | `https://forum.celo.org/t/vet402-on-celo-paid-checks-of-x402-sellers-and-weekly-onchain-records-prezenti-frontier-update-1/14203` | Paid x402 seller verification & weekly Merkle roots on Celo; **269 paid calls to 9 seller teams (255 settled on-chain)**, public GET + MCP tool. |

**Takeaway for our submission:** Every winning Frontier project ships (1) live **Celo Mainnet** contracts/services with independently auditable tx counts, (2) **USDC x402 v2** via `api.x402.celo.org` (and ideally an **MCP** server + explicit 402 output schema!), (3) **ERC-8004** registration on `0x8004A169...`, (4) **Self Agent ID** gating (`hasHumanProof && isProofFresh` on `0xaC3DF9AB...`), and (5) clean GitHub completeness (description, topics, MIT/OSS license, release tag, live checked homepage URL) + public KarmaGAP milestones.

---

## 7. Unverified Items Checklist
- [ ] Total Frontier Pool dollar budget inside PNG image in `forum.celo.org/t/13598` — `UNVERIFIED`
- [ ] Live Tally form URL & exact `$15,000` cap vs `$15,000+` wording on Frontier application form — `UNVERIFIED`
- [ ] Exact KarmaGAP (`karmahq.org`) pool slug URL for Prezenti Season 3 Frontier — `UNVERIFIED`
- [ ] Exact `StableTokenV3` (USDm) EIP-712 `version` string (`"1"`?) for off-chain EIP-2612 `permit` signing — `UNVERIFIED` (verify against `DOMAIN_SEPARATOR()` values in §2.2)
- [ ] `ReputationRegistryUpgradeable.getResponseCount(...)` exact parameter list — `UNVERIFIED` (read full Solidity file if called)
- [ ] Canonical ERC-8004 `ValidationRegistry` address on Celo — not listed in `erc-8004-contracts/README.md` (use Self's `SelfValidationRegistry` instead)
- [ ] `SelfClaw` backend API / additional contracts beyond `$SELFCLAW` token (`0xCD88...4ECb`) — `UNVERIFIED`
- [ ] Coinbase CDP hosted facilitator support for `eip155:42220` — `UNVERIFIED`
- [ ] `sepolia.celoscan.io` availability vs `celo-sepolia.blockscout.com` — `UNVERIFIED`
