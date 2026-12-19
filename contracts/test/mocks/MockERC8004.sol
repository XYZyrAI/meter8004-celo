// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { IERC8004IdentityRegistry, IERC8004ReputationRegistry } from "../../src/interfaces/IERC8004.sol";
import { ISelfAgentVerifier } from "../../src/interfaces/ISelfAgentVerifier.sol";

/**
 * @title MockERC8004IdentityRegistry
 * @notice Minimal mock mirroring canonical ERC-8004 IdentityRegistryUpgradeable v2.0.0.
 * @dev FOR TESTS ONLY.
 */
contract MockERC8004IdentityRegistry is IERC8004IdentityRegistry {
    uint256 public nextAgentId = 1;
    mapping(uint256 => address) private _owners;
    mapping(uint256 => address) private _wallets;
    mapping(uint256 => string) private _uris;
    mapping(uint256 => mapping(string => bytes)) private _metadata;

    error NonexistentAgent(uint256 agentId);

    function registerAgent(address owner, address wallet, string memory uri)
        external
        returns (uint256 agentId)
    {
        agentId = nextAgentId++;
        _owners[agentId] = owner;
        _wallets[agentId] = wallet;
        _uris[agentId] = uri;
        emit Registered(agentId, uri, owner);
    }

    function setAgentWalletMock(uint256 agentId, address newWallet) external {
        _wallets[agentId] = newWallet;
    }

    function ownerOf(uint256 agentId) external view returns (address) {
        address o = _owners[agentId];
        if (o == address(0)) revert NonexistentAgent(agentId);
        return o;
    }

    function getAgentWallet(uint256 agentId) external view returns (address) {
        return _wallets[agentId];
    }

    function getMetadata(uint256 agentId, string memory metadataKey)
        external
        view
        returns (bytes memory)
    {
        return _metadata[agentId][metadataKey];
    }

    function setMetadata(uint256 agentId, string memory metadataKey, bytes memory metadataValue)
        external
    {
        _metadata[agentId][metadataKey] = metadataValue;
        emit MetadataSet(agentId, metadataKey, metadataKey, metadataValue);
    }

    function isAuthorizedOrOwner(address spender, uint256 agentId) external view returns (bool) {
        return _owners[agentId] == spender;
    }

    function tokenURI(uint256 agentId) external view returns (string memory) {
        return _uris[agentId];
    }

    function getVersion() external pure returns (string memory) {
        return "2.0.0";
    }
}

/**
 * @title MockERC8004ReputationRegistry
 * @notice Minimal mock mirroring canonical ERC-8004 ReputationRegistryUpgradeable v2.0.0.
 * @dev FOR TESTS ONLY.
 */
contract MockERC8004ReputationRegistry is IERC8004ReputationRegistry {
    struct FeedbackRecord {
        int128 value;
        uint8 valueDecimals;
        string tag1;
        string tag2;
        string endpoint;
        string feedbackURI;
        bytes32 feedbackHash;
        bool isRevoked;
    }

    IERC8004IdentityRegistry public immutable idRegistry;
    mapping(uint256 => mapping(address => uint64)) private _lastIndex;
    mapping(uint256 => mapping(address => mapping(uint64 => FeedbackRecord))) private _records;
    mapping(uint256 => address[]) private _clients;
    mapping(uint256 => mapping(address => bool)) private _seenClient;

    constructor(address identityRegistry_) {
        idRegistry = IERC8004IdentityRegistry(identityRegistry_);
    }

    function getIdentityRegistry() external view returns (address) {
        return address(idRegistry);
    }

    function giveFeedback(
        uint256 agentId,
        int128 value,
        uint8 valueDecimals,
        string calldata tag1,
        string calldata tag2,
        string calldata endpoint,
        string calldata feedbackURI,
        bytes32 feedbackHash
    ) external {
        require(valueDecimals <= 18, "INVALID_DECIMALS");
        require(!idRegistry.isAuthorizedOrOwner(msg.sender, agentId), "SELF_FEEDBACK");

        uint64 idx = ++_lastIndex[agentId][msg.sender];
        if (!_seenClient[agentId][msg.sender]) {
            _seenClient[agentId][msg.sender] = true;
            _clients[agentId].push(msg.sender);
        }

        _records[agentId][msg.sender][idx] = FeedbackRecord({
            value: value,
            valueDecimals: valueDecimals,
            tag1: tag1,
            tag2: tag2,
            endpoint: endpoint,
            feedbackURI: feedbackURI,
            feedbackHash: feedbackHash,
            isRevoked: false
        });

        _emitNewFeedback(agentId, msg.sender, idx);
    }

    function _emitNewFeedback(uint256 agentId, address client, uint64 idx) internal {
        FeedbackRecord storage r = _records[agentId][client][idx];
        emit NewFeedback(
            agentId,
            client,
            idx,
            r.value,
            r.valueDecimals,
            r.tag1,
            r.tag1,
            r.tag2,
            r.endpoint,
            r.feedbackURI,
            r.feedbackHash
        );
    }

    function getLastIndex(uint256 agentId, address clientAddress) external view returns (uint64) {
        return _lastIndex[agentId][clientAddress];
    }

    function readFeedback(uint256 agentId, address clientAddress, uint64 feedbackIndex)
        external
        view
        returns (int128 value, uint8 valueDecimals, string memory tag1, string memory tag2, bool isRevoked)
    {
        FeedbackRecord storage r = _records[agentId][clientAddress][feedbackIndex];
        return (r.value, r.valueDecimals, r.tag1, r.tag2, r.isRevoked);
    }

    function getSummary(
        uint256 agentId,
        address[] calldata clientAddresses,
        string calldata,
        string calldata
    ) external view returns (uint64 count, int128 summaryValue, uint8 summaryValueDecimals) {
        require(clientAddresses.length > 0, "clientAddresses required");
        int256 acc = 0;
        for (uint256 i = 0; i < clientAddresses.length; i++) {
            (uint64 c, int256 sub) = _sumClient(agentId, clientAddresses[i]);
            count += c;
            acc += sub;
        }
        return (count, int128(acc), 0);
    }

    function _sumClient(uint256 agentId, address client)
        internal
        view
        returns (uint64 count, int256 sum)
    {
        uint64 last = _lastIndex[agentId][client];
        for (uint64 j = 1; j <= last; j++) {
            FeedbackRecord storage r = _records[agentId][client][j];
            if (!r.isRevoked) {
                sum += r.value;
                count++;
            }
        }
    }

    function getClients(uint256 agentId) external view returns (address[] memory) {
        return _clients[agentId];
    }

    function getVersion() external pure returns (string memory) {
        return "2.0.0";
    }
}

