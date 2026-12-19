import { formatUnits, keccak256, parseUnits, stringToHex, type Hex } from 'viem';

export interface MeteredEndpointSpec {
  id: string;
  method: 'GET' | 'POST';
  pathPattern: string;
  resourcePrefix: string;
  title: string;
  description: string;
  priceUsdm: string;
  priceWei: bigint;
  priceUsdcAtomic: string;
  priceUsdcFormatted: string;
  tags: string[];
  outputSchema: Record<string, unknown>;
  sampleBody?: Record<string, unknown>;
  samplePath?: string;
}

export const METERED_ENDPOINTS: MeteredEndpointSpec[] = [
  {
    id: 'agent-quote',
    method: 'GET',
    pathPattern: '/api/x402/agent-quote',
    resourcePrefix: 'GET:/api/x402/agent-quote',
    title: 'Metered Pricing & Gas Quote',
    description:
      'Returns machine-readable USDm & USDC pricing, EIP-712 domain parameters, and live Celo execution metadata for downstream autonomous agents budgeting tool calls.',
    priceUsdm: '0.005',
    priceWei: parseUnits('0.005', 18),
    priceUsdcAtomic: '5000',
    priceUsdcFormatted: '0.005 USDC',
    tags: ['pricing', 'budgeting', 'x402-v2', 'a2a'],
    outputSchema: {
      type: 'object',
      required: ['endpoint', 'mode', 'network', 'chainId', 'usdmAddress', 'usdcAddress', 'catalog', 'quotedAt'],
      properties: {
        endpoint: { type: 'string' },
        mode: { type: 'string', enum: ['LOCAL_SANDBOX', 'LIVE_ONCHAIN'] },
        network: { type: 'string' },
        chainId: { type: 'integer' },
        usdmAddress: { type: 'string' },
        usdcAddress: { type: 'string' },
        settlementContract: { type: 'string' },
        latestBlock: { type: ['string', 'null'] },
        gasPriceGwei: { type: ['string', 'null'] },
        catalog: { type: 'array' },
        quotedAt: { type: 'string', format: 'date-time' },
      },
    },
    samplePath: '/api/x402/agent-quote',
  },
  {
    id: 'risk-score',
    method: 'POST',
    pathPattern: '/api/x402/risk-score',
    resourcePrefix: 'POST:/api/x402/risk-score',
    title: 'Agent Counterparty Risk Score',
    description:
      'Evaluates an ERC-8004 counterparty agent using registration posture, Self Agent ID freshness, replay hygiene, and requested USDm exposure before committing an escrow or voucher.',
    priceUsdm: '0.02',
    priceWei: parseUnits('0.02', 18),
    priceUsdcAtomic: '20000',
    priceUsdcFormatted: '0.02 USDC',
    tags: ['risk', 'trust', 'erc-8004', 'escrow'],
    outputSchema: {
      type: 'object',
      required: ['agentId', 'riskScore', 'trustTier', 'recommendedRail', 'lookupSource', 'signals', 'computedAt'],
      properties: {
        agentId: { type: 'string' },
        counterpartyAddress: { type: ['string', 'null'] },
        requestedUsdm: { type: 'string' },
        riskScore: { type: 'integer', minimum: 0, maximum: 100 },
        trustTier: { type: 'string', enum: ['LOW_RISK', 'MEDIUM_RISK', 'HIGH_RISK'] },
        recommendedRail: { type: 'string', enum: ['DIRECT_X402_VOUCHER', 'ESCROW_WITH_RECEIPT'] },
        lookupSource: { type: 'string', enum: ['CELO_RPC_LIVE', 'LOCAL_SANDBOX_FALLBACK'] },
        signals: { type: 'array' },
        computedAt: { type: 'string', format: 'date-time' },
      },
    },
    samplePath: '/api/x402/risk-score',
    sampleBody: {
      agentId: '1',
      counterpartyAddress: '0x000000000000000000000000000000000000dEaD',
      requestedUsdm: '2.50',
      requireSelfId: true,
    },
  },
  {
    id: 'trust-bundle',
    method: 'GET',
    pathPattern: '/api/x402/trust-bundle/:agentId',
    resourcePrefix: 'GET:/api/x402/trust-bundle/',
    title: 'ERC-8004 Trust & Verification Bundle',
    description:
      'Aggregates identity registry ownership, token URI metadata, Self Protocol Agent ID proof freshness state, and a deterministic bundle digest for policy engines and agent routers.',
    priceUsdm: '0.01',
    priceWei: parseUnits('0.01', 18),
    priceUsdcAtomic: '10000',
    priceUsdcFormatted: '0.01 USDC',
    tags: ['identity', 'self-protocol', 'attestation', 'erc-8004'],
    outputSchema: {
      type: 'object',
      required: ['bundleDigest', 'agent', 'resourceHash', 'selfProtocolStatus', 'generatedAt'],
      properties: {
        bundleDigest: { type: 'string', pattern: '^0x[0-9a-f]{64}$' },
        agent: { type: 'object' },
        resourceHash: { type: 'string', pattern: '^0x[0-9a-f]{64}$' },
        selfProtocolStatus: { type: 'string' },
        generatedAt: { type: 'string', format: 'date-time' },
      },
    },
    samplePath: '/api/x402/trust-bundle/1',
  },
];

