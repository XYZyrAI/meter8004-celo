import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatUnits, keccak256, stringToHex, type Hex } from 'viem';
import {
  getEffectivePayTo,
  getEffectiveSettlementContract,
  getPublicConfig,
  loadConfig,
  type AppConfig,
} from './config.js';
import {
  createCeloPublicClient,
  lookupAgentIdentity,
  verifyOnchainSettlementTx,
} from './celo.js';
import {
  computeResourceHash,
  computeRiskAssessment,
  listPublicEndpoints,
  matchMeteredEndpoint,
  type RiskScoreInput,
} from './endpoints.js';
import { buildAgentRegistrationCard } from './registration.js';
import {
  buildPaymentRequiredResponse,
  createEphemeralDemoSigner,
  decodeBase64Json,
  encodeBase64Json,
  extractPaymentHeader,
  getEip712Domain,
  NonceReplayStore,
  parseVoucherMessageJson,
  toVoucherMessageJson,
  verifySandboxVoucherPayment,
  verifyStandaloneVoucherSignature,
  VOUCHER_PRIMARY_TYPE,
  VOUCHER_TYPES,
  X402_HEADERS,
  type VoucherMessage,
  type VoucherMessageJson,
  type X402PaymentPayload,
} from './x402.js';

const MAX_BODY_BYTES = 128 * 1024;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Works from both dist/src/server.js (../../public) and src/server.ts (../public)
function resolvePublicDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../public'),
    path.resolve(__dirname, '../public'),
    path.resolve(process.cwd(), 'public'),
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return candidates[0];
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function setCorsHeaders(res: ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, PAYMENT-SIGNATURE, Accept');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-Meter8004-Mode',
  );
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
) {
  setCorsHeaders(res);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.end(JSON.stringify(body, null, 2));
}

async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error('Request body exceeds 128KB limit.');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

function serveStaticFile(publicDir: string, pathname: string, res: ServerResponse): boolean {
  const cleanPath = pathname === '/' ? '/index.html' : pathname;
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(cleanPath);
  } catch {
    return false;
  }
  const resolved = path.resolve(publicDir, `.${decodedPath}`);
  const rootPrefix = publicDir.endsWith(path.sep) ? publicDir : `${publicDir}${path.sep}`;
  if (resolved !== publicDir && !resolved.startsWith(rootPrefix)) {
    return false;
  }
  if (!existsSync(resolved)) return false;
  const stat = statSync(resolved);
  if (!stat.isFile()) return false;

  const ext = path.extname(resolved).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
  res.setHeader('Cache-Control', ext === '.html' ? 'no-cache' : 'public, max-age=300');
  createReadStream(resolved).pipe(res);
  return true;
}

export interface Meter8004Handler {
  handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  config: AppConfig;
  nonceStore: NonceReplayStore;
  sandboxSignerAddress: string | null;
}

export interface Meter8004App {
  server: Server;
  config: AppConfig;
  nonceStore: NonceReplayStore;
  sandboxSignerAddress: string | null;
}

