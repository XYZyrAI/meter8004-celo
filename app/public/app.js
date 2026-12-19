const state = {
  config: null,
  endpoints: [],
  selectedId: null,
  challenge: null,
  signed: null,
  activeSnippet: 'mcp',
  regCardText: '',
};

const $ = (id) => document.getElementById(id);

function shortHex(str, head = 6, tail = 4) {
  if (!str || typeof str !== 'string') return '—';
  if (str.length <= head + tail + 2) return str;
  return `${str.slice(0, head + 2)}…${str.slice(-tail)}`;
}

function setBadge(el, text, tone) {
  el.textContent = text;
  el.className = `chip ${tone}`;
}

function prettyJson(value) {
  return JSON.stringify(value, null, 2);
}

function base64EncodeJson(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function currentEndpoint() {
  return state.endpoints.find((e) => e.id === state.selectedId) || state.endpoints[0] || null;
}

function buildTargetPathAndBody() {
  const ep = currentEndpoint();
  if (!ep) return { path: '/api/x402/agent-quote', method: 'GET', body: null };

  if (ep.id === 'trust-bundle') {
    const input = $('trustAgentIdInput');
    const id = input && input.value.trim() ? input.value.trim() : '1';
    return { path: `/api/x402/trust-bundle/${encodeURIComponent(id)}`, method: 'GET', body: null };
  }

  if (ep.id === 'risk-score') {
    const textarea = $('riskBodyInput');
    let parsed = ep.sampleBody || {};
    if (textarea) {
      try {
        parsed = JSON.parse(textarea.value);
      } catch {
        parsed = ep.sampleBody || {};
      }
    }
    return { path: ep.samplePath, method: 'POST', body: parsed };
  }

  return { path: ep.samplePath, method: ep.method, body: null };
}

function renderDynamicInputs() {
  const container = $('dynamicInputs');
  const ep = currentEndpoint();
  if (!ep || ep.id === 'agent-quote') {
    container.style.display = 'none';
    container.innerHTML = '';
    return;
  }

  container.style.display = 'flex';
  if (ep.id === 'trust-bundle') {
    container.innerHTML = `
      <div style="width: 240px">
        <label class="field-label" for="trustAgentIdInput">Target ERC-8004 Agent ID</label>
        <input id="trustAgentIdInput" type="number" min="0" value="1" />
      </div>
    `;
  } else if (ep.id === 'risk-score') {
    container.innerHTML = `
      <div style="width: 100%">
        <label class="field-label" for="riskBodyInput">POST JSON Request Body</label>
        <textarea id="riskBodyInput" rows="4">${prettyJson(ep.sampleBody || {})}</textarea>
      </div>
    `;
  }
}

function renderEndpoints() {
  const wrap = $('endpointTabs');
  wrap.innerHTML = '';
  for (const ep of state.endpoints) {
    const btn = document.createElement('button');
    btn.className = `endpoint-tab ${ep.id === state.selectedId ? 'active' : ''}`;
    btn.type = 'button';
    btn.innerHTML = `
      <div class="top">
        <span class="method-badge ${ep.method === 'POST' ? 'post' : ''}">${ep.method}</span>
        <span class="price-tag">${ep.priceUsdm} USDm / ${ep.priceUsdcFormatted || ''}</span>
      </div>
      <div class="path">${ep.pathPattern}</div>
      <div class="hint">${ep.title}</div>
    `;
    btn.addEventListener('click', () => {
      state.selectedId = ep.id;
      state.challenge = null;
      state.signed = null;
      updateButtons();
      renderEndpoints();
      renderDynamicInputs();
    });
    wrap.appendChild(btn);
  }
  renderDynamicInputs();
}

function updateButtons() {
  const hasChallenge = Boolean(state.challenge);
  const hasSigned = Boolean(state.signed);
  const sandboxEnabled = Boolean(state.config && state.config.sandboxSignerEnabled);
  $('btnSignDemo').disabled = !hasChallenge || !sandboxEnabled;
  $('btnSignWallet').disabled = !hasChallenge;
  $('btnSendPaid').disabled = !hasSigned;
  $('btnReplay').disabled = !hasSigned;
  $('btnTamper').disabled = !hasSigned;
}

function renderReadiness(cfg) {
  const isLive = cfg.mode === 'LIVE_ONCHAIN';
  const pill = $('modePill');
  pill.className = `mode-pill ${isLive ? 'live' : 'sandbox'}`;
  $('modeLabel').textContent = cfg.isLiveMainnet ? 'CELO_MAINNET_LIVE' : cfg.mode;
  $('modeNote').textContent = cfg.modeReason;

  $('statNetwork').textContent = cfg.caip2Network;

  $('rdMode').innerHTML = isLive
    ? '<span class="chip green">LIVE_ONCHAIN</span>'
    : '<span class="chip amber">LOCAL_SANDBOX</span>';
  $('rdModeSub').textContent = isLive ? 'On-chain tx proof' : 'No real funds moved';

  $('rdRpc').innerHTML = cfg.rpcConfigured
    ? '<span class="chip green">CONFIGURED</span>'
    : '<span class="chip amber">UNSET</span>';
  $('rdRpcSub').textContent = `chainId ${cfg.chainId}`;

  $('rdUsdm').innerHTML = cfg.usdmConfigured
    ? '<span class="chip green">SET</span>'
    : '<span class="chip amber">UNSET</span>';
  $('rdUsdmSub').textContent = `${shortHex(cfg.usdmAddress, 6, 4)} (EIP-2612)`;

  $('rdContract').innerHTML = cfg.settlementConfigured
    ? '<span class="chip green">DEPLOYED</span>'
    : '<span class="chip amber">PENDING DEPLOY</span>';
  $('rdContractSub').textContent = shortHex(cfg.eip712Domain.verifyingContract, 6, 4);

  $('rdErc8004').innerHTML = cfg.identityRegistryConfigured
    ? '<span class="chip green">SET</span>'
    : '<span class="chip amber">UNSET</span>';
  $('rdErc8004Sub').textContent = shortHex(cfg.identityRegistry, 6, 4);

  $('rdSelf').innerHTML = cfg.selfVerifierConfigured
    ? '<span class="chip green">CANONICAL SET</span>'
    : '<span class="chip slate">OPTIONAL HOOK</span>';
  $('rdSelfSub').textContent = shortHex(cfg.selfAgentVerifier, 6, 4);
}

function renderSnippets() {
  const origin = window.location.origin;
  const cfg = state.config;
  const usdm = cfg?.usdmAddress || '0x...';
  const contract = cfg?.eip712Domain?.verifyingContract || '0x...';
  const chainId = cfg?.chainId || 42220;

  const snippets = {
    mcp: `{
  "mcpServers": {
    "meter8004": {
      "command": "node",
      "args": ["<path-to-repo>/app/dist/src/mcp.js"],
      "env": {
        "PUBLIC_BASE_URL": "${origin}",
        "CHAIN_ID": "${chainId}",
        "MODE": "${cfg?.mode || 'LOCAL_SANDBOX'}"
      }
    }
  }
}

# Exposed stdio MCP tools:
#   - meter8004_get_config       (network, USDm, ERC-8004 registry, settlement contract)
#   - meter8004_quote_endpoint   (live HTTP 402 quote & EIP-712 typed data)
#   - meter8004_verify_receipt   (recover & verify EIP-712 voucher signature)
#   - meter8004_build_agent_card (generate ERC-8004 agentURI JSON)`,

    curl: `# 1. Trigger HTTP 402 Payment Required challenge
curl -i "${origin}/api/x402/agent-quote"

# 2. (LOCAL_SANDBOX) Sign the returned voucher using the ephemeral demo burner key
#    (In LIVE_ONCHAIN mode, settle via Meter8004Settlement.settleVoucher() and send txHash.)
curl -s -X POST "${origin}/api/sandbox/sign-voucher" \\
  -H "Content-Type: application/json" \\
  -d '{"voucher": <voucherTemplate-from-402-response>}'

# 3. Retry with PAYMENT-SIGNATURE header -> 200 OK + PAYMENT-RESPONSE receipt
curl -i "${origin}/api/x402/agent-quote" \\
  -H "PAYMENT-SIGNATURE: <base64-payload-from-step-2>"

# 4. Inspect ERC-8004 agent discovery card
curl -s "${origin}/.well-known/agent-registration.json"`,

    viem: `import { createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { celo } from 'viem/chains';

// 1. Call metered endpoint -> receive 402 challenge
const res402 = await fetch('${origin}/api/x402/agent-quote');
const challenge = await res402.json();
const req = challenge.accepts[0];

// 2. Sign EIP-712 voucher matching Meter8004Settlement.sol
const account = privateKeyToAccount(process.env.AGENT_KEY);
const wallet = createWalletClient({ account, chain: celo, transport: http() });
const voucher = {
  ...req.extra.voucherTemplate,
  payer: account.address,
  amount: BigInt(req.extra.voucherTemplate.amount),
  clientAgentId: BigInt(req.extra.voucherTemplate.clientAgentId),
  providerAgentId: BigInt(req.extra.voucherTemplate.providerAgentId),
  deadline: BigInt(req.extra.voucherTemplate.deadline),
};
const signature = await wallet.signTypedData({
  domain: req.extra.eip712Domain,   // verifyingContract: ${contract}
  types: req.extra.types,           // asset (USDm): ${usdm}
  primaryType: 'PaymentVoucher',
  message: voucher,
});

// 3. Attach base64 PAYMENT-SIGNATURE header (or on-chain txHash in LIVE_ONCHAIN mode)
const header = btoa(JSON.stringify({
  x402Version: 2,
  scheme: req.scheme,
  network: req.network,
  chainId: req.chainId,
  voucher: { ...req.extra.voucherTemplate, payer: account.address },
  signature,
}));
const unlocked = await fetch('${origin}/api/x402/agent-quote', {
  headers: { 'PAYMENT-SIGNATURE': header },
});
console.log(unlocked.status, await unlocked.json());`,
  };

  $('outSnippet').textContent = snippets[state.activeSnippet] || snippets.mcp;
}

async function refreshReceipts() {
  const res = await fetch('/api/receipts?limit=15');
  const data = await res.json();
  $('replayCounter').textContent = `Nonces tracked: ${data.stats.trackedNonces}`;
  const tbody = $('receiptRows');
  if (!data.receipts || data.receipts.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="7" style="color: var(--text-muted)">No receipts yet — run the x402 flow above.</td></tr>';
    return;
  }
  tbody.innerHTML = data.receipts
    .map(
      (r) => `
      <tr>
        <td>${new Date(r.settledAt).toLocaleTimeString()}</td>
        <td><span class="chip ${r.simulated ? 'amber' : 'green'}">${r.mode}</span></td>
        <td>${r.resourceKey}</td>
        <td style="color: var(--celo-lime)">${r.amountUsdm} USDm</td>
        <td>${shortHex(r.payer)}</td>
        <td>${shortHex(r.requestId, 6, 4)}</td>
        <td>${r.txHash ? shortHex(r.txHash, 6, 4) : shortHex(r.receiptId, 6, 4)}</td>
      </tr>
    `,
    )
    .join('');
}

async function stepChallenge() {
  const target = buildTargetPathAndBody();
  setBadge($('statusChallenge'), 'FETCHING', 'slate');
  const res = await fetch(target.path, {
    method: target.method,
    headers: target.body ? { 'Content-Type': 'application/json' } : undefined,
    body: target.body ? JSON.stringify(target.body) : undefined,
  });
  const paymentReqHeader = res.headers.get('PAYMENT-REQUIRED');
  const body = await res.json();
  state.challenge = { target, status: res.status, paymentReqHeader, body };
  state.signed = null;
  setBadge($('statusChallenge'), `HTTP ${res.status}`, res.status === 402 ? 'amber' : 'rose');
  setBadge($('statusSigned'), 'READY', 'slate');
  $('outChallenge').textContent = prettyJson({
    httpStatus: res.status,
    modeHeader: res.headers.get('X-Meter8004-Mode'),
    paymentRequiredHeaderPreview: paymentReqHeader
      ? `${paymentReqHeader.slice(0, 72)}… (${paymentReqHeader.length} chars)`
      : null,
    body,
  });
  $('outSigned').textContent = 'Challenge received. Choose 2A (Demo Key) or 2B (Browser Wallet) to sign.';
  updateButtons();
}

async function stepSignDemo() {
  if (!state.challenge) return;
  const req = state.challenge.body.accepts[0];
  setBadge($('statusSigned'), 'SIGNING', 'slate');
  const res = await fetch('/api/sandbox/sign-voucher', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voucher: req.extra.voucherTemplate }),
  });
  const data = await res.json();
  if (!res.ok) {
    setBadge($('statusSigned'), `ERR ${res.status}`, 'rose');
    $('outSigned').textContent = prettyJson(data);
    return;
  }
  state.signed = {
    headerName: data.paymentHeaderName,
    headerValue: data.paymentHeaderValue,
    payload: data.payload,
    signature: data.signature,
    signerAddress: data.signerAddress,
    simulated: true,
  };
  setBadge($('statusSigned'), 'SIGNED (DEMO)', 'amber');
  $('outSigned').textContent = prettyJson({
    warning: data.warning,
    signerAddress: data.signerAddress,
    signature: data.signature,
    requestId: data.voucher.requestId,
    deadline: data.voucher.deadline,
    paymentHeaderName: data.paymentHeaderName,
    paymentHeaderPreview: `${data.paymentHeaderValue.slice(0, 72)}…`,
  });
  updateButtons();
}

