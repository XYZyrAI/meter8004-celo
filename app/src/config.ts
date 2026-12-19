import { isAddress, zeroAddress, type Address } from 'viem';
import {
  CELO_ALFAJORES_CHAIN_ID,
  getCeloPreset,
  USDM_X402_RATIONALE,
  type CeloNetworkPreset,
} from './celo-constants.js';

export type RuntimeMode = 'LOCAL_SANDBOX' | 'LIVE_ONCHAIN';

export interface AppConfig {
  port: number;
  host: string;
  publicBaseUrl: string;
  requestedMode: RuntimeMode;
  mode: RuntimeMode;
  modeReason: string;
  allowSandboxSigner: boolean;
  chainId: number;
  networkName: string;
  caip2Network: string;
  preset: CeloNetworkPreset | null;
  celoRpcUrl: string | null;
  usdmAddress: Address;
  usdmDecimals: number;
  usdcAddress: Address;
  usdcDecimals: number;
  x402FacilitatorUrl: string;
  permit2Address: Address;
  x402ExactPermit2Proxy: Address;
  settlementContract: Address;
  identityRegistry: Address;
  reputationRegistry: Address;
  selfAgentVerifier: Address;
  payToAddress: Address;
  providerAgentId: bigint;
  clientDefaultAgentId: bigint;
  agentName: string;
  agentDescription: string;
  agentImageUrl: string;
  agentWebsiteUrl: string;
  voucherTtlSeconds: number;
  eip712Name: string;
  eip712Version: string;
}

export interface PublicConfig {
  service: string;
  version: string;
  mode: RuntimeMode;
  modeReason: string;
  isLiveMainnet: boolean;
  sandboxSignerEnabled: boolean;
  chainId: number;
  networkName: string;
  caip2Network: string;
  isTestnet: boolean;
  blockscoutUrl: string | null;
  rpcConfigured: boolean;
  x402FacilitatorUrl: string;
  usdmAddress: Address;
  usdmConfigured: boolean;
  usdmDecimals: number;
  usdmSymbol: string;
  usdmRationale: string;
  usdcAddress: Address;
  usdcDecimals: number;
  usdcSymbol: string;
  permit2Address: Address;
  x402ExactPermit2Proxy: Address;
  settlementContract: Address;
  settlementConfigured: boolean;
  identityRegistry: Address;
  identityRegistryConfigured: boolean;
  reputationRegistry: Address;
  reputationRegistryConfigured: boolean;
  selfAgentVerifier: Address;
  selfVerifierConfigured: boolean;
  payToAddress: Address;
  payToConfigured: boolean;
  providerAgentId: string;
  publicBaseUrl: string;
  eip712Domain: {
    name: string;
    version: string;
    chainId: number;
    verifyingContract: Address;
  };
  x402Protocol: {
    version: 2;
    paymentRequiredHeader: 'PAYMENT-REQUIRED';
    paymentSignatureHeader: 'PAYMENT-SIGNATURE';
    paymentResponseHeader: 'PAYMENT-RESPONSE';
    supportedSchemes: string[];
    declaresOutputSchema: true;
  };
  voucherTtlSeconds: number;
}

// Deterministic non-zero sandbox placeholders used ONLY when env vars are unset in LOCAL_SANDBOX mode
// so EIP-712 domain/type recovery tests work cleanly without ever claiming a live deployment.
export const SANDBOX_DEFAULT_SETTLEMENT: Address = '0x0000000000000000000000000000000000008004';
export const SANDBOX_DEFAULT_PAY_TO: Address = '0x000000000000000000000000000000000000dEaD';

export const EIP712_DOMAIN_NAME = 'Meter8004Settlement';
export const EIP712_DOMAIN_VERSION = '1';

function parseAddressOrDefault(raw: string | undefined, fallback: Address): Address {
  const value = raw?.trim();
  if (!value) return fallback;
  if (!isAddress(value)) {
    throw new Error(`Invalid Ethereum address in environment variable: "${value}"`);
  }
  return value;
}