export function createMeter8004Handler(configOverride?: AppConfig): Meter8004Handler {
  const config = configOverride ?? loadConfig();
  const celoClient = createCeloPublicClient(config);
  const nonceStore = new NonceReplayStore(200);
  const publicDir = resolvePublicDir();
  const startedAt = new Date().toISOString();

  // Ephemeral CSPRNG key created in-memory only when LOCAL_SANDBOX signer is allowed.
  const demoSigner = config.allowSandboxSigner ? createEphemeralDemoSigner() : null;

  const handler = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const method = (req.method || 'GET').toUpperCase();
      if (method === 'OPTIONS') {
        setCorsHeaders(res);
        res.statusCode = 204;
        res.end();
        return;
      }

      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
      const hostHeader = forwardedHost || req.headers.host || `${config.host}:${config.port}`;
      const proto = forwardedProto || (forwardedHost ? 'https' : 'http');
      const baseOrigin = config.publicBaseUrl || `${proto}://${hostHeader}`;
      const url = new URL(req.url || '/', baseOrigin);
      const pathname = url.pathname;

      res.setHeader('X-Meter8004-Mode', config.mode);

      // 1. Health & Public Config
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          service: 'meter8004-gateway',
          version: '0.1.0',
          mode: config.mode,
          isLiveMainnet: config.mode === 'LIVE_ONCHAIN' && config.chainId === 42220,
          chainId: config.chainId,
          startedAt,
          now: new Date().toISOString(),
          replayStore: nonceStore.stats(),
        });
      }

      if (method === 'GET' && pathname === '/api/config') {
        return sendJson(res, 200, getPublicConfig(config));
      }

      if (method === 'GET' && pathname === '/api/endpoints') {
        return sendJson(res, 200, {
          mode: config.mode,
          chainId: config.chainId,
          network: config.caip2Network,
          assetSymbol: 'USDm',
          assetAddress: config.usdmAddress,
          settlementContract: getEffectiveSettlementContract(config),
          endpoints: listPublicEndpoints(),
        });
      }

      if (method === 'GET' && pathname === '/api/receipts') {
        const limit = Number.parseInt(url.searchParams.get('limit') || '25', 10);
        return sendJson(res, 200, {
          mode: config.mode,
          stats: nonceStore.stats(),
          receipts: nonceStore.listReceipts(Number.isFinite(limit) ? limit : 25),
        });
      }

      // 2. ERC-8004 Discovery & Agent Inspector
      if (method === 'GET' && pathname === '/.well-known/agent-registration.json') {
        const card = buildAgentRegistrationCard(config);
        return sendJson(res, 200, card, { 'Cache-Control': 'public, max-age=60' });
      }

      if (method === 'GET' && pathname === '/api/agents') {
        const selfCard = buildAgentRegistrationCard(config);
        const providerLookup = await lookupAgentIdentity(
          config,
          celoClient,
          config.providerAgentId.toString(),
        );
        return sendJson(res, 200, {
          mode: config.mode,
          source: providerLookup.source,
          registryAddress: config.identityRegistry,
          selfVerifierAddress: config.selfAgentVerifier,
          note:
            providerLookup.source === 'CELO_RPC_LIVE'
              ? 'Provider identity fetched read-only from configured Celo ERC-8004 IdentityRegistry.'
              : 'LOCAL_SANDBOX_FALLBACK: showing gateway self-registration card (configure CELO_RPC_URL + ERC8004_IDENTITY_REGISTRY for live on-chain queries).',
          agents: [
            {
              agentId: config.providerAgentId.toString(),
              name: selfCard.name,
              description: selfCard.description,
              registrationUrl: `${config.publicBaseUrl}/.well-known/agent-registration.json`,
              x402Support: selfCard.x402Support,
              onchain: providerLookup,
              services: selfCard.services,
            },
          ],
        });
      }

      const agentMatch = pathname.match(/^\/api\/agents\/([^/]+)$/);
      if (method === 'GET' && agentMatch) {
        const agentId = decodeURIComponent(agentMatch[1]);
        const lookup = await lookupAgentIdentity(config, celoClient, agentId);
        return sendJson(res, 200, lookup);
      }

      // 3. Standalone Receipt / Voucher Verifier API
      if (method === 'POST' && pathname === '/api/verify-receipt') {
        let body: {
          domain?: ReturnType<typeof getEip712Domain>;
          voucher?: VoucherMessageJson;
          signature?: Hex;
        };
        try {
          body = await readJsonBody(req);
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` });
        }
        if (!body.voucher || !body.signature) {
          return sendJson(res, 400, { ok: false, error: 'Required fields: voucher, signature (and optional domain).' });
        }
        const domain = body.domain ?? getEip712Domain(config);
        try {
          const result = await verifyStandaloneVoucherSignature({
            domain,
            voucher: body.voucher,
            signature: body.signature,
          });
          return sendJson(res, 200, { ok: true, mode: config.mode, ...result });
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      }

      // 4. Sandbox Ephemeral Demo Burner Signer (LOCAL_SANDBOX ONLY)
      if (method === 'GET' && pathname === '/api/sandbox/info') {
        return sendJson(res, 200, {
          enabled: Boolean(demoSigner),
          mode: config.mode,
          signerAddress: demoSigner?.address ?? null,
          warning: demoSigner
            ? demoSigner.label
            : 'Sandbox signer disabled (either LIVE_ONCHAIN mode or ALLOW_SANDBOX_SIGNER=false).',
        });
      }

      if (method === 'POST' && pathname === '/api/sandbox/sign-voucher') {
        if (!demoSigner || config.mode !== 'LOCAL_SANDBOX') {
          return sendJson(res, 403, {
            ok: false,
            error: 'Sandbox demo signer is disabled in LIVE_ONCHAIN mode or when ALLOW_SANDBOX_SIGNER=false.',
          });
        }
        let body: {
          voucher?: Partial<VoucherMessageJson>;
          clientAgentId?: string | number;
        };
        try {
          body = await readJsonBody(req);
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` });
        }
        if (!body.voucher) {
          return sendJson(res, 400, { ok: false, error: 'Missing voucher object from 402 payment requirement.' });
        }

        const domain = getEip712Domain(config);
        let parsed: VoucherMessage;
        try {
          parsed = parseVoucherMessageJson({
            payer: demoSigner.address,
            payTo: (body.voucher.payTo as VoucherMessageJson['payTo']) ?? getEffectivePayTo(config),
            token: (body.voucher.token as VoucherMessageJson['token']) ?? config.usdmAddress,
            amount: String(body.voucher.amount ?? '0'),
            resourceHash: body.voucher.resourceHash as Hex,
            requestId: body.voucher.requestId as Hex,
            clientAgentId: String(body.clientAgentId ?? body.voucher.clientAgentId ?? '0'),
            providerAgentId: String(body.voucher.providerAgentId ?? config.providerAgentId.toString()),
            deadline: String(body.voucher.deadline ?? Math.floor(Date.now() / 1000) + config.voucherTtlSeconds),
          });
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: `Malformed voucher fields: ${err instanceof Error ? err.message : String(err)}` });
        }

        const signature = await demoSigner.signVoucher(domain, parsed);
        const paymentPayload: X402PaymentPayload = {
          x402Version: 2,
          scheme: 'meter8004-eip712-voucher',
          network: config.caip2Network,
          chainId: config.chainId,
          voucher: toVoucherMessageJson(parsed),
          signature,
          sandboxSignerTag: 'DEMO_KEY_NOT_REAL_FUNDS',
        };
        const headerValue = encodeBase64Json(paymentPayload);

        return sendJson(res, 200, {
          ok: true,
          simulated: true,
          warning: demoSigner.label,
          signerAddress: demoSigner.address,
          domain,
          primaryType: VOUCHER_PRIMARY_TYPE,
          types: VOUCHER_TYPES,
          voucher: paymentPayload.voucher,
          signature,
          paymentHeaderName: X402_HEADERS.paymentSignature,
          paymentHeaderValue: headerValue,
          payload: paymentPayload,
        });
      }

      // 5. Metered x402 HTTP 402 Endpoints
      const metered = matchMeteredEndpoint(method, pathname);
      if (metered) {
        const { spec, resourceKey, agentIdParam } = metered;
        const fullUrl = `${baseOrigin}${pathname}`;
        const headerInfo = extractPaymentHeader(req.headers);

        if (!headerInfo) {
          const challenge = buildPaymentRequiredResponse(config, spec, resourceKey, fullUrl);
          return sendJson(res, 402, challenge.body, {
            [X402_HEADERS.paymentRequired]: challenge.headerValue,
          });
        }

        let payload: X402PaymentPayload;
        try {
          payload = decodeBase64Json<X402PaymentPayload>(headerInfo.value);
        } catch {
          const challenge = buildPaymentRequiredResponse(config, spec, resourceKey, fullUrl, {
            reason: `Malformed base64 JSON in ${headerInfo.headerName} header.`,
          });
          return sendJson(res, 402, challenge.body, {
            [X402_HEADERS.paymentRequired]: challenge.headerValue,
          });
        }

        const verification =
          config.mode === 'LIVE_ONCHAIN' && celoClient
            ? await (async () => {
                if (!payload.txHash) {
                  return {
                    ok: false as const,
                    httpStatus: 402 as const,
                    code: 'MISSING_TX_HASH' as const,
                    message:
                      'LIVE_ONCHAIN mode requires txHash of a confirmed Meter8004Settlement.settleVoucher() transaction on Celo.',
                  };
                }
                return verifyOnchainSettlementTx(
                  config,
                  celoClient,
                  spec,
                  resourceKey,
                  payload.txHash,
                  nonceStore,
                );
              })()
            : await verifySandboxVoucherPayment(
                config,
                spec,
                resourceKey,
                payload,
                nonceStore,
              );

        if (!verification.ok) {
          const challenge = buildPaymentRequiredResponse(config, spec, resourceKey, fullUrl, {
            reason: `[${verification.code}] ${verification.message}`,
          });
          return sendJson(
            res,
            verification.httpStatus,
            {
              ...challenge.body,
              rejection: {
                code: verification.code,
                message: verification.message,
                httpStatus: verification.httpStatus,
              },
            },
            {
              [X402_HEADERS.paymentRequired]: challenge.headerValue,
            },
          );
        }

        // Build metered endpoint response payload
        let data: unknown;
        if (spec.id === 'agent-quote') {
          let latestBlock: string | null = null;
          let gasPriceGwei: string | null = null;
          if (celoClient) {
            try {
              const [blk, gas] = await Promise.all([
                celoClient.getBlockNumber(),
                celoClient.getGasPrice(),
              ]);
              latestBlock = blk.toString();
              gasPriceGwei = formatUnits(gas, 9);
            } catch {
              latestBlock = null;
            }
          }
          data = {
            endpoint: resourceKey,
            mode: config.mode,
            network: config.caip2Network,
            chainId: config.chainId,
            usdmAddress: config.usdmAddress,
            usdcAddress: config.usdcAddress,
            x402FacilitatorUrl: config.x402FacilitatorUrl,
            settlementContract: getEffectiveSettlementContract(config),
            latestBlock,
            gasPriceGwei,
            catalog: listPublicEndpoints(),
            quotedAt: new Date().toISOString(),
          };
        } else if (spec.id === 'risk-score') {
          let input: RiskScoreInput = {};
          try {
            input = await readJsonBody<RiskScoreInput>(req);
          } catch {
            input = {};
          }
          const targetAgentId = String(input.agentId ?? '0');
          const lookup = await lookupAgentIdentity(config, celoClient, targetAgentId);
          data = computeRiskAssessment(input, {
            identityRegistered: lookup.registered,
            selfVerified: lookup.selfVerified,
            onchainLookupSource: lookup.source,
          });
        } else {
          const targetId = agentIdParam ?? '0';
          const lookup = await lookupAgentIdentity(config, celoClient, targetId);
          const digest = keccak256(
            stringToHex(
              `${config.caip2Network}:${targetId}:${lookup.owner ?? 'none'}:${String(lookup.selfVerified)}:${verification.receipt.requestId}`,
            ),
          );
          data = {
            bundleDigest: digest,
            agent: lookup,
            resourceHash: computeResourceHash(resourceKey),
            selfProtocolStatus:
              lookup.selfVerified === true
                ? 'VERIFIED_SELF_AGENT_ID'
                : lookup.selfVerified === false
                  ? 'UNVERIFIED'
                  : 'VERIFIER_NOT_CONFIGURED_OR_UNREACHABLE',
            generatedAt: new Date().toISOString(),
          };
        }

        const encodedReceipt = encodeBase64Json({
          success: true,
          transaction: verification.receipt.txHash ?? '',
          network: config.caip2Network,
          payer: verification.receipt.payer,
          mode: verification.receipt.mode,
          simulated: verification.receipt.simulated,
          receiptId: verification.receipt.receiptId,
          requestId: verification.receipt.requestId,
        });
        return sendJson(
          res,
          200,
          {
            ok: true,
            mode: config.mode,
            simulated: verification.receipt.simulated,
            receipt: verification.receipt,
            data,
          },
          {
            [X402_HEADERS.paymentResponse]: encodedReceipt,
          },
        );
      }

      // 6. Static UI Console
      if (method === 'GET' && !pathname.startsWith('/api/')) {
        if (serveStaticFile(publicDir, pathname, res)) {
          return;
        }
        // Fallback SPA index for extensionless routes
        if (!path.extname(pathname) && serveStaticFile(publicDir, '/index.html', res)) {
          return;
        }
      }

      return sendJson(res, 404, { ok: false, error: `Route not found: ${method} ${pathname}` });
    } catch (err) {
      return sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  };

  return {
    handler,
    config,
    nonceStore,
    sandboxSignerAddress: demoSigner?.address ?? null,
  };
}

export function createMeter8004Server(configOverride?: AppConfig): Meter8004App {
  const { handler, config, nonceStore, sandboxSignerAddress } =
    createMeter8004Handler(configOverride);
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  return {
    server,
    config,
    nonceStore,
    sandboxSignerAddress,
  };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  const app = createMeter8004Server();
  app.server.listen(app.config.port, app.config.host, () => {
    console.log(`[Meter8004] listening on http://${app.config.host}:${app.config.port}`);
    console.log(`[Meter8004] mode=${app.config.mode} chainId=${app.config.chainId} (${app.config.caip2Network})`);
    if (app.sandboxSignerAddress) {
      console.log(
        `[Meter8004] ephemeral sandbox demo signer=${app.sandboxSignerAddress} (DEMO KEY — NOT REAL FUNDS)`,
      );
    }
  });
}