async function stepSignWallet() {
  if (!state.challenge) return;
  if (!window.ethereum) {
    setBadge($('statusSigned'), 'NO WALLET', 'rose');
    $('outSigned').textContent =
      'No EIP-1193 browser wallet detected (MetaMask/Rabby/etc.). Use button 2A for the zero-fund ephemeral sandbox demo signer.';
    return;
  }
  try {
    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
    const payer = accounts[0];
    const req = state.challenge.body.accepts[0];
    const voucherMsg = {
      ...req.extra.voucherTemplate,
      payer,
    };
    const typedData = {
      domain: req.extra.eip712Domain,
      primaryType: 'PaymentVoucher',
      types: {
        EIP712Domain: [
          { name: 'name', type: 'string' },
          { name: 'version', type: 'string' },
          { name: 'chainId', type: 'uint256' },
          { name: 'verifyingContract', type: 'address' },
        ],
        PaymentVoucher: req.extra.types.PaymentVoucher,
      },
      message: voucherMsg,
    };
    const signature = await window.ethereum.request({
      method: 'eth_signTypedData_v4',
      params: [payer, JSON.stringify(typedData)],
    });
    const payload = {
      x402Version: 2,
      scheme: req.scheme,
      network: req.network,
      chainId: req.chainId,
      voucher: voucherMsg,
      signature,
    };
    state.signed = {
      headerName: 'PAYMENT-SIGNATURE',
      headerValue: base64EncodeJson(payload),
      payload,
      signature,
      signerAddress: payer,
      simulated: false,
    };
    setBadge($('statusSigned'), 'SIGNED (WALLET)', 'green');
    $('outSigned').textContent = prettyJson({
      note: 'Signed via injected EIP-1193 wallet (eth_signTypedData_v4).',
      signerAddress: payer,
      signature,
      requestId: voucherMsg.requestId,
    });
    updateButtons();
  } catch (err) {
    setBadge($('statusSigned'), 'REJECTED', 'rose');
    $('outSigned').textContent = String(err?.message || err);
  }
}