/**
 * @title MockSelfAgentVerifier
 * @notice Minimal mock mirroring Self Protocol `SelfAgentRegistry` / `IERC8004ProofOfHuman`.
 * @dev FOR TESTS ONLY.
 */
contract MockSelfAgentVerifier is ISelfAgentVerifier {
    struct SelfRecord {
        uint256 agentId;
        bool verified;
        bool hasProof;
        uint256 expiresAt;
        uint256 nullifier;
    }

    mapping(bytes32 => SelfRecord) private _byKey;
    mapping(uint256 => SelfRecord) private _byId;
    mapping(uint256 => uint256) private _nullifierCounts;

    function setVerifiedWallet(
        address wallet,
        uint256 selfAgentId,
        bool verified,
        bool hasProof,
        uint256 expiresAt,
        uint256 nullifier
    ) external {
        bytes32 key = bytes32(uint256(uint160(wallet)));
        SelfRecord memory rec = SelfRecord({
            agentId: selfAgentId,
            verified: verified,
            hasProof: hasProof,
            expiresAt: expiresAt,
            nullifier: nullifier
        });
        _byKey[key] = rec;
        _byId[selfAgentId] = rec;
        if (hasProof && nullifier != 0) {
            _nullifierCounts[nullifier] += 1;
        }
    }

    function hasHumanProof(uint256 agentId) external view returns (bool) {
        return _byId[agentId].hasProof;
    }

    function isProofFresh(uint256 agentId) external view returns (bool) {
        return _byId[agentId].expiresAt > block.timestamp;
    }

    function proofExpiresAt(uint256 agentId) external view returns (uint256) {
        return _byId[agentId].expiresAt;
    }

    function getHumanNullifier(uint256 agentId) external view returns (uint256) {
        return _byId[agentId].nullifier;
    }

    function getAgentCountForHuman(uint256 nullifier) external view returns (uint256) {
        return _nullifierCounts[nullifier];
    }

    function sameHuman(uint256 agentIdA, uint256 agentIdB) external view returns (bool) {
        uint256 na = _byId[agentIdA].nullifier;
        uint256 nb = _byId[agentIdB].nullifier;
        return na != 0 && na == nb;
    }

    function isVerifiedAgent(bytes32 agentKey) external view returns (bool) {
        return _byKey[agentKey].verified;
    }

    function getAgentId(bytes32 agentKey) external view returns (uint256) {
        return _byKey[agentKey].agentId;
    }
}

/**
 * @title MockERC1271Wallet
 * @notice Minimal ERC-1271 smart-account mock for testing contract-wallet voucher signatures.
 * @dev FOR TESTS ONLY.
 */
contract MockERC1271Wallet {
    address public owner;
    bytes4 internal constant MAGIC_VALUE = 0x1626ba7e;

    constructor(address owner_) {
        owner = owner_;
    }

    function isValidSignature(bytes32 hash, bytes memory signature)
        external
        view
        returns (bytes4)
    {
        if (signature.length != 65) return 0xffffffff;
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := mload(add(signature, 32))
            s := mload(add(signature, 64))
            v := byte(0, mload(add(signature, 96)))
        }
        address recovered = ecrecover(hash, v, r, s);
        return recovered == owner ? MAGIC_VALUE : bytes4(0xffffffff);
    }
}