function parsePort(raw: string | undefined, fallback: number): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(`Invalid port number: "${raw}"`);
  }
  return parsed;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid positive integer: "${raw}"`);
  }
  return parsed;
}

function parseBigIntNonNegative(raw: string | undefined, fallback: bigint): bigint {
  if (!raw || !raw.trim()) return fallback;
  try {
    const val = BigInt(raw.trim());
    if (val < 0n) throw new Error('negative');
    return val;
  } catch {
    throw new Error(`Invalid non-negative bigint: "${raw}"`);
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const port = parsePort(env.PORT, 8787);
  const host = env.HOST?.trim() || '127.0.0.1';
  const publicBaseUrl = (env.PUBLIC_BASE_URL?.trim() || `http://${host}:${port}`).replace(/\/+$/, '');
  const chainId = parsePositiveInt(env.CHAIN_ID, 42220);

  if (chainId === CELO_ALFAJORES_CHAIN_ID) {
    throw new Error(
      'Celo Alfajores (44787) is deprecated and retired. Use Celo Sepolia (11142220) or Celo Mainnet (42220).',
    );
  }

  const preset = getCeloPreset(chainId);
  const networkName = env.NETWORK_NAME?.trim() || preset?.name || `celo-${chainId}`;
  const caip2Network = env.CAIP2_NETWORK?.trim() || preset?.caip2 || `eip155:${chainId}`;
  const celoRpcUrl = env.CELO_RPC_URL?.trim() || null;

  const usdmAddress = parseAddressOrDefault(env.USDM_ADDRESS, preset?.usdmAddress ?? zeroAddress);
  const usdcAddress = parseAddressOrDefault(env.USDC_ADDRESS, preset?.usdcAddress ?? zeroAddress);
  const identityRegistry = parseAddressOrDefault(
    env.ERC8004_IDENTITY_REGISTRY,
    preset?.erc8004IdentityRegistry ?? zeroAddress,
  );
  const reputationRegistry = parseAddressOrDefault(
    env.ERC8004_REPUTATION_REGISTRY,
    preset?.erc8004ReputationRegistry ?? zeroAddress,
  );
  const selfAgentVerifier = parseAddressOrDefault(
    env.SELF_AGENT_VERIFIER,
    preset?.selfAgentRegistry ?? zeroAddress,
  );
  const settlementContract = parseAddressOrDefault(env.SETTLEMENT_CONTRACT, zeroAddress);
  const payToAddress = parseAddressOrDefault(env.PAY_TO_ADDRESS, zeroAddress);
  const x402FacilitatorUrl =
    env.X402_FACILITATOR_URL?.trim() || preset?.x402FacilitatorUrl || 'https://api.x402.celo.org';
  const permit2Address = preset?.permit2Address ?? '0x000000000022D473030F116dDEE9F6B43aC78BA3';
  const x402ExactPermit2Proxy =
    preset?.x402ExactPermit2Proxy ?? '0x402085c248EeA27D92E8b30b2C58ed07f9E20001';

  const requestedMode: RuntimeMode =
    env.MODE?.trim().toUpperCase() === 'LIVE_ONCHAIN' ? 'LIVE_ONCHAIN' : 'LOCAL_SANDBOX';

  let mode: RuntimeMode = 'LOCAL_SANDBOX';
  let modeReason =
    'Running in LOCAL_SANDBOX mode (off-chain EIP-712 verification only — no mainnet funds moved).';

  if (requestedMode === 'LIVE_ONCHAIN') {
    if (!celoRpcUrl || settlementContract === zeroAddress || usdmAddress === zeroAddress) {
      mode = 'LOCAL_SANDBOX';
      modeReason =
        'LIVE_ONCHAIN requested but CELO_RPC_URL, SETTLEMENT_CONTRACT, or USDM_ADDRESS is unset; downgraded honestly to LOCAL_SANDBOX.';
    } else {
      mode = 'LIVE_ONCHAIN';
      modeReason = `Verifying live PaymentSettled receipts on ${caip2Network} via configured RPC and Meter8004Settlement contract.`;
    }
  }

  const allowSandboxSigner =
    mode === 'LOCAL_SANDBOX' && env.ALLOW_SANDBOX_SIGNER?.trim().toLowerCase() !== 'false';

  return {
    port,
    host,
    publicBaseUrl,
    requestedMode,
    mode,
    modeReason,
    allowSandboxSigner,
    chainId,
    networkName,
    caip2Network,
    preset,
    celoRpcUrl,
    usdmAddress,
    usdmDecimals: 18,
    usdcAddress,
    usdcDecimals: 6,
    x402FacilitatorUrl,
    permit2Address,
    x402ExactPermit2Proxy,
    settlementContract,
    identityRegistry,
    reputationRegistry,
    selfAgentVerifier,
    payToAddress,
    providerAgentId: parseBigIntNonNegative(env.PROVIDER_AGENT_ID, 0n),
    clientDefaultAgentId: parseBigIntNonNegative(env.CLIENT_DEFAULT_AGENT_ID, 0n),
    agentName: env.AGENT_NAME?.trim() || 'Meter8004 Gateway',
    agentDescription:
      env.AGENT_DESCRIPTION?.trim() ||
      'USDm & USDC x402 v2 metered agent endpoints with ERC-8004 identity discovery, Self Agent ID freshness verification, and receipt-verified settlement on Celo.',
    agentImageUrl: env.AGENT_IMAGE_URL?.trim() || '',
    agentWebsiteUrl: env.AGENT_WEBSITE_URL?.trim() || 'https://github.com/XYZyrAI/meter8004-celo',
    voucherTtlSeconds: parsePositiveInt(env.VOUCHER_TTL_SECONDS, 300),
    eip712Name: EIP712_DOMAIN_NAME,
    eip712Version: EIP712_DOMAIN_VERSION,
  };
}

