import {
  createPublicClient,
  decodeEventLog,
  defineChain,
  formatUnits,
  http,
  pad,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
} from 'viem';
import { getEffectivePayTo, getEffectiveSettlementContract, type AppConfig } from './config.js';
import { computeResourceHash, type MeteredEndpointSpec } from './endpoints.js';
import {
  type NonceReplayStore,
  type PaymentVerificationResult,
  type SettlementReceipt,
} from './x402.js';

/**
 * Minimal ERC-8004 IdentityRegistry read ABI — will be cross-checked against
 * docs/CELO_SPECS.md and contracts/src/interfaces/IERC8004.sol.
 */
export const ERC8004_IDENTITY_ABI = [
  {
    type: 'function',
    name: 'ownerOf',
    stateMutability: 'view',
    inputs: [{ name: 'tokenId', type: 'uint256' }],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'tokenURI',
    stateMutability: 'view',
    inputs: [{ name: 'tokenId', type: 'uint256' }],
    outputs: [{ name: '', type: 'string' }],
  },
  {
    type: 'function',
    name: 'getAgentWallet',
    stateMutability: 'view',
    inputs: [{ name: 'agentId', type: 'uint256' }],
    outputs: [{ name: '', type: 'address' }],
  },
] as const;

export const SELF_VERIFIER_ABI = [
  {
    type: 'function',
    name: 'hasHumanProof',
    stateMutability: 'view',
    inputs: [{ name: 'agentId', type: 'uint256' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'isProofFresh',
    stateMutability: 'view',
    inputs: [{ name: 'agentId', type: 'uint256' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'proofExpiresAt',
    stateMutability: 'view',
    inputs: [{ name: 'agentId', type: 'uint256' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'isVerifiedAgent',
    stateMutability: 'view',
    inputs: [{ name: 'agentKey', type: 'bytes32' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'getAgentId',
    stateMutability: 'view',
    inputs: [{ name: 'agentKey', type: 'bytes32' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const;

/**
 * PaymentSettled event ABI — verified bit-for-bit against
 * contracts/src/Meter8004Settlement.sol.
 */
export const METER8004_SETTLEMENT_EVENTS_ABI = [
  {
    type: 'event',
    name: 'PaymentSettled',
    inputs: [
      { name: 'settlementId', type: 'bytes32', indexed: true },
      { name: 'requestId', type: 'bytes32', indexed: true },
      { name: 'payer', type: 'address', indexed: true },
      { name: 'payTo', type: 'address', indexed: false },
      { name: 'token', type: 'address', indexed: false },
      { name: 'clientAgentId', type: 'uint256', indexed: false },
      { name: 'providerAgentId', type: 'uint256', indexed: false },
      { name: 'resourceHash', type: 'bytes32', indexed: false },
      { name: 'grossAmount', type: 'uint256', indexed: false },
      { name: 'feeAmount', type: 'uint256', indexed: false },
      { name: 'netAmount', type: 'uint256', indexed: false },
    ],
  },
] as const;

export interface AgentLookupResult {
  agentId: string;
  source: 'CELO_RPC_LIVE' | 'LOCAL_SANDBOX_FALLBACK';
  registered: boolean | null;
  owner: Address | null;
  agentWallet: Address | null;
  tokenUri: string | null;
  selfHasHumanProof: boolean | null;
  selfProofFresh: boolean | null;
  selfProofExpiresAt: string | null;
  selfVerified: boolean | null;
  registryAddress: Address;
  selfVerifierAddress: Address;
  chainId: number;
  note: string;
  queriedAt: string;
}

export function createCeloPublicClient(config: AppConfig): PublicClient | null {
  if (!config.celoRpcUrl) return null;
  const chain = defineChain({
    id: config.chainId,
    name: config.networkName,
    nativeCurrency: { name: 'CELO', symbol: 'CELO', decimals: 18 },
    rpcUrls: {
      default: { http: [config.celoRpcUrl] },
    },
  });
  return createPublicClient({
    chain,
    transport: http(config.celoRpcUrl, { timeout: 8_000, retryCount: 1 }),
  });
}

export async function lookupAgentIdentity(
  config: AppConfig,
  client: PublicClient | null,
  agentIdStr: string,
): Promise<AgentLookupResult> {
  const queriedAt = new Date().toISOString();
  if (!client || config.identityRegistry === zeroAddress) {
    return {
      agentId: agentIdStr,
      source: 'LOCAL_SANDBOX_FALLBACK',
      registered: null,
      owner: null,
      agentWallet: null,
      tokenUri: null,
      selfHasHumanProof: null,
      selfProofFresh: null,
      selfProofExpiresAt: null,
      selfVerified: null,
      registryAddress: config.identityRegistry,
      selfVerifierAddress: config.selfAgentVerifier,
      chainId: config.chainId,
      note: 'Read-only fallback: set CELO_RPC_URL to query live ERC-8004 IdentityRegistry and SelfAgentRegistry state on Celo.',
      queriedAt,
    };
  }

  let agentId: bigint;
  try {
    agentId = BigInt(agentIdStr);
  } catch {
    return {
      agentId: agentIdStr,
      source: 'LOCAL_SANDBOX_FALLBACK',
      registered: false,
      owner: null,
      agentWallet: null,
      tokenUri: null,
      selfHasHumanProof: null,
      selfProofFresh: null,
      selfProofExpiresAt: null,
      selfVerified: null,
      registryAddress: config.identityRegistry,
      selfVerifierAddress: config.selfAgentVerifier,
      chainId: config.chainId,
      note: 'Invalid numeric agentId.',
      queriedAt,
    };
  }

  try {
    const owner = await client.readContract({
      address: config.identityRegistry,
      abi: ERC8004_IDENTITY_ABI,
      functionName: 'ownerOf',
      args: [agentId],
    });

    let tokenUri: string | null = null;
    try {
      tokenUri = await client.readContract({
        address: config.identityRegistry,
        abi: ERC8004_IDENTITY_ABI,
        functionName: 'tokenURI',
        args: [agentId],
      });
    } catch {
      tokenUri = null;
    }

    let agentWallet: Address | null = null;
    try {
      agentWallet = await client.readContract({
        address: config.identityRegistry,
        abi: ERC8004_IDENTITY_ABI,
        functionName: 'getAgentWallet',
        args: [agentId],
      });
    } catch {
      agentWallet = owner;
    }

    let selfHasHumanProof: boolean | null = null;
    let selfProofFresh: boolean | null = null;
    let selfProofExpiresAt: string | null = null;
    let selfVerified: boolean | null = null;
    const lookupWallet = agentWallet ?? owner;
    if (config.selfAgentVerifier !== zeroAddress && lookupWallet && lookupWallet !== zeroAddress) {
      try {
        // SelfAgentRegistry lives in a separate namespace from ERC-8004 IdentityRegistry.
        // Key by wallet: bytes32(uint256(uint160(wallet))) matching ISelfAgentVerifier.sol.
        const agentKey = pad(lookupWallet, { size: 32 });
        const isVer = await client.readContract({
          address: config.selfAgentVerifier,
          abi: SELF_VERIFIER_ABI,
          functionName: 'isVerifiedAgent',
          args: [agentKey],
        });
        if (!isVer) {
          selfHasHumanProof = false;
          selfProofFresh = false;
          selfVerified = false;
        } else {
          const selfAgentId = await client.readContract({
            address: config.selfAgentVerifier,
            abi: SELF_VERIFIER_ABI,
            functionName: 'getAgentId',
            args: [agentKey],
          });
          const [hasProof, isFresh] = await Promise.all([
            client.readContract({
              address: config.selfAgentVerifier,
              abi: SELF_VERIFIER_ABI,
              functionName: 'hasHumanProof',
              args: [selfAgentId],
            }),
            client.readContract({
              address: config.selfAgentVerifier,
              abi: SELF_VERIFIER_ABI,
              functionName: 'isProofFresh',
              args: [selfAgentId],
            }),
          ]);
          selfHasHumanProof = hasProof;
          selfProofFresh = isFresh;
          selfVerified = hasProof && isFresh;
          try {
            const exp = await client.readContract({
              address: config.selfAgentVerifier,
              abi: SELF_VERIFIER_ABI,
              functionName: 'proofExpiresAt',
              args: [selfAgentId],
            });
            selfProofExpiresAt = exp > 0n ? new Date(Number(exp) * 1000).toISOString() : null;
          } catch {
            selfProofExpiresAt = null;
          }
        }
      } catch {
        selfVerified = null;
      }
    }

    return {
      agentId: agentId.toString(),
      source: 'CELO_RPC_LIVE',
      registered: true,
      owner,
      agentWallet,
      tokenUri,
      selfHasHumanProof,
      selfProofFresh,
      selfProofExpiresAt,
      selfVerified,
      registryAddress: config.identityRegistry,
      selfVerifierAddress: config.selfAgentVerifier,
      chainId: config.chainId,
      note: 'Live read-only lookup from canonical ERC-8004 IdentityRegistry and SelfAgentRegistry (hasHumanProof && isProofFresh).',
      queriedAt,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const likelyNotMinted = /nonexistent|invalid token|owner query|revert/i.test(msg);
    return {
      agentId: agentId.toString(),
      source: 'CELO_RPC_LIVE',
      registered: likelyNotMinted ? false : null,
      owner: null,
      agentWallet: null,
      tokenUri: null,
      selfHasHumanProof: null,
      selfProofFresh: null,
      selfProofExpiresAt: null,
      selfVerified: null,
      registryAddress: config.identityRegistry,
      selfVerifierAddress: config.selfAgentVerifier,
      chainId: config.chainId,
      note: likelyNotMinted
        ? `Agent #${agentId.toString()} not minted in configured IdentityRegistry.`
        : `RPC lookup error (graceful fallback): ${msg.slice(0, 180)}`,
      queriedAt,
    };
  }
}

export async function verifyOnchainSettlementTx(
  config: AppConfig,
  client: PublicClient,
  spec: MeteredEndpointSpec,
  resourceKey: string,
  txHash: Hex,
  nonceStore: NonceReplayStore,
): Promise<PaymentVerificationResult> {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'MISSING_TX_HASH',
      message: 'LIVE_ONCHAIN mode requires a valid 32-byte settlement txHash.',
    };
  }

  let txReceipt;
  try {
    txReceipt = await client.getTransactionReceipt({ hash: txHash });
  } catch (err) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'TX_NOT_FOUND_OR_FAILED',
      message: `Transaction receipt unavailable on chainId ${config.chainId}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (txReceipt.status !== 'success') {
    return {
      ok: false,
      httpStatus: 402,
      code: 'TX_NOT_FOUND_OR_FAILED',
      message: `Settlement transaction ${txHash} reverted.`,
    };
  }

  const targetContract = getEffectiveSettlementContract(config).toLowerCase();
  const expectedResourceHash = computeResourceHash(resourceKey).toLowerCase();
  const expectedPayTo = getEffectivePayTo(config).toLowerCase();

  for (const log of txReceipt.logs) {
    if (log.address.toLowerCase() !== targetContract) continue;
    try {
      const decoded = decodeEventLog({
        abi: METER8004_SETTLEMENT_EVENTS_ABI,
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName !== 'PaymentSettled') continue;
      const args = decoded.args;
      if (args.resourceHash.toLowerCase() !== expectedResourceHash) continue;
      if (args.payTo.toLowerCase() !== expectedPayTo) continue;
      if (args.grossAmount < spec.priceWei) continue;

      if (nonceStore.has(config.chainId, getEffectiveSettlementContract(config), args.payer, args.requestId)) {
        return {
          ok: false,
          httpStatus: 409,
          code: 'REPLAY_NONCE',
          message: `On-chain settlement requestId ${args.requestId} for payer ${args.payer} was already redeemed.`,
        };
      }

      const receiptId = args.settlementId;

      const receipt: SettlementReceipt = {
        receiptId,
        mode: 'LIVE_ONCHAIN',
        verified: true,
        simulated: false,
        status: 'settled_onchain',
        payer: args.payer,
        payTo: args.payTo,
        token: args.token,
        amountWei: args.grossAmount.toString(),
        amountUsdm: formatUnits(args.grossAmount, 18),
        resourceKey,
        resourceHash: args.resourceHash,
        requestId: args.requestId,
        clientAgentId: args.clientAgentId.toString(),
        providerAgentId: args.providerAgentId.toString(),
        chainId: config.chainId,
        settlementContract: getEffectiveSettlementContract(config),
        txHash,
        blockNumber: txReceipt.blockNumber.toString(),
        settledAt: new Date().toISOString(),
        note: `Verified on-chain PaymentSettled event on chainId ${config.chainId} at block ${txReceipt.blockNumber.toString()}.`,
      };

      const inserted = nonceStore.markUsed(
        config.chainId,
        getEffectiveSettlementContract(config),
        args.payer,
        args.requestId,
        receipt,
        Math.floor(Date.now() / 1000) + 86_400,
      );
      if (!inserted) {
        return {
          ok: false,
          httpStatus: 409,
          code: 'REPLAY_NONCE',
          message: `On-chain settlement requestId ${args.requestId} was already redeemed.`,
        };
      }

      return { ok: true, receipt };
    } catch {
      // Ignore unrelated event logs from the same contract
    }
  }

  return {
    ok: false,
    httpStatus: 402,
    code: 'TX_EVENT_MISMATCH',
    message: 'No matching PaymentSettled event found in transaction for this resource, payTo, and minimum USDm amount.',
  };
}