async function sendWithHeader(headerValue, label) {
  const { target } = state.challenge;
  const headers = { 'PAYMENT-SIGNATURE': headerValue };
  if (target.body) headers['Content-Type'] = 'application/json';

  const res = await fetch(target.path, {
    method: target.method,
    headers,
    body: target.body ? JSON.stringify(target.body) : undefined,
  });
  const body = await res.json();
  const paymentResp = res.headers.get('PAYMENT-RESPONSE');
  const tone = res.status === 200 ? 'green' : res.status === 409 ? 'amber' : 'rose';
  setBadge($('statusResult'), `${label} · ${res.status}`, tone);
  $('outResult').textContent = prettyJson({
    test: label,
    httpStatus: res.status,
    paymentResponseHeaderPresent: Boolean(paymentResp),
    body,
  });
  await refreshReceipts();
}

async function stepSendPaid() {
  if (!state.signed || !state.challenge) return;
  await sendWithHeader(state.signed.headerValue, 'SETTLE');
}

async function stepReplay() {
  if (!state.signed || !state.challenge) return;
  await sendWithHeader(state.signed.headerValue, 'REPLAY');
}

async function stepTamper() {
  if (!state.signed || !state.challenge) return;
  const sig = state.signed.payload.signature;
  const lastChar = sig.slice(-1).toLowerCase() === 'a' ? 'b' : 'a';
  const tamperedPayload = {
    ...state.signed.payload,
    signature: `${sig.slice(0, -1)}${lastChar}`,
  };
  await sendWithHeader(base64EncodeJson(tamperedPayload), 'TAMPER');
}

