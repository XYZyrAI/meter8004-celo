// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title ISelfAgentVerifier
 * @notice Verbatim proof-of-human subset of Self Protocol's `SelfAgentRegistry` /
 *         `IERC8004ProofOfHuman` deployed on Celo Mainnet
 *         (`0xaC3DF9ABf80d0F5c020C06B04Cced27763355944`) and Celo Sepolia
 *         (`0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379`).
 * @dev Note: Self Agent ID IDs live in a separate registry namespace from canonical
 *      ERC-8004 `IdentityRegistry`. Wallet-based verification uses:
 *      `bytes32 key = bytes32(uint256(uint160(wallet)));`
 *      `registry.isVerifiedAgent(key) && registry.isProofFresh(registry.getAgentId(key))`.
 *      Source: https://github.com/selfxyz/self-agent-id
 */
interface ISelfAgentVerifier {
    /**
     * @notice Returns true if `agentId` (in SelfAgentRegistry) holds a verified human proof.
     */
    function hasHumanProof(uint256 agentId) external view returns (bool);

    /**
     * @notice Returns true if the human proof attached to `agentId` has not expired.
     */
    function isProofFresh(uint256 agentId) external view returns (bool);

    /**
     * @notice Returns the unix timestamp when `agentId`'s proof expires.
     */
    function proofExpiresAt(uint256 agentId) external view returns (uint256);

    /**
     * @notice Returns the scoped anonymous human nullifier for `agentId`.
     */
    function getHumanNullifier(uint256 agentId) external view returns (uint256);

    /**
     * @notice Returns the number of registered agents linked to `nullifier`.
     */
    function getAgentCountForHuman(uint256 nullifier) external view returns (uint256);

    /**
     * @notice Returns true if both Self agent IDs were verified by the same human.
     */
    function sameHuman(uint256 agentIdA, uint256 agentIdB) external view returns (bool);

    /**
     * @notice Returns true if `agentKey` (`bytes32(uint256(uint160(wallet)))`) is verified.
     */
    function isVerifiedAgent(bytes32 agentKey) external view returns (bool);

    /**
     * @notice Returns the Self `agentId` mapped to `agentKey`.
     */
    function getAgentId(bytes32 agentKey) external view returns (uint256);
}