export function matchMeteredEndpoint(
  method: string,
  pathname: string,
): { spec: MeteredEndpointSpec; resourceKey: string; agentIdParam?: string } | null {
  const upperMethod = method.toUpperCase();
  if (upperMethod === 'GET' && pathname === '/api/x402/agent-quote') {
    return { spec: METERED_ENDPOINTS[0], resourceKey: 'GET:/api/x402/agent-quote' };
  }
  if (upperMethod === 'POST' && pathname === '/api/x402/risk-score') {
    return { spec: METERED_ENDPOINTS[1], resourceKey: 'POST:/api/x402/risk-score' };
  }
  const bundleMatch = pathname.match(/^\/api\/x402\/trust-bundle\/(\d+)$/);
  if (upperMethod === 'GET' && bundleMatch) {
    return {
      spec: METERED_ENDPOINTS[2],
      resourceKey: `GET:/api/x402/trust-bundle/${bundleMatch[1]}`,
      agentIdParam: bundleMatch[1],
    };
  }
  return null;
}

export function computeResourceHash(resourceKey: string): Hex {
  return keccak256(stringToHex(resourceKey));
}

export function listPublicEndpoints() {
  return METERED_ENDPOINTS.map((ep) => ({
    id: ep.id,
    method: ep.method,
    pathPattern: ep.pathPattern,
    samplePath: ep.samplePath ?? ep.pathPattern,
    sampleBody: ep.sampleBody ?? null,
    title: ep.title,
    description: ep.description,
    priceUsdm: ep.priceUsdm,
    priceWei: ep.priceWei.toString(),
    priceFormatted: `${formatUnits(ep.priceWei, 18)} USDm`,
    priceUsdcAtomic: ep.priceUsdcAtomic,
    priceUsdcFormatted: ep.priceUsdcFormatted,
    outputSchema: ep.outputSchema,
    tags: ep.tags,
  }));
}

export interface RiskScoreInput {
  agentId?: string | number;
  counterpartyAddress?: string;
  requestedUsdm?: string | number;
  requireSelfId?: boolean;
}

export function computeRiskAssessment(
  input: RiskScoreInput,
  context: {
    identityRegistered: boolean | null;
    selfVerified: boolean | null;
    onchainLookupSource: 'CELO_RPC_LIVE' | 'LOCAL_SANDBOX_FALLBACK';
  },
) {
  const requested = Number.parseFloat(String(input.requestedUsdm ?? '1'));
  const safeRequested = Number.isFinite(requested) && requested >= 0 ? requested : 1;
  const requireSelfId = Boolean(input.requireSelfId);

  let score = 55;
  const signals: Array<{ check: string; status: 'pass' | 'warn' | 'fail' | 'unknown'; detail: string }> = [];

  if (context.identityRegistered === true) {
    score += 20;
    signals.push({
      check: 'erc8004_identity_registered',
      status: 'pass',
      detail: 'Agent ID resolved in configured ERC-8004 IdentityRegistry.',
    });
  } else if (context.identityRegistered === false) {
    score -= 25;
    signals.push({
      check: 'erc8004_identity_registered',
      status: 'fail',
      detail: 'Agent ID not found in configured ERC-8004 IdentityRegistry.',
    });
  } else {
    signals.push({
      check: 'erc8004_identity_registered',
      status: 'unknown',
      detail: 'ERC-8004 live lookup unavailable in current mode (configure CELO_RPC_URL + ERC8004_IDENTITY_REGISTRY).',
    });
  }

  if (context.selfVerified === true) {
    score += 18;
    signals.push({
      check: 'self_agent_id_verified',
      status: 'pass',
      detail: 'Sybil-resistant Self Protocol Agent ID verified.',
    });
  } else if (context.selfVerified === false) {
    score -= requireSelfId ? 30 : 10;
    signals.push({
      check: 'self_agent_id_verified',
      status: requireSelfId ? 'fail' : 'warn',
      detail: requireSelfId
        ? 'Caller requires Self Agent ID, but counterparty is unverified.'
        : 'Self Agent ID not verified for this counterparty.',
    });
  } else {
    if (requireSelfId) score -= 10;
    signals.push({
      check: 'self_agent_id_verified',
      status: 'unknown',
      detail: 'Self Protocol verifier contract not configured or unreachable.',
    });
  }

  if (safeRequested <= 1) {
    score += 7;
    signals.push({
      check: 'exposure_tier',
      status: 'pass',
      detail: `Low micropayment exposure (${safeRequested} USDm): direct x402 voucher rail recommended.`,
    });
  } else if (safeRequested <= 25) {
    signals.push({
      check: 'exposure_tier',
      status: 'warn',
      detail: `Moderate exposure (${safeRequested} USDm): prefer Meter8004 escrow-with-receipt rail.`,
    });
  } else {
    score -= 12;
    signals.push({
      check: 'exposure_tier',
      status: 'warn',
      detail: `Elevated exposure (${safeRequested} USDm): require escrow challenge window + Self Agent ID.`,
    });
  }

  score = Math.max(0, Math.min(100, score));
  const recommendedRail =
    safeRequested <= 1 && (!requireSelfId || context.selfVerified === true)
      ? 'DIRECT_X402_VOUCHER'
      : 'ESCROW_WITH_RECEIPT';
  const tier = score >= 75 ? 'LOW_RISK' : score >= 45 ? 'MEDIUM_RISK' : 'HIGH_RISK';

  return {
    agentId: String(input.agentId ?? '0'),
    counterpartyAddress: input.counterpartyAddress ?? null,
    requestedUsdm: safeRequested.toFixed(4),
    riskScore: score,
    trustTier: tier,
    recommendedRail,
    lookupSource: context.onchainLookupSource,
    signals,
    computedAt: new Date().toISOString(),
  };
}
