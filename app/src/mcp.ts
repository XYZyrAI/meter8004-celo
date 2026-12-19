import { createInterface } from 'node:readline';
import type { Hex } from 'viem';
import { getPublicConfig, loadConfig } from './config.js';
import { matchMeteredEndpoint } from './endpoints.js';
import { buildAgentRegistrationCard } from './registration.js';
import {
  buildPaymentRequiredResponse,
  getEip712Domain,
  verifyStandaloneVoucherSignature,
  type Eip712DomainJson,
  type VoucherMessageJson,
} from './x402.js';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const MCP_TOOLS = [
  {
    name: 'meter8004_get_config',
    description:
      'Return Meter8004 gateway public configuration: mode (LOCAL_SANDBOX vs LIVE_ONCHAIN), Celo chainId, USDm token, ERC-8004 registries, settlement contract, and x402 headers.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'meter8004_quote_endpoint',
    description:
      'Generate a live x402 HTTP 402 payment requirement quote (EIP-712 domain, typed data, amount in USDm/wei, nonce/requestId, deadline) for a metered Meter8004 endpoint.',
    inputSchema: {
      type: 'object',
      properties: {
        method: {
          type: 'string',
          enum: ['GET', 'POST'],
          description: 'HTTP method of the metered endpoint.',
        },
        path: {
          type: 'string',
          description:
            'Metered path such as /api/x402/agent-quote, /api/x402/risk-score, or /api/x402/trust-bundle/1.',
        },
        baseUrl: {
          type: 'string',
          description: 'Optional public gateway base URL override.',
        },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'meter8004_verify_receipt',
    description:
      'Cryptographically recover and verify an EIP-712 Meter8004Settlement voucher signature, checking payer match and deadline expiry.',
    inputSchema: {
      type: 'object',
      properties: {
        voucher: {
          type: 'object',
          description: 'Voucher message JSON matching Meter8004Settlement EIP-712 struct.',
        },
        signature: {
          type: 'string',
          description: '0x-prefixed hex EIP-712 signature.',
        },
        domain: {
          type: 'object',
          description: 'Optional EIP-712 domain override (defaults to active gateway config).',
        },
      },
      required: ['voucher', 'signature'],
      additionalProperties: false,
    },
  },
  {
    name: 'meter8004_build_agent_card',
    description:
      'Build an ERC-8004 registration JSON card (agentURI payload) advertising web, x402, MCP, and A2A endpoints for discovery on Celo.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        baseUrl: { type: 'string' },
        agentId: { type: 'number' },
        websiteUrl: { type: 'string' },
        imageUrl: { type: 'string' },
        includeMcp: { type: 'boolean' },
        includeA2a: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
] as const;

export async function handleMcpToolCall(
  name: string,
  args: Record<string, unknown> = {},
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  const config = loadConfig(env);

  try {
    if (name === 'meter8004_get_config') {
      return {
        content: [{ type: 'text', text: JSON.stringify(getPublicConfig(config), null, 2) }],
      };
    }

    if (name === 'meter8004_quote_endpoint') {
      const pathInput = String(args.path || '/api/x402/agent-quote');
      const inferredMethod =
        typeof args.method === 'string'
          ? args.method.toUpperCase()
          : pathInput.includes('risk-score')
            ? 'POST'
            : 'GET';
      const match = matchMeteredEndpoint(inferredMethod, pathInput);
      if (!match) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: `Unknown metered endpoint: ${inferredMethod} ${pathInput}`,
                validExamples: [
                  'GET /api/x402/agent-quote',
                  'POST /api/x402/risk-score',
                  'GET /api/x402/trust-bundle/1',
                ],
              }),
            },
          ],
        };
      }
      const baseUrl =
        typeof args.baseUrl === 'string' && args.baseUrl.trim()
          ? args.baseUrl.trim().replace(/\/+$/, '')
          : config.publicBaseUrl;
      const challenge = buildPaymentRequiredResponse(
        config,
        match.spec,
        match.resourceKey,
        `${baseUrl}${pathInput}`,
      );
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                httpStatus: 402,
                paymentRequiredHeaderName: 'PAYMENT-REQUIRED',
                paymentRequiredHeaderValue: challenge.headerValue,
                body: challenge.body,
              },
              null,
              2,
            ),
          },
        ],
      };
    }

    if (name === 'meter8004_verify_receipt') {
      if (!args.voucher || typeof args.signature !== 'string') {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Missing required arguments: voucher and signature.' }],
        };
      }
      const domain = (args.domain as Eip712DomainJson | undefined) ?? getEip712Domain(config);
      const verification = await verifyStandaloneVoucherSignature({
        domain,
        voucher: args.voucher as VoucherMessageJson,
        signature: args.signature as Hex,
      });
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ mode: config.mode, ...verification }, null, 2),
          },
        ],
      };
    }

    if (name === 'meter8004_build_agent_card') {
      const card = buildAgentRegistrationCard(config, {
        name: typeof args.name === 'string' ? args.name : undefined,
        description: typeof args.description === 'string' ? args.description : undefined,
        baseUrl: typeof args.baseUrl === 'string' ? args.baseUrl : undefined,
        agentId: typeof args.agentId === 'number' ? args.agentId : undefined,
        websiteUrl: typeof args.websiteUrl === 'string' ? args.websiteUrl : undefined,
        imageUrl: typeof args.imageUrl === 'string' ? args.imageUrl : undefined,
        includeMcp: typeof args.includeMcp === 'boolean' ? args.includeMcp : undefined,
        includeA2a: typeof args.includeA2a === 'boolean' ? args.includeA2a : undefined,
      });
      return {
        content: [{ type: 'text', text: JSON.stringify(card, null, 2) }],
      };
    }

    return {
      isError: true,
      content: [{ type: 'text', text: `Unknown MCP tool: ${name}` }],
    };
  } catch (err) {
    return {
      isError: true,
      content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
    };
  }
}

export async function handleMcpMessage(
  msg: JsonRpcRequest,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Record<string, unknown> | null> {
  const { id, method, params } = msg;

  // Notifications carry no id and expect no reply
  if (method === 'notifications/initialized' || (id === undefined && method.startsWith('notifications/'))) {
    return null;
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: id ?? null,
      result: {
        protocolVersion: '2025-06-18',
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: 'meter8004-mcp',
          version: '0.1.0',
        },
      },
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id: id ?? null, result: {} };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id: id ?? null,
      result: { tools: MCP_TOOLS },
    };
  }

  if (method === 'tools/call') {
    const toolName = String(params?.name ?? '');
    const toolArgs = (params?.arguments as Record<string, unknown> | undefined) ?? {};
    const result = await handleMcpToolCall(toolName, toolArgs, env);
    return {
      jsonrpc: '2.0',
      id: id ?? null,
      result,
    };
  }

  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: {
      code: -32601,
      message: `Method not found: ${method}`,
    },
  };
}

function startStdioServer() {
  const rl = createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: JsonRpcRequest;
    try {
      parsed = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        })}\n`,
      );
      return;
    }
    const response = await handleMcpMessage(parsed);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  });
}

// Run stdio transport when executed directly (bin or npm run mcp)
const invokedPath = process.argv[1] || '';
if (invokedPath.endsWith('mcp.js') || invokedPath.endsWith('mcp.ts')) {
  startStdioServer();
}
