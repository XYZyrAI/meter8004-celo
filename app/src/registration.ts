import { zeroAddress } from 'viem';
import type { AppConfig } from './config.js';

export interface AgentRegistrationCard {
  type: string;
  name: string;
  description: string;
  image?: string;
  services: Array<{
    name: string;
    endpoint: string;
    version?: string;
    description?: string;
  }>;
  x402Support: boolean;
  active: boolean;
  registrations: Array<{
    agentId: number;
    agentRegistry: string;
  }>;
  supportedTrust: string[];
  meter8004: {
    mode: string;
    chainId: number;
    network: string;
    usdmAddress: string;
    usdcAddress: string;
    x402FacilitatorUrl: string;
    permit2Address: string;
    settlementContract: string;
    selfAgentVerifier: string;
    pricingEndpoint: string;
    sourceRepo: string;
  };
}

export interface AgentCardOverrides {
  name?: string;
  description?: string;
  baseUrl?: string;
  agentId?: number;
  imageUrl?: string;
  websiteUrl?: string;
  includeMcp?: boolean;
  includeA2a?: boolean;
  supportedTrust?: string[];
}

export function buildAgentRegistrationCard(
  config: AppConfig,
  overrides: AgentCardOverrides = {},
): AgentRegistrationCard {
  const baseUrl = (overrides.baseUrl || config.publicBaseUrl).replace(/\/+$/, '');
  const agentId = overrides.agentId ?? Number(config.providerAgentId);
  const registryAddress =
    config.identityRegistry !== zeroAddress ? config.identityRegistry : '0x0000000000000000000000000000000000000000';

  const services: AgentRegistrationCard['services'] = [
    {
      name: 'web',
      endpoint: overrides.websiteUrl || config.agentWebsiteUrl || baseUrl,
    },
    {
      name: 'x402',
      endpoint: `${baseUrl}/api/x402/agent-quote`,
      version: '2.0',
      description: 'Metered HTTP 402 endpoints settled in USDm on Celo via Meter8004Settlement.',
    },
  ];

  if (overrides.includeMcp !== false) {
    services.push({
      name: 'MCP',
      endpoint: `${baseUrl}/mcp`,
      version: '2025-06-18',
      description: 'Stdio MCP server (npm run mcp) exposing quote, config, receipt verify, and agent card tools.',
    });
  }

  if (overrides.includeA2a !== false) {
    services.push({
      name: 'A2A',
      endpoint: `${baseUrl}/.well-known/agent-registration.json`,
      version: '0.3.0',
    });
  }

  const card: AgentRegistrationCard = {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: overrides.name || config.agentName,
    description: overrides.description || config.agentDescription,
    services,
    x402Support: true,
    active: true,
    registrations: [
      {
        agentId: Number.isFinite(agentId) && agentId >= 0 ? agentId : 0,
        agentRegistry: `${config.caip2Network}:${registryAddress}`,
      },
    ],
    supportedTrust: overrides.supportedTrust ?? ['reputation', 'crypto-economic'],
    meter8004: {
      mode: config.mode,
      chainId: config.chainId,
      network: config.caip2Network,
      usdmAddress: config.usdmAddress,
      usdcAddress: config.usdcAddress,
      x402FacilitatorUrl: config.x402FacilitatorUrl,
      permit2Address: config.permit2Address,
      settlementContract: config.settlementContract,
      selfAgentVerifier: config.selfAgentVerifier,
      pricingEndpoint: `${baseUrl}/api/endpoints`,
      sourceRepo: 'https://github.com/XYZyrAI/meter8004-celo',
    },
  };

  const image = overrides.imageUrl || config.agentImageUrl;
  if (image) {
    card.image = image;
  }

  return card;
}