async function lookupAgent() {
  const id = $('agentIdInput').value.trim() || '0';
  $('outAgentLookup').textContent = `Querying /api/agents/${id}…`;
  const res = await fetch(`/api/agents/${encodeURIComponent(id)}`);
  const data = await res.json();
  $('outAgentLookup').textContent = prettyJson(data);
}

async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    const old = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(() => {
      btn.textContent = old;
    }, 1200);
  } catch {
    btn.textContent = 'Copy failed';
  }
}

async function init() {
  const [cfgRes, epRes, cardRes, sandboxRes] = await Promise.all([
    fetch('/api/config'),
    fetch('/api/endpoints'),
    fetch('/.well-known/agent-registration.json'),
    fetch('/api/sandbox/info'),
  ]);

  state.config = await cfgRes.json();
  const epData = await epRes.json();
  state.endpoints = epData.endpoints || [];
  state.selectedId = state.endpoints[0]?.id || null;

  const regCard = await cardRes.json();
  state.regCardText = prettyJson(regCard);
  $('outRegCard').textContent = state.regCardText;

  const sandboxInfo = await sandboxRes.json();
  if (sandboxInfo.enabled) {
    $('demoBanner').style.display = 'flex';
    $('demoBannerText').textContent = sandboxInfo.warning;
    $('demoSignerAddr').textContent = `Demo Signer: ${sandboxInfo.signerAddress}`;
  }

  renderReadiness(state.config);
  renderEndpoints();
  renderSnippets();
  updateButtons();
  await Promise.all([refreshReceipts(), lookupAgent()]);

  $('btnChallenge').addEventListener('click', stepChallenge);
  $('btnSignDemo').addEventListener('click', stepSignDemo);
  $('btnSignWallet').addEventListener('click', stepSignWallet);
  $('btnSendPaid').addEventListener('click', stepSendPaid);
  $('btnReplay').addEventListener('click', stepReplay);
  $('btnTamper').addEventListener('click', stepTamper);
  $('btnLookupAgent').addEventListener('click', lookupAgent);
  $('btnRefreshReceipts').addEventListener('click', refreshReceipts);
  $('btnCopyCard').addEventListener('click', (e) => copyText(state.regCardText, e.target));
  $('btnCopySnippet').addEventListener('click', (e) => copyText($('outSnippet').textContent, e.target));

  for (const tab of document.querySelectorAll('.tab-btn')) {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      state.activeSnippet = tab.dataset.snippet;
      renderSnippets();
    });
  }
}

init().catch((err) => {
  console.error(err);
  $('modeLabel').textContent = 'INIT ERROR';
  $('modeNote').textContent = String(err);
});
