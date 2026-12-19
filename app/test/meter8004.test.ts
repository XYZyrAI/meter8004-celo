import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { keccak256, stringToHex, type Hex } from 'viem';
import { loadConfig } from '../src/config.js';
import { handleMcpMessage } from '../src/mcp.js';
import { createMeter8004Server, type Meter8004App } from '../src/server.js';
import {
  decodeBase64Json,
  encodeBase64Json,
  parseVoucherMessageJson,
  VOUCHER_PRIMARY_TYPE,
  VOUCHER_TYPE_STRING,
  VOUCHER_TYPES,
  type X402PaymentPayload,
  type X402PaymentRequiredBody,
  type X402PaymentRequirement,
  type X402UsdcExactRequirement,
} from '../src/x402.js';

const TEST_ENV: NodeJS.ProcessEnv = {
  PORT: '0',
  HOST: '127.0.0.1',
  MODE: 'LOCAL_SANDBOX',
  ALLOW_SANDBOX_SIGNER: 'true',
  CHAIN_ID: '42220',
  USDM_ADDRESS: '0x0000000000000000000000000000000000000001',
  PAY_TO_ADDRESS: '0x000000000000000000000000000000000000dEaD',
  PROVIDER_AGENT_ID: '42',
};

describe('Meter8004 HTTP Gateway, x402 EIP-712, ERC-8004 & MCP', () => {
  let app: Meter8004App;
  let baseUrl: string;
  const payerAccount = privateKeyToAccount(generatePrivateKey());
  const wrongAccount = privateKeyToAccount(generatePrivateKey());

  before(async () => {
    const cfg = loadConfig(TEST_ENV);
  assert.equal(cfg.usdmAddress, '0x0000000000000000000000000000000000000001');
    app = createMeter8004Server(cfg);
    await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
    const addr = app.server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) =>
      app.server.close((err) => (err ? reject(err) : resolve())),
    );
  });

  async function fetchChallenge(endpointPath: string, method: 'GET' | 'POST' = 'GET', body?: unknown) {
    const res = await fetch(`${baseUrl}${endpointPath}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(res.status, 402);
    const header = res.headers.get('PAYMENT-REQUIRED');
    assert.ok(header, 'Expected PAYMENT-REQUIRED header on HTTP 402');
    const decodedHeader = decodeBase64Json<X402PaymentRequiredBody>(header);
    const json = (await res.json()) as X402PaymentRequiredBody;
    assert.equal(json.x402Version, 2);
    assert.equal(json.mode, 'LOCAL_SANDBOX');
    assert.ok(json.outputSchema && typeof json.outputSchema === 'object', 'Expected outputSchema in 402 response');
    assert.equal(json.accepts.length, 2, 'Expected dual accepts[] (Meter8004 USDm + native x402 USDC)');
    const usdmReq = json.accepts[0] as X402PaymentRequirement;
    const usdcReq = json.accepts[1] as X402UsdcExactRequirement;
    assert.equal(usdmReq.scheme, 'meter8004-eip712-voucher');
    assert.equal(usdcReq.scheme, 'exact');
    assert.equal(usdcReq.extra.assetTransferMethod, 'eip3009');
    assert.equal(usdcReq.extra.name, 'USDC');
    assert.equal(usdcReq.extra.version, '2');
    assert.equal((decodedHeader.accepts[0] as X402PaymentRequirement).requestId, usdmReq.requestId);
    return json;
  }

  async function signChallenge(
    challenge: X402PaymentRequiredBody,
    signer = payerAccount,
    voucherOverride?: Partial<X402PaymentRequirement['extra']['voucherTemplate']>,
  ) {
    const req = challenge.accepts[0] as X402PaymentRequirement;
    const voucherJson = {
      ...req.extra.voucherTemplate,
      payer: signer.address,
      ...voucherOverride,
    };
    const signature = await signer.signTypedData({
      domain: req.extra.eip712Domain,
      types: VOUCHER_TYPES,
      primaryType: VOUCHER_PRIMARY_TYPE,
      message: parseVoucherMessageJson(voucherJson),
    });
    const payload: X402PaymentPayload = {
      x402Version: 2,
      scheme: req.scheme,
      network: req.network,
      chainId: req.chainId,
      voucher: voucherJson,
      signature,
    };
    return { req, voucherJson, signature, payload, header: encodeBase64Json(payload) };
  }

  it('serves health, config, and honestly downgrades LIVE_ONCHAIN when RPC/contracts unset', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as Record<string, unknown>;
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'LOCAL_SANDBOX');
    assert.equal(health.isLiveMainnet, false);

    const cfgRes = await fetch(`${baseUrl}/api/config`);
    assert.equal(cfgRes.status, 200);
    const cfg = (await cfgRes.json()) as Record<string, unknown>;
    assert.equal(cfg.chainId, 42220);
    assert.equal(cfg.usdmSymbol, 'USDm');
    assert.equal(cfg.privateKey, undefined);

    const downgraded = loadConfig({ ...TEST_ENV, MODE: 'LIVE_ONCHAIN', CELO_RPC_URL: '' });
    assert.equal(downgraded.mode, 'LOCAL_SANDBOX');
    assert.match(downgraded.modeReason, /downgraded honestly/i);

    // Rejects retired Alfajores 44787 and loads verified Celo Mainnet / Sepolia presets
    assert.throws(() => loadConfig({ ...TEST_ENV, CHAIN_ID: '44787' }), /Alfajores.*retired/i);
    const mainnetPresetCfg = loadConfig({ CHAIN_ID: '42220' });
    assert.equal(mainnetPresetCfg.usdmAddress, '0x765DE816845861e75A25fCA122bb6898B8B1282a');
    assert.equal(mainnetPresetCfg.usdcAddress, '0xcebA9300f2b948710d2653dD7B07f33A8B32118C');
    assert.equal(mainnetPresetCfg.identityRegistry, '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432');
    assert.equal(mainnetPresetCfg.selfAgentVerifier, '0xaC3DF9ABf80d0F5c020C06B04Cced27763355944');
    const sepoliaPresetCfg = loadConfig({ CHAIN_ID: '11142220' });
    assert.equal(sepoliaPresetCfg.usdcAddress, '0x01C5C0122039549AD1493B8220cABEdD739BC44E');
    assert.equal(sepoliaPresetCfg.x402FacilitatorUrl, 'https://api.x402.sepolia.celo.org');
  });

  it('serves valid ERC-8004 /.well-known/agent-registration.json schema', async () => {
    const res = await fetch(`${baseUrl}/.well-known/agent-registration.json`);
    assert.equal(res.status, 200);
    const card = (await res.json()) as {
      type: string;
      name: string;
      description: string;
      x402Support: boolean;
      active: boolean;
      services: Array<{ name: string; endpoint: string }>;
      registrations: Array<{ agentId: number; agentRegistry: string }>;
      supportedTrust: string[];
    };
    assert.equal(card.type, 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1');
    assert.ok(card.name.length > 0);
    assert.ok(card.description.length > 0);
    assert.equal(card.x402Support, true);
    assert.equal(card.active, true);
    assert.equal(card.registrations[0].agentId, 42);
    assert.match(card.registrations[0].agentRegistry, /^eip155:42220:0x[0-9a-fA-F]{40}$/);
    const serviceNames = card.services.map((s) => s.name);
    assert.ok(serviceNames.includes('x402'));
    assert.ok(serviceNames.includes('MCP'));
    assert.ok(serviceNames.includes('A2A'));
    assert.ok(card.supportedTrust.length > 0);
  });

  it('serves static developer console UI from /', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/i);
    const html = await res.text();
    assert.match(html, /Meter8004/);
    assert.match(html, /PAYMENT-SIGNATURE/);
  });

  it('returns honest fallback on /api/agents and /api/agents/1 without RPC', async () => {
    const listRes = await fetch(`${baseUrl}/api/agents`);
    assert.equal(listRes.status, 200);
    const list = (await listRes.json()) as { source: string; agents: unknown[] };
    assert.equal(list.source, 'LOCAL_SANDBOX_FALLBACK');
    assert.equal(list.agents.length, 1);

    const oneRes = await fetch(`${baseUrl}/api/agents/1`);
    assert.equal(oneRes.status, 200);
    const one = (await oneRes.json()) as { source: string; registered: null };
    assert.equal(one.source, 'LOCAL_SANDBOX_FALLBACK');
    assert.equal(one.registered, null);
  });

  it('matches Meter8004Settlement.sol EIP-712 PaymentVoucher type string & payer-scoped replay protection', async () => {
    assert.equal(VOUCHER_PRIMARY_TYPE, 'PaymentVoucher');
    const solidityTypeString =
      'PaymentVoucher(address payer,address payTo,address token,uint256 clientAgentId,uint256 providerAgentId,bytes32 resourceHash,bytes32 requestId,uint256 amount,uint256 deadline)';
    assert.equal(VOUCHER_TYPE_STRING, solidityTypeString);
    assert.deepEqual(
      VOUCHER_TYPES.PaymentVoucher.map((f) => `${f.type} ${f.name}`).join(','),
      'address payer,address payTo,address token,uint256 clientAgentId,uint256 providerAgentId,bytes32 resourceHash,bytes32 requestId,uint256 amount,uint256 deadline',
    );
    assert.equal(keccak256(stringToHex(VOUCHER_TYPE_STRING)), keccak256(stringToHex(solidityTypeString)));

    // Same requestId used by two DIFFERENT payers must both succeed (matches usedRequestIds[payer][requestId])
    const challenge = await fetchChallenge('/api/x402/agent-quote');
    const sA = await signChallenge(challenge, payerAccount);
    const sB = await signChallenge(challenge, wrongAccount);
    const rA = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': sA.header },
    });
    const rB = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': sB.header },
    });
    assert.equal(rA.status, 200);
    assert.equal(rB.status, 200);

    // Repeating payer A's requestId must return 409
    const rA2 = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': sA.header },
    });
    assert.equal(rA2.status, 409);
  });

  it('unlocks GET /api/x402/agent-quote with valid EIP-712 voucher and rejects replay with 409', async () => {
    const challenge = await fetchChallenge('/api/x402/agent-quote');
    const signed = await signChallenge(challenge);

    const paidRes = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': signed.header },
    });
    assert.equal(paidRes.status, 200);
    const receiptHeader = paidRes.headers.get('PAYMENT-RESPONSE');
    assert.ok(receiptHeader, 'Expected PAYMENT-RESPONSE receipt header');
    const body = (await paidRes.json()) as {
      ok: boolean;
      mode: string;
      simulated: boolean;
      receipt: { verified: boolean; payer: string; requestId: string };
      data: { catalog: unknown[] };
    };
    assert.equal(body.ok, true);
    assert.equal(body.mode, 'LOCAL_SANDBOX');
    assert.equal(body.simulated, true);
    assert.equal(body.receipt.verified, true);
    assert.equal(body.receipt.payer.toLowerCase(), payerAccount.address.toLowerCase());
    assert.equal(body.data.catalog.length, 3);

    // Replay same nonce -> MUST return 409 Conflict
    const replayRes = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': signed.header },
    });
    assert.equal(replayRes.status, 409);
    const replayBody = (await replayRes.json()) as { rejection: { code: string } };
    assert.equal(replayBody.rejection.code, 'REPLAY_NONCE');
  });

  it('unlocks POST /api/x402/risk-score and GET /api/x402/trust-bundle/:agentId', async () => {
    const riskReqBody = { agentId: '42', requestedUsdm: '0.5', requireSelfId: false };
    const riskChallenge = await fetchChallenge('/api/x402/risk-score', 'POST', riskReqBody);
    const riskSigned = await signChallenge(riskChallenge);
    const riskRes = await fetch(`${baseUrl}/api/x402/risk-score`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'PAYMENT-SIGNATURE': riskSigned.header,
      },
      body: JSON.stringify(riskReqBody),
    });
    assert.equal(riskRes.status, 200);
    const riskJson = (await riskRes.json()) as {
      data: { recommendedRail: string; riskScore: number };
    };
    assert.equal(riskJson.data.recommendedRail, 'DIRECT_X402_VOUCHER');
    assert.ok(riskJson.data.riskScore >= 0 && riskJson.data.riskScore <= 100);

    const bundleChallenge = await fetchChallenge('/api/x402/trust-bundle/7');
    const bundleSigned = await signChallenge(bundleChallenge);
    // Strict x402 v2: legacy X-PAYMENT header is NOT accepted
    const legacyRes = await fetch(`${baseUrl}/api/x402/trust-bundle/7`, {
      headers: { 'X-PAYMENT': bundleSigned.header },
    });
    assert.equal(legacyRes.status, 402);

    const bundleRes = await fetch(`${baseUrl}/api/x402/trust-bundle/7`, {
      headers: { 'PAYMENT-SIGNATURE': bundleSigned.header },
    });
    assert.equal(bundleRes.status, 200);
    const bundleJson = (await bundleRes.json()) as {
      data: { bundleDigest: string; agent: { agentId: string } };
    };
    assert.match(bundleJson.data.bundleDigest, /^0x[0-9a-f]{64}$/);
    assert.equal(bundleJson.data.agent.agentId, '7');
  });

  it('rejects tampered signature, wrong signer, expired deadline, low amount, and wrong resourceHash', async () => {
    // 1. Tampered signature
    const c1 = await fetchChallenge('/api/x402/agent-quote');
    const s1 = await signChallenge(c1);
    const last = s1.signature.slice(-1).toLowerCase() === 'a' ? 'b' : 'a';
    const tamperedHeader = encodeBase64Json({
      ...s1.payload,
      signature: `${s1.signature.slice(0, -1)}${last}` as Hex,
    });
    const r1 = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': tamperedHeader },
    });
    assert.equal(r1.status, 402);
    assert.equal(((await r1.json()) as { rejection: { code: string } }).rejection.code, 'INVALID_SIGNATURE');

    // 2. Wrong signer (signed by wrongAccount, declares payerAccount)
    const c2 = await fetchChallenge('/api/x402/agent-quote');
    const c2Req = c2.accepts[0] as X402PaymentRequirement;
    const wrongSig = await wrongAccount.signTypedData({
      domain: c2Req.extra.eip712Domain,
      types: VOUCHER_TYPES,
      primaryType: VOUCHER_PRIMARY_TYPE,
      message: parseVoucherMessageJson({
        ...c2Req.extra.voucherTemplate,
        payer: payerAccount.address,
      }),
    });
    const wrongSignerHeader = encodeBase64Json({
      x402Version: 2,
      scheme: c2Req.scheme,
      network: c2Req.network,
      chainId: c2Req.chainId,
      voucher: { ...c2Req.extra.voucherTemplate, payer: payerAccount.address },
      signature: wrongSig,
    });
    const r2 = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': wrongSignerHeader },
    });
    assert.equal(r2.status, 402);
    assert.equal(((await r2.json()) as { rejection: { code: string } }).rejection.code, 'INVALID_SIGNATURE');

    // 3. Expired deadline
    const c3 = await fetchChallenge('/api/x402/agent-quote');
    const expiredDeadline = String(Math.floor(Date.now() / 1000) - 60);
    const s3 = await signChallenge(c3, payerAccount, { deadline: expiredDeadline });
    const r3 = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': s3.header },
    });
    assert.equal(r3.status, 402);
    assert.equal(((await r3.json()) as { rejection: { code: string } }).rejection.code, 'EXPIRED_DEADLINE');

    // 4. Amount too low
    const c4 = await fetchChallenge('/api/x402/agent-quote');
    const s4 = await signChallenge(c4, payerAccount, { amount: '1' });
    const r4 = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': s4.header },
    });
    assert.equal(r4.status, 402);
    assert.equal(((await r4.json()) as { rejection: { code: string } }).rejection.code, 'AMOUNT_TOO_LOW');

    // 5. Resource hash mismatch (signed for agent-quote, sent to trust-bundle/1)
    const c5 = await fetchChallenge('/api/x402/agent-quote');
    const s5 = await signChallenge(c5);
    const r5 = await fetch(`${baseUrl}/api/x402/trust-bundle/1`, {
      headers: { 'PAYMENT-SIGNATURE': s5.header },
    });
    assert.equal(r5.status, 402);
    assert.equal(((await r5.json()) as { rejection: { code: string } }).rejection.code, 'RESOURCE_MISMATCH');
  });

  it('supports ephemeral sandbox signer endpoint and blocks replay after settlement', async () => {
    const challenge = await fetchChallenge('/api/x402/agent-quote');
    const req0 = challenge.accepts[0] as X402PaymentRequirement;
    const signRes = await fetch(`${baseUrl}/api/sandbox/sign-voucher`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voucher: req0.extra.voucherTemplate }),
    });
    assert.equal(signRes.status, 200);
    const signed = (await signRes.json()) as {
      simulated: boolean;
      warning: string;
      paymentHeaderValue: string;
    };
    assert.equal(signed.simulated, true);
    assert.match(signed.warning, /DEMO KEY/i);

    const okRes = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': signed.paymentHeaderValue },
    });
    assert.equal(okRes.status, 200);

    const replayRes = await fetch(`${baseUrl}/api/x402/agent-quote`, {
      headers: { 'PAYMENT-SIGNATURE': signed.paymentHeaderValue },
    });
    assert.equal(replayRes.status, 409);
  });

  it('handles MCP JSON-RPC initialize, tools/list, and all 4 tools/call invocations', async () => {
    const initResp = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize' }, TEST_ENV);
    assert.ok(initResp);
    assert.equal((initResp.result as { serverInfo: { name: string } }).serverInfo.name, 'meter8004-mcp');

    const listResp = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, TEST_ENV);
    const tools = (listResp?.result as { tools: Array<{ name: string }> }).tools;
    assert.deepEqual(
      tools.map((t) => t.name),
      [
        'meter8004_get_config',
        'meter8004_quote_endpoint',
        'meter8004_verify_receipt',
        'meter8004_build_agent_card',
      ],
    );

    const cfgCall = await handleMcpMessage(
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'meter8004_get_config', arguments: {} } },
      TEST_ENV,
    );
    const cfgJson = JSON.parse((cfgCall?.result as { content: Array<{ text: string }> }).content[0].text);
    assert.equal(cfgJson.chainId, 42220);

    const quoteCall = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'meter8004_quote_endpoint', arguments: { path: '/api/x402/agent-quote' } },
      },
      TEST_ENV,
    );
    const quoteJson = JSON.parse((quoteCall?.result as { content: Array<{ text: string }> }).content[0].text);
    assert.equal(quoteJson.httpStatus, 402);

    const challengeBody = quoteJson.body as X402PaymentRequiredBody;
    const qReq0 = challengeBody.accepts[0] as X402PaymentRequirement;
    const signed = await signChallenge(challengeBody);
    const verifyCall = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'meter8004_verify_receipt',
          arguments: {
            domain: qReq0.extra.eip712Domain,
            voucher: signed.voucherJson,
            signature: signed.signature,
          },
        },
      },
      TEST_ENV,
    );
    const verifyJson = JSON.parse((verifyCall?.result as { content: Array<{ text: string }> }).content[0].text);
    assert.equal(verifyJson.valid, true);
    assert.equal(verifyJson.recoveredSigner.toLowerCase(), payerAccount.address.toLowerCase());

    const cardCall = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'meter8004_build_agent_card',
          arguments: { name: 'Test Agent', agentId: 99, baseUrl: 'https://agent.example' },
        },
      },
      TEST_ENV,
    );
    const cardJson = JSON.parse((cardCall?.result as { content: Array<{ text: string }> }).content[0].text);
    assert.equal(cardJson.name, 'Test Agent');
    assert.equal(cardJson.registrations[0].agentId, 99);
    assert.equal(cardJson.x402Support, true);
  });

  it('passes stdio MCP child-process smoke test', async () => {
    const mcpEntry = path.resolve(process.cwd(), 'dist/src/mcp.js');
    const child = spawn(process.execPath, [mcpEntry], {
      env: { ...process.env, ...TEST_ENV },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const lines: string[] = [];
    const done = new Promise<void>((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error(`MCP stdio timeout; received ${lines.length} lines`));
      }, 8000);
      timer.unref?.();
      child.stdout.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        let idx: number;
        while ((idx = buf.indexOf('\n')) !== -1) {
          lines.push(buf.slice(0, idx));
          buf = buf.slice(idx + 1);
          if (lines.length >= 2) {
            clearTimeout(timer);
            child.kill();
            resolve();
          }
        }
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`);
    await done;

    const r1 = JSON.parse(lines[0]);
    const r2 = JSON.parse(lines[1]);
    assert.equal(r1.id, 1);
    assert.equal(r2.id, 2);
    assert.equal(r2.result.tools.length, 4);
  });
});
