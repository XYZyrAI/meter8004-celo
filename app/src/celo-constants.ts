import type { Address } from 'viem';

export interface CeloNetworkPreset {
  chainId: number;
  name: string;
  caip2: string;
  isTestnet: boolean;
  defaultRpcUrl: string;
  blockscoutUrl: string;
  celoscanUrl: string | null;
  faucetUrl: string | null;
  x402FacilitatorUrl: string;
  usdmAddress: Address;
  usdmDecimals: 18;
  usdcAddress: Address;
  usdcDecimals: 6;
  permit2Address: Address;
  x402ExactPermit2Proxy: Address;
  erc8004IdentityRegistry: Address;
  erc8004ReputationRegistry: Address;
  selfAgentRegistry: Address;
  selfHumanProofProvider: Address;
  selfReputationRegistry: Address;
  selfValidationRegistry: Address;
}

/**
 * Verified live on 2026-12-19 in docs/CELO_SPECS.md.
 * NOTE: Alfajores (44787) is RETIRED — use Celo Sepolia (11142220) for testnets.
 */
export const CELO_NETWORK_PRESETS: Record<number, CeloNetworkPreset> = {
  42220: {
    chainId: 42220,
    name: 'celo',
    caip2: 'eip155:42220',
    isTestnet: false,
    defaultRpcUrl: 'https://forno.celo.org',
    blockscoutUrl: 'https://celo.blockscout.com',
    celoscanUrl: 'https://celoscan.io',
    faucetUrl: null,
    x402FacilitatorUrl: 'https://api.x402.celo.org',
    usdmAddress: '0x765DE816845861e75A25fCA122bb6898B8B1282a',
    usdmDecimals: 18,
    usdcAddress: '0xcebA9300f2b948710d2653dD7B07f33A8B32118C',
    usdcDecimals: 6,
    permit2Address: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
    x402ExactPermit2Proxy: '0x402085c248EeA27D92E8b30b2C58ed07f9E20001',
    erc8004IdentityRegistry: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432',
    erc8004ReputationRegistry: '0x8004BAa17C55a88189AE136b182e5fdA19dE9b63',
    selfAgentRegistry: '0xaC3DF9ABf80d0F5c020C06B04Cced27763355944',
    selfHumanProofProvider: '0x4b036aFD959B457A208F676cf44Ea3ef73Ea3E3d',
    selfReputationRegistry: '0x69Da18CF4Ac27121FD99cEB06e38c3DC78F363f4',
    selfValidationRegistry: '0x71a025e0e338EAbcB45154F8b8CA50b41e7A0577',
  },
  11142220: {
    chainId: 11142220,
    name: 'celo-sepolia',
    caip2: 'eip155:11142220',
    isTestnet: true,
    defaultRpcUrl: 'https://forno.celo-sepolia.celo-testnet.org',
    blockscoutUrl: 'https://celo-sepolia.blockscout.com',
    celoscanUrl: null,
    faucetUrl: 'https://faucet.celo.org/celo-sepolia',
    x402FacilitatorUrl: 'https://api.x402.sepolia.celo.org',
    usdmAddress: '0xdE9e4C3ce781b4bA68120d6261cbad65ce0aB00b',
    usdmDecimals: 18,
    usdcAddress: '0x01C5C0122039549AD1493B8220cABEdD739BC44E',
    usdcDecimals: 6,
    permit2Address: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
    x402ExactPermit2Proxy: '0x402085c248EeA27D92E8b30b2C58ed07f9E20001',
    erc8004IdentityRegistry: '0x8004A818BFB912233c491871b3d84c89A494BD9e',
    erc8004ReputationRegistry: '0x8004B663056A597Dffe9eCcC1965A193B7388713',
    selfAgentRegistry: '0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379',
    selfHumanProofProvider: '0x5E61c3051Bf4115F90AacEAE6212bc419f8aBB6c',
    selfReputationRegistry: '0x3Bb0A898C1C0918763afC22ff624131b8F420CC2',
    selfValidationRegistry: '0x84cA20B8A1559F136dA03913dbe6A7F68B6B240B',
  },
};

export const CELO_ALFAJORES_CHAIN_ID = 44787;

export function getCeloPreset(chainId: number): CeloNetworkPreset | null {
  return CELO_NETWORK_PRESETS[chainId] ?? null;
}

export const USDM_X402_RATIONALE =
  'Mento USDm (StableTokenV3) supports EIP-2612 permit ONLY — no EIP-3009 transferWithAuthorization — and is absent from api.x402.celo.org/supported (which settles USDC/USDT/USAT). Meter8004 bridges USDm into x402 via EIP-712 vouchers + escrow-with-receipt, Permit2 compatibility, ERC-8004 identity, and Self Agent ID freshness verification.';
