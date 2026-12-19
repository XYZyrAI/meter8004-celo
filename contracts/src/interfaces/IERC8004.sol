// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title IERC8004IdentityRegistry
 * @notice Verbatim subset of canonical ERC-8004 `IdentityRegistryUpgradeable` (v2.0.0)
 *         deployed on Celo Mainnet (`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`)
 *         and Celo Sepolia (`0x8004A818BFB912233c491871b3d84c89A494BD9e`).
 * @dev Source: https://github.com/erc-8004/erc-8004-contracts
 */
interface IERC8004IdentityRegistry {
    /**
     * @notice Key-value metadata entry used during agent registration.
     */
    struct MetadataEntry {
        string metadataKey;
        bytes metadataValue;
    }

    /// @notice Emitted when a new agent NFT is minted.
    event Registered(uint256 indexed agentId, string agentURI, address indexed owner);

    /// @notice Emitted when metadata is set on an agent.
    event MetadataSet(
        uint256 indexed agentId,
        string indexed indexedMetadataKey,
        string metadataKey,
        bytes metadataValue
    );

    /// @notice Emitted when an agent's registration URI is updated.
    event URIUpdated(uint256 indexed agentId, string newURI, address indexed updatedBy);

    /**
     * @notice Returns the ERC-721 owner of `agentId`. Reverts for nonexistent IDs.
     */
    function ownerOf(uint256 agentId) external view returns (address);

    /**
     * @notice Returns the designated payout/execution wallet for `agentId`.
     * @dev Initialized to the minter address on registration and cleared on ERC-721 transfer.
     */
    function getAgentWallet(uint256 agentId) external view returns (address);

    /**
     * @notice Returns metadata bytes stored under `metadataKey` for `agentId`.
     */
    function getMetadata(uint256 agentId, string memory metadataKey) external view returns (bytes memory);

    /**
     * @notice Returns true if `spender` is the owner or authorized operator for `agentId`.
     */
    function isAuthorizedOrOwner(address spender, uint256 agentId) external view returns (bool);

    /**
     * @notice Returns the registration URI (`agentURI`) for `agentId`.
     */
    function tokenURI(uint256 agentId) external view returns (string memory);

    /**
     * @notice Returns the deployed contract version string (e.g. `"2.0.0"`).
     */
    function getVersion() external pure returns (string memory);
}

/**
 * @title IERC8004ReputationRegistry
 * @notice Verbatim subset of canonical ERC-8004 `ReputationRegistryUpgradeable` (v2.0.0)
 *         deployed on Celo Mainnet (`0x8004BAa17C55a88189AE136b182e5fdA19dE9b63`)
 *         and Celo Sepolia (`0x8004B663056A597Dffe9eCcC1965A193B7388713`).
 * @dev Notes: `giveFeedback` enforces `valueDecimals <= 18`, `|value| <= 1e38`,
 *      1-indexed `feedbackIndex`, and forbids self-feedback
 *      (`!isAuthorizedOrOwner(msg.sender, agentId)`).
 */
interface IERC8004ReputationRegistry {
    /// @notice Emitted when a client submits feedback for an agent.
    event NewFeedback(
        uint256 indexed agentId,
        address indexed clientAddress,
        uint64 feedbackIndex,
        int128 value,
        uint8 valueDecimals,
        string indexed indexedTag1,
        string tag1,
        string tag2,
        string endpoint,
        string feedbackURI,
        bytes32 feedbackHash
    );

    /**
     * @notice Returns the paired `IdentityRegistry` contract address.
     */
    function getIdentityRegistry() external view returns (address);

    /**
     * @notice Submits signed/on-chain feedback for `agentId`.
     */
    function giveFeedback(
        uint256 agentId,
        int128 value,
        uint8 valueDecimals,
        string calldata tag1,
        string calldata tag2,
        string calldata endpoint,
        string calldata feedbackURI,
        bytes32 feedbackHash
    ) external;

    /**
     * @notice Returns the latest 1-indexed feedback count from `clientAddress` for `agentId`.
     */
    function getLastIndex(uint256 agentId, address clientAddress) external view returns (uint64);

    /**
     * @notice Reads a specific feedback record.
     */
    function readFeedback(uint256 agentId, address clientAddress, uint64 feedbackIndex)
        external
        view
        returns (int128 value, uint8 valueDecimals, string memory tag1, string memory tag2, bool isRevoked);

    /**
     * @notice Returns aggregated summary feedback for `agentId` filtered by non-empty `clientAddresses`.
     */
    function getSummary(
        uint256 agentId,
        address[] calldata clientAddresses,
        string calldata tag1,
        string calldata tag2
    ) external view returns (uint64 count, int128 summaryValue, uint8 summaryValueDecimals);

    /**
     * @notice Lists all client addresses that submitted feedback for `agentId`.
     */
    function getClients(uint256 agentId) external view returns (address[] memory);

    /**
     * @notice Returns the deployed contract version string.
     */
    function getVersion() external pure returns (string memory);
}