export function getEffectiveSettlementContract(config: AppConfig): Address {
  return config.settlementContract !== zeroAddress
    ? config.settlementContract
    : SANDBOX_DEFAULT_SETTLEMENT;
}

export function getEffectivePayTo(config: AppConfig): Address {
  return config.payToAddress !== zeroAddress ? config.payToAddress : SANDBOX_DEFAULT_PAY_TO;
}

export function getPublicConfig(config: AppConfig): PublicConfig {
  const effectiveSettlement = getEffectiveSettlementContract(config);
  return {
    service: 'meter8004-gateway',
    version: '0.1.0',
    mode: config.mode,
    modeReason: config.modeReason,
    isLiveMainnet: config.mode === 'LIVE_ONCHAIN' && config.chainId === 42220,
    sandboxSignerEnabled: config.allowSandboxSigner,
    chainId: config.chainId,
    networkName: config.networkName,
    caip2Network: config.caip2Network,
    isTestnet: config.preset?.isTestnet ?? false,
    blockscoutUrl: config.preset?.blockscoutUrl ?? null,
    rpcConfigured: Boolean(config.celoRpcUrl),
    x402FacilitatorUrl: config.x402FacilitatorUrl,
    usdmAddress: config.usdmAddress,
    usdmConfigured: config.usdmAddress !== zeroAddress,
    usdmDecimals: config.usdmDecimals,
    usdmSymbol: 'USDm',
    usdmRationale: USDM_X402_RATIONALE,
    usdcAddress: config.usdcAddress,
    usdcDecimals: config.usdcDecimals,
    usdcSymbol: 'USDC',
    permit2Address: config.permit2Address,
    x402ExactPermit2Proxy: config.x402ExactPermit2Proxy,
    settlementContract: config.settlementContract,
    settlementConfigured: config.settlementContract !== zeroAddress,
    identityRegistry: config.identityRegistry,
    identityRegistryConfigured: config.identityRegistry !== zeroAddress,
    reputationRegistry: config.reputationRegistry,
    reputationRegistryConfigured: config.reputationRegistry !== zeroAddress,
    selfAgentVerifier: config.selfAgentVerifier,
    selfVerifierConfigured: config.selfAgentVerifier !== zeroAddress,
    payToAddress: config.payToAddress,
    payToConfigured: config.payToAddress !== zeroAddress,
    providerAgentId: config.providerAgentId.toString(),
    publicBaseUrl: config.publicBaseUrl,
    eip712Domain: {
      name: config.eip712Name,
      version: config.eip712Version,
      chainId: config.chainId,
      verifyingContract: effectiveSettlement,
    },
    x402Protocol: {
      version: 2,
      paymentRequiredHeader: 'PAYMENT-REQUIRED',
      paymentSignatureHeader: 'PAYMENT-SIGNATURE',
      paymentResponseHeader: 'PAYMENT-RESPONSE',
      supportedSchemes: ['meter8004-eip712-voucher', 'exact'],
      declaresOutputSchema: true,
    },
    voucherTtlSeconds: config.voucherTtlSeconds,
  };
}
