// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { Script, console2 } from "forge-std/Script.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { Meter8004Settlement } from "../src/Meter8004Settlement.sol";

/**
 * @title SmokeTestMeter8004
 * @notice Runs a tiny, real, verifiable Rail B escrow round-trip (`approve -> openEscrow ->
 *         submitReceipt -> releaseEscrow`) on a live Celo deployment so Prezenti reviewers
 *         can verify on-chain settlement transactions immediately after deployment.
 * @dev ZERO hardcoded private keys. Broadcast using `--account <keystore>`, `--ledger`,
 *      or `--private-key` CLI flag.
 *
 *      Required env vars:
 *        - SETTLEMENT_CONTRACT
 *        - USDM_ADDRESS (or USDC address if allowlisted)
 *      Optional env vars:
 *        - AMOUNT (default: 10000000000000000 = 0.01 USDm)
 *        - PROVIDER_AGENT_ID (default: 0)
 *        - CLIENT_AGENT_ID (default: 0)
 *        - PAY_TO (default: msg.sender, so a single wallet can execute all 3 escrow steps)
 *        - TASK_LABEL (default: "meter8004-mainnet-smoke-v1")
 *        - ATTEST_REPUTATION (default: false; requires PROVIDER_AGENT_ID != 0)
 */
contract SmokeTestMeter8004 is Script {
    uint256 internal constant CELO_MAINNET_CHAIN_ID = 42_220;
    uint256 internal constant CELO_SEPOLIA_CHAIN_ID = 11_142_220;
    uint256 internal constant ANVIL_CHAIN_ID = 31_337;

    error UnsupportedChainId(uint256 chainId);

    function run() external returns (bytes32 escrowId) {
        bool allowLocal = vm.envOr("ALLOW_LOCAL_DEPLOY", false);
        if (
            block.chainid != CELO_MAINNET_CHAIN_ID && block.chainid != CELO_SEPOLIA_CHAIN_ID
                && !(allowLocal && block.chainid == ANVIL_CHAIN_ID)
        ) {
            revert UnsupportedChainId(block.chainid);
        }

        Meter8004Settlement router = Meter8004Settlement(vm.envAddress("SETTLEMENT_CONTRACT"));
        address token = vm.envAddress("USDM_ADDRESS");
        uint256 amount = vm.envOr("AMOUNT", uint256(1e16)); // 0.01 USDm
        uint256 providerAgentId = vm.envOr("PROVIDER_AGENT_ID", uint256(0));
        string memory taskLabel = vm.envOr("TASK_LABEL", string("meter8004-mainnet-smoke-v1"));
        address payTo = vm.envAddress("PAY_TO");

        Meter8004Settlement.EscrowParams memory params = Meter8004Settlement.EscrowParams({
            taskId: keccak256(abi.encodePacked(taskLabel, block.timestamp)),
            payTo: payTo,
            arbiter: address(0),
            token: token,
            clientAgentId: vm.envOr("CLIENT_AGENT_ID", uint256(0)),
            providerAgentId: providerAgentId,
            resourceHash: keccak256(bytes("POST /api/x402/risk-score")),
            amount: amount,
            deadline: uint64(block.timestamp + 1 hours),
            challengeWindow: 300
        });

        vm.startBroadcast();
        IERC20(token).approve(address(router), amount);
        escrowId = router.openEscrow(params);
        _maybeCompleteSelfSmoke(
            router,
            escrowId,
            keccak256(abi.encodePacked("receipt:", taskLabel, block.timestamp)),
            providerAgentId,
            vm.envOr("ATTEST_REPUTATION", false)
        );
        vm.stopBroadcast();

        console2.log("Smoke test complete on chainId:", block.chainid);
        console2.log("  escrowId:", vm.toString(escrowId));
        console2.log("  token:", token);
        console2.log("  amount:", amount);
        console2.log("  payTo:", payTo);
    }

    function _maybeCompleteSelfSmoke(
        Meter8004Settlement router,
        bytes32 escrowId,
        bytes32 receiptHash,
        uint256 providerAgentId,
        bool attestRep
    ) internal {
        Meter8004Settlement.Escrow memory opened = router.getEscrow(escrowId);
        if (opened.provider == opened.payer) {
            router.submitReceipt(escrowId, receiptHash);
            router.releaseEscrow(escrowId);
            if (attestRep && providerAgentId != 0) {
                router.attestEscrowFeedback(escrowId, 100, 0, "/api/x402/risk-score", "");
            }
        }
    }
}
