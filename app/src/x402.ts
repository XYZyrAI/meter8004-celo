import { randomBytes } from 'node:crypto';
import {
  formatUnits,
  keccak256,
  recoverTypedDataAddress,
  stringToHex,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import {
  getEffectivePayTo,
  getEffectiveSettlementContract,
  type AppConfig,
} from './config.js';
import { USDM_X402_RATIONALE } from './celo-constants.js';
import { computeResourceHash, type MeteredEndpointSpec } from './endpoints.js';

/**
 * EIP-712 PaymentVoucher typed data — verified bit-for-bit against
 * contracts/src/Meter8004Settlement.sol (`VOUCHER_TYPEHASH`).
 *
 * Exact Solidity type string:
 *   PaymentVoucher(address payer,address payTo,address token,uint256 clientAgentId,uint256 providerAgentId,bytes32 resourceHash,bytes32 requestId,uint256 amount,uint256 deadline)
 */
export const VOUCHER_PRIMARY_TYPE = 'PaymentVoucher' as const;

export const VOUCHER_TYPE_STRING =
  'PaymentVoucher(address payer,address payTo,address token,uint256 clientAgentId,uint256 providerAgentId,bytes32 resourceHash,bytes32 requestId,uint256 amount,uint256 deadline)' as const;

export const VOUCHER_TYPES = {
  PaymentVoucher: [
    { name: 'payer', type: 'address' },
    { name: 'payTo', type: 'address' },
    { name: 'token', type: 'address' },
    { name: 'clientAgentId', type: 'uint256' },
    { name: 'providerAgentId', type: 'uint256' },
    { name: 'resourceHash', type: 'bytes32' },
    { name: 'requestId', type: 'bytes32' },
    { name: 'amount', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
} as const;

export interface VoucherMessage {
  payer: Address;
  payTo: Address;
  token: Address;
  clientAgentId: bigint;
  providerAgentId: bigint;
  resourceHash: Hex;
  requestId: Hex;
  amount: bigint;
  deadline: bigint;
}

export interface VoucherMessageJson {
  payer: Address;
  payTo: Address;
  token: Address;
  clientAgentId: string;
  providerAgentId: string;
  resourceHash: Hex;
  requestId: Hex;
  amount: string;
  deadline: string;
}

export interface Eip712DomainJson {
  name: string;
  version: string;
  chainId: number;
  verifyingContract: Address;
}

export interface X402PaymentRequirement {
  scheme: 'meter8004-eip712-voucher';
  network: string;
  chainId: number;
  asset: Address;
  assetSymbol: 'USDm';
  assetDecimals: 18;
  amount: string;
  maxAmountRequired: string;
  amountFormatted: string;
  payTo: Address;
  settlementContract: Address;
  providerAgentId: string;
  resource: string;
  resourceHash: Hex;
  requestId: Hex;
  deadline: number;
  maxTimeoutSeconds: number;
  description: string;
  mimeType: 'application/json';
  extra: {
    mode: AppConfig['mode'];
    eip712Domain: Eip712DomainJson;
    primaryType: typeof VOUCHER_PRIMARY_TYPE;
    types: typeof VOUCHER_TYPES;
    voucherTemplate: VoucherMessageJson;
    usdmConfigured: boolean;
    settlementConfigured: boolean;
  };
}

export interface X402UsdcExactRequirement {
  scheme: 'exact';
  network: string;
  amount: string;
  asset: Address;
  payTo: Address;
  maxTimeoutSeconds: number;
  extra: {
    assetTransferMethod: 'eip3009';
    name: 'USDC';
    version: '2';
    decimals: 6;
    facilitatorUrl: string;
    note: string;
  };
}

export interface X402PaymentRequiredBody {
  x402Version: 2;
  error: string;
  mode: AppConfig['mode'];
  resource: {
    url: string;
    description: string;
    mimeType: string;
  };
  outputSchema: Record<string, unknown>;
  accepts: Array<X402PaymentRequirement | X402UsdcExactRequirement>;
  notes: {
    usdmVsUsdc: string;
    permit2Address: Address;
    x402ExactPermit2Proxy: Address;
  };
}

export interface X402PaymentPayload {
  x402Version: 2;
  scheme: 'meter8004-eip712-voucher';
  network: string;
  chainId: number;
  signature?: Hex;
  voucher?: VoucherMessageJson;
  txHash?: Hex;
  sandboxSignerTag?: string;
}

export interface SettlementReceipt {
  receiptId: Hex;
  mode: AppConfig['mode'];
  verified: boolean;
  simulated: boolean;
  status: 'settled_sandbox' | 'settled_onchain';
  payer: Address;
  payTo: Address;
  token: Address;
  amountWei: string;
  amountUsdm: string;
  resourceKey: string;
  resourceHash: Hex;
  requestId: Hex;
  clientAgentId: string;
  providerAgentId: string;
  chainId: number;
  settlementContract: Address;
  txHash: Hex | null;
  blockNumber: string | null;
  settledAt: string;
  note: string;
}

export interface PaymentVerificationFailure {
  ok: false;
  httpStatus: 402 | 409;
  code:
    | 'MISSING_PAYMENT_HEADER'
    | 'MALFORMED_PAYMENT_HEADER'
    | 'INVALID_SCHEME_OR_NETWORK'
    | 'EXPIRED_DEADLINE'
    | 'RESOURCE_MISMATCH'
    | 'AMOUNT_TOO_LOW'
    | 'PAYEE_MISMATCH'
    | 'TOKEN_MISMATCH'
    | 'REPLAY_NONCE'
    | 'INVALID_SIGNATURE'
    | 'MISSING_TX_HASH'
    | 'TX_NOT_FOUND_OR_FAILED'
    | 'TX_EVENT_MISMATCH';
  message: string;
}

export interface PaymentVerificationSuccess {
  ok: true;
  receipt: SettlementReceipt;
}

export type PaymentVerificationResult = PaymentVerificationSuccess | PaymentVerificationFailure;

export const X402_HEADERS = {
  paymentRequired: 'PAYMENT-REQUIRED',
  paymentSignature: 'PAYMENT-SIGNATURE',
  paymentResponse: 'PAYMENT-RESPONSE',
} as const;

export function encodeBase64Json(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
}

export function decodeBase64Json<T = unknown>(headerValue: string): T {
  const trimmed = headerValue.trim();
  const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
  return JSON.parse(decoded) as T;
}

export function generateRequestId(): Hex {
  return `0x${randomBytes(32).toString('hex')}` as Hex;
}

export function getEip712Domain(config: AppConfig): Eip712DomainJson {
  return {
    name: config.eip712Name,
    version: config.eip712Version,
    chainId: config.chainId,
    verifyingContract: getEffectiveSettlementContract(config),
  };
}

export function toVoucherMessageJson(voucher: VoucherMessage): VoucherMessageJson {
  return {
    payer: voucher.payer,
    payTo: voucher.payTo,
    token: voucher.token,
    clientAgentId: voucher.clientAgentId.toString(),
    providerAgentId: voucher.providerAgentId.toString(),
    resourceHash: voucher.resourceHash,
    requestId: voucher.requestId,
    amount: voucher.amount.toString(),
    deadline: voucher.deadline.toString(),
  };
}

export function parseVoucherMessageJson(raw: VoucherMessageJson): VoucherMessage {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Voucher object missing');
  }
  return {
    payer: raw.payer,
    payTo: raw.payTo,
    token: raw.token,
    clientAgentId: BigInt(raw.clientAgentId),
    providerAgentId: BigInt(raw.providerAgentId),
    resourceHash: raw.resourceHash,
    requestId: raw.requestId,
    amount: BigInt(raw.amount),
    deadline: BigInt(raw.deadline),
  };
}

export function buildPaymentRequiredResponse(
  config: AppConfig,
  spec: MeteredEndpointSpec,
  resourceKey: string,
  fullUrl: string,
  options?: { requestId?: Hex; deadline?: number; reason?: string },
): { body: X402PaymentRequiredBody; headerValue: string; requirement: X402PaymentRequirement } {
  const resourceHash = computeResourceHash(resourceKey);
  const requestId = options?.requestId ?? generateRequestId();
  const nowSec = Math.floor(Date.now() / 1000);
  const deadline = options?.deadline ?? nowSec + config.voucherTtlSeconds;
  const domain = getEip712Domain(config);
  const payTo = getEffectivePayTo(config);
  const token = config.usdmAddress;

  const voucherTemplate: VoucherMessageJson = {
    payer: zeroAddress,
    payTo,
    token,
    clientAgentId: config.clientDefaultAgentId.toString(),
    providerAgentId: config.providerAgentId.toString(),
    resourceHash,
    requestId,
    amount: spec.priceWei.toString(),
    deadline: String(deadline),
  };

  const requirement: X402PaymentRequirement = {
    scheme: 'meter8004-eip712-voucher',
    network: config.caip2Network,
    chainId: config.chainId,
    asset: token,
    assetSymbol: 'USDm',
    assetDecimals: 18,
    amount: spec.priceWei.toString(),
    maxAmountRequired: spec.priceWei.toString(),
    amountFormatted: `${formatUnits(spec.priceWei, 18)} USDm`,
    payTo,
    settlementContract: domain.verifyingContract,
    providerAgentId: config.providerAgentId.toString(),
    resource: fullUrl,
    resourceHash,
    requestId,
    deadline,
    maxTimeoutSeconds: config.voucherTtlSeconds,
    description: spec.description,
    mimeType: 'application/json',
    extra: {
      mode: config.mode,
      eip712Domain: domain,
      primaryType: VOUCHER_PRIMARY_TYPE,
      types: VOUCHER_TYPES,
      voucherTemplate,
      usdmConfigured: config.usdmAddress !== zeroAddress,
      settlementConfigured: config.settlementContract !== zeroAddress,
    },
  };

  const usdcExactRequirement: X402UsdcExactRequirement = {
    scheme: 'exact',
    network: config.caip2Network,
    amount: spec.priceUsdcAtomic,
    asset: config.usdcAddress,
    payTo,
    maxTimeoutSeconds: 60,
    extra: {
      assetTransferMethod: 'eip3009',
      name: 'USDC',
      version: '2',
      decimals: 6,
      facilitatorUrl: config.x402FacilitatorUrl,
      note: 'Native x402 v2 gasless EIP-3009 rail supported by api.x402.celo.org (USDm is NOT supported there).',
    },
  };

  const body: X402PaymentRequiredBody = {
    x402Version: 2,
    error:
      options?.reason ||
      'PAYMENT-SIGNATURE header is required (submit Meter8004 USDm EIP-712 voucher, settled txHash in LIVE_ONCHAIN mode, or native x402 v2 USDC EIP-3009 payload).',
    mode: config.mode,
    resource: {
      url: fullUrl,
      description: spec.description,
      mimeType: 'application/json',
    },
    outputSchema: spec.outputSchema,
    accepts: [requirement, usdcExactRequirement],
    notes: {
      usdmVsUsdc: USDM_X402_RATIONALE,
      permit2Address: config.permit2Address,
      x402ExactPermit2Proxy: config.x402ExactPermit2Proxy,
    },
  };

  return {
    body,
    headerValue: encodeBase64Json(body),
    requirement,
  };
}

export class NonceReplayStore {
  private readonly used = new Map<string, { receiptId: Hex; settledAt: number; expiresAt: number }>();
  private readonly receipts: SettlementReceipt[] = [];
  private readonly maxReceipts: number;

  constructor(maxReceipts = 100) {
    this.maxReceipts = maxReceipts;
  }

  /**
   * Replay key scoped per (chainId, verifyingContract, payer, requestId),
   * matching Meter8004Settlement.sol `usedRequestIds[payer][requestId]`.
   */
  private key(chainId: number, contract: Address, payer: Address, requestId: Hex): string {
    return `${chainId}:${contract.toLowerCase()}:${payer.toLowerCase()}:${requestId.toLowerCase()}`;
  }

  has(chainId: number, contract: Address, payer: Address, requestId: Hex): boolean {
    return this.used.has(this.key(chainId, contract, payer, requestId));
  }

  markUsed(
    chainId: number,
    contract: Address,
    payer: Address,
    requestId: Hex,
    receipt: SettlementReceipt,
    deadlineSec: number,
  ): boolean {
    const k = this.key(chainId, contract, payer, requestId);
    if (this.used.has(k)) {
      return false;
    }
    this.used.set(k, {
      receiptId: receipt.receiptId,
      settledAt: Date.now(),
      expiresAt: Math.max(deadlineSec * 1000, Date.now() + 24 * 60 * 60 * 1000),
    });
    this.receipts.unshift(receipt);
    if (this.receipts.length > this.maxReceipts) {
      this.receipts.length = this.maxReceipts;
    }
    return true;
  }

  listReceipts(limit = 25): SettlementReceipt[] {
    return this.receipts.slice(0, Math.max(1, limit));
  }

  stats() {
    return {
      trackedNonces: this.used.size,
      storedReceipts: this.receipts.length,
    };
  }
}

export function extractPaymentHeader(headers: Record<string, string | string[] | undefined>): {
  headerName: string;
  value: string;
} | null {
  const name = X402_HEADERS.paymentSignature.toLowerCase();
  const raw = headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value && value.trim()) {
    return { headerName: X402_HEADERS.paymentSignature, value: value.trim() };
  }
  return null;
}

export function computeReceiptId(params: {
  chainId: number;
  contract: Address;
  requestId: Hex;
  resourceHash: Hex;
  payer: Address;
  signatureOrTx: Hex;
}): Hex {
  return keccak256(
    stringToHex(
      `${params.chainId}:${params.contract.toLowerCase()}:${params.requestId.toLowerCase()}:${params.resourceHash.toLowerCase()}:${params.payer.toLowerCase()}:${params.signatureOrTx.toLowerCase()}`,
    ),
  );
}

export async function verifySandboxVoucherPayment(
  config: AppConfig,
  spec: MeteredEndpointSpec,
  resourceKey: string,
  payload: X402PaymentPayload,
  nonceStore: NonceReplayStore,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<PaymentVerificationResult> {
  if (payload.scheme !== 'meter8004-eip712-voucher' || payload.chainId !== config.chainId) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'INVALID_SCHEME_OR_NETWORK',
      message: `Expected scheme "meter8004-eip712-voucher" on chainId ${config.chainId}.`,
    };
  }

  if (!payload.voucher || !payload.signature) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'MALFORMED_PAYMENT_HEADER',
      message: 'Sandbox payment header must include both "voucher" and "signature".',
    };
  }

  let voucher: VoucherMessage;
  try {
    voucher = parseVoucherMessageJson(payload.voucher);
  } catch (err) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'MALFORMED_PAYMENT_HEADER',
      message: `Invalid voucher fields: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const expectedResourceHash = computeResourceHash(resourceKey);
  if (voucher.resourceHash.toLowerCase() !== expectedResourceHash.toLowerCase()) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'RESOURCE_MISMATCH',
      message: `Voucher resourceHash does not match ${resourceKey}.`,
    };
  }

  const expectedPayTo = getEffectivePayTo(config);
  if (voucher.payTo.toLowerCase() !== expectedPayTo.toLowerCase()) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'PAYEE_MISMATCH',
      message: `Voucher payTo (${voucher.payTo}) does not match configured receiver (${expectedPayTo}).`,
    };
  }

  if (voucher.token.toLowerCase() !== config.usdmAddress.toLowerCase()) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'TOKEN_MISMATCH',
      message: `Voucher token (${voucher.token}) does not match configured USDm (${config.usdmAddress}).`,
    };
  }

  if (voucher.amount < spec.priceWei) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'AMOUNT_TOO_LOW',
      message: `Voucher amount (${voucher.amount.toString()}) is below required ${spec.priceWei.toString()} wei.`,
    };
  }

  if (voucher.deadline < BigInt(nowSec)) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'EXPIRED_DEADLINE',
      message: `Voucher expired at unix ${voucher.deadline.toString()} (now: ${nowSec}).`,
    };
  }

  const domain = getEip712Domain(config);
  if (nonceStore.has(config.chainId, domain.verifyingContract, voucher.payer, voucher.requestId)) {
    return {
      ok: false,
      httpStatus: 409,
      code: 'REPLAY_NONCE',
      message: `Nonce/requestId ${voucher.requestId} was already consumed for payer ${voucher.payer}. Request a fresh 402 quote.`,
    };
  }

  let recovered: Address;
  try {
    recovered = await recoverTypedDataAddress({
      domain,
      types: VOUCHER_TYPES,
      primaryType: VOUCHER_PRIMARY_TYPE,
      message: voucher,
      signature: payload.signature,
    });
  } catch (err) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'INVALID_SIGNATURE',
      message: `Failed to recover EIP-712 signer: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (recovered.toLowerCase() !== voucher.payer.toLowerCase()) {
    return {
      ok: false,
      httpStatus: 402,
      code: 'INVALID_SIGNATURE',
      message: `Recovered signer (${recovered}) does not match voucher.payer (${voucher.payer}).`,
    };
  }

  const receiptId = computeReceiptId({
    chainId: config.chainId,
    contract: domain.verifyingContract,
    requestId: voucher.requestId,
    resourceHash: voucher.resourceHash,
    payer: recovered,
    signatureOrTx: payload.signature,
  });

  const receipt: SettlementReceipt = {
    receiptId,
    mode: 'LOCAL_SANDBOX',
    verified: true,
    simulated: true,
    status: 'settled_sandbox',
    payer: recovered,
    payTo: voucher.payTo,
    token: voucher.token,
    amountWei: voucher.amount.toString(),
    amountUsdm: formatUnits(voucher.amount, 18),
    resourceKey,
    resourceHash: voucher.resourceHash,
    requestId: voucher.requestId,
    clientAgentId: voucher.clientAgentId.toString(),
    providerAgentId: voucher.providerAgentId.toString(),
    chainId: config.chainId,
    settlementContract: domain.verifyingContract,
    txHash: null,
    blockNumber: null,
    settledAt: new Date().toISOString(),
    note: 'LOCAL_SANDBOX: Cryptographic EIP-712 signature verified off-chain with replay protection. NO mainnet USDm moved.',
  };

  const inserted = nonceStore.markUsed(
    config.chainId,
    domain.verifyingContract,
    recovered,
    voucher.requestId,
    receipt,
    Number(voucher.deadline),
  );
  if (!inserted) {
    return {
      ok: false,
      httpStatus: 409,
      code: 'REPLAY_NONCE',
      message: `Nonce/requestId ${voucher.requestId} was already consumed.`,
    };
  }

  return { ok: true, receipt };
}

