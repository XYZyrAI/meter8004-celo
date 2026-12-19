// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { Script, console2 } from "forge-std/Script.sol";
import { Meter8004Settlement } from "../src/Meter8004Settlement.sol";

/**
 * @title DeployMeter8004
 * @notice Environment-driven deployment script for {Meter8004Settlement} on Celo Mainnet (42220)
 *         and Celo Sepolia Testnet (11142220). Note: Alfajores (44787) is retired and rejected.
 * @dev ZERO hardcoded private keys. Broadcast using `--account <keystore>`, `--ledger`,
 *      or `--private-key` CLI flag at deploy time.
 *
 *      Required env vars:
 *        - USDM_ADDRESS
 *        - ERC8004_IDENTITY_REGISTRY
 *        - ERC8004_REPUTATION_REGISTRY
 *        - OWNER_ADDRESS
 *      Optional env vars:
 *        - SELF_AGENT_VERIFIER (default: address(0))
 *        - FEE_RECIPIENT (default: address(0))
 *        - FEE_BPS (default: 0)
 *        - EXTRA_ALLOWED_TOKEN (e.g. Circle USDC on Celo; default: address(0))
 *        - DEFAULT_ARBITER (default: address(0))
 *        - ALLOW_LOCAL_DEPLOY (default: false; permits chainid 31337 for local Anvil testing)
 */
contract DeployMeter8004 is Script {
    uint256 internal constant CELO_MAINNET_CHAIN_ID = 42_220;
    uint256 internal constant CELO_SEPOLIA_CHAIN_ID = 11_142_220;
    uint256 internal constant ANVIL_CHAIN_ID = 31_337;

    error UnsupportedChainId(uint256 chainId);

    function run() external returns (Meter8004Settlement settlement) {
        bool allowLocal = vm.envOr("ALLOW_LOCAL_DEPLOY", false);
        if (
            block.chainid != CELO_MAINNET_CHAIN_ID && block.chainid != CELO_SEPOLIA_CHAIN_ID
                && !(allowLocal && block.chainid == ANVIL_CHAIN_ID)
        ) {
            revert UnsupportedChainId(block.chainid);
        }

        address usdm = vm.envAddress("USDM_ADDRESS");
        address identityRegistry = vm.envAddress("ERC8004_IDENTITY_REGISTRY");
        address reputationRegistry = vm.envAddress("ERC8004_REPUTATION_REGISTRY");
        address selfAgentVerifier = vm.envOr("SELF_AGENT_VERIFIER", address(0));
        address owner = vm.envAddress("OWNER_ADDRESS");
        address feeRecipient = vm.envOr("FEE_RECIPIENT", address(0));
        uint256 feeBpsRaw = vm.envOr("FEE_BPS", uint256(0));
        require(feeBpsRaw <= type(uint16).max, "FEE_BPS_OVERFLOW");
        uint16 feeBps = uint16(feeBpsRaw);

        address extraToken = vm.envOr("EXTRA_ALLOWED_TOKEN", address(0));
        address defaultArbiter = vm.envOr("DEFAULT_ARBITER", address(0));

        console2.log("Deploying Meter8004Settlement...");
        console2.log("  chainId:", block.chainid);
        console2.log("  usdm:", usdm);
        console2.log("  identityRegistry:", identityRegistry);
        console2.log("  reputationRegistry:", reputationRegistry);
        console2.log("  selfAgentVerifier:", selfAgentVerifier);
        console2.log("  owner:", owner);
        console2.log("  feeRecipient:", feeRecipient);
        console2.log("  feeBps:", feeBps);

        vm.startBroadcast();

        settlement = new Meter8004Settlement(
            usdm, identityRegistry, reputationRegistry, selfAgentVerifier, owner, feeRecipient, feeBps
        );

        // Optional post-deploy config (only runs cleanly when broadcaster == owner)
        if (extraToken != address(0)) {
            settlement.setAllowedToken(extraToken, true);
            console2.log("  allowlisted extraToken:", extraToken);
        }
        if (defaultArbiter != address(0)) {
            settlement.setDefaultArbiter(defaultArbiter);
            console2.log("  configured defaultArbiter:", defaultArbiter);
        }

        vm.stopBroadcast();

        console2.log("Meter8004Settlement deployed at:", address(settlement));
        console2.log("EIP-712 domainSeparator:", vm.toString(settlement.domainSeparator()));
    }
}