/**
 * Ephemeral in-memory demo burner wallet generator for LOCAL_SANDBOX playground UX ONLY.
 * Generated fresh per process startup via viem's CSPRNG — NEVER hardcoded, NEVER funded, NEVER persisted.
 */
export function createEphemeralDemoSigner() {
  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);
  return {
    address: account.address,
    label: 'DEMO KEY — NOT REAL FUNDS (EPHEMERAL IN-MEMORY SANDBOX SIGNER)',
    async signVoucher(domain: Eip712DomainJson, voucher: VoucherMessage): Promise<Hex> {
      return account.signTypedData({
        domain,
        types: VOUCHER_TYPES,
        primaryType: VOUCHER_PRIMARY_TYPE,
        message: voucher,
      });
    },
  };
}

export async function verifyStandaloneVoucherSignature(params: {
  domain: Eip712DomainJson;
  voucher: VoucherMessageJson;
  signature: Hex;
}) {
  const parsed = parseVoucherMessageJson(params.voucher);
  const recovered = await recoverTypedDataAddress({
    domain: params.domain,
    types: VOUCHER_TYPES,
    primaryType: VOUCHER_PRIMARY_TYPE,
    message: parsed,
    signature: params.signature,
  });
  const matchesPayer = recovered.toLowerCase() === parsed.payer.toLowerCase();
  const expired = parsed.deadline < BigInt(Math.floor(Date.now() / 1000));
  return {
    valid: matchesPayer && !expired,
    matchesPayer,
    expired,
    recoveredSigner: recovered,
    declaredPayer: parsed.payer,
    domain: params.domain,
    requestId: parsed.requestId,
    resourceHash: parsed.resourceHash,
    amountUsdm: formatUnits(parsed.amount, 18),
  };
}
