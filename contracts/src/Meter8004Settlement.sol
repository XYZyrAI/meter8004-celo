// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { Ownable } from "@openzeppelin/contracts/access/Ownable.sol";
import { Ownable2Step } from "@openzeppelin/contracts/access/Ownable2Step.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import { EIP712 } from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import { SignatureChecker } from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

import { IERC20PermitMinimal } from "./interfaces/IERC20Minimal.sol";
import { IERC8004IdentityRegistry, IERC8004ReputationRegistry } from "./interfaces/IERC8004.sol";
import { ISelfAgentVerifier } from "./interfaces/ISelfAgentVerifier.sol";

/**
 * @title Meter8004Settlement
 * @notice Non-custodial USDm-denominated x402 agent-to-agent settlement and receipt-verified
 *         escrow router keyed to canonical ERC-8004 `agentId`s, with optional Self Protocol
 *         Agent ID proof-of-human gating and settlement-backed ERC-8004 reputation attestation.
 * @dev Bridges two real ecosystem gaps on Celo:
 *      1. Mento USDm (`StableTokenV3`) supports EIP-2612 `permit` but NOT EIP-3009, so it is
 *         not supported natively by `api.x402.celo.org`. `settleVoucherWithPermit` and
 *         `openEscrowWithPermit` unlock single-transaction EIP-2612 gasless/facilitated USDm flows.
 *      2. Standard x402 provides immediate atomic settlement with no escrow, receipt proofs,
 *         challenge window, or arbiter dispute resolution. Rail B adds deterministic task escrow
 *         plus optional ERC-8004 `ReputationRegistry.giveFeedback` attestation.
 *
 *      Security properties:
 *      - Zero proxy/upgrade complexity; `usdm` is immutable.
 *      - Zero admin token-sweep or escrow withdrawal backdoors (100% non-custodial).
 *      - `feeBps` hard-capped at `MAX_FEE_BPS = 500` (5%) and snapshotted at escrow open time.
 *      - `pause()` halts new inflows (`settleVoucher*`, `openEscrow*`) ONLY; active escrow
 *        receipts, releases, refunds, disputes, and resolutions remain live so funds never lock.
 *      - EIP-712 `hashTypedDataV4` uses dynamic `block.chainid` via OZ `EIP712` (fork-safe).
 *      - `SignatureChecker.isValidSignatureNow` supports both EOAs and EIP-1271 smart accounts.
 *      - Replay protection is scoped per `(payer, requestId)` to prevent cross-payer griefing.
 */
contract Meter8004Settlement is Ownable2Step, Pausable, ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;

    // -------------------------------------------------------------------------
    // Constants & Immutables
    // -------------------------------------------------------------------------

    /// @notice Basis-points denominator (100% = 10_000 bps).
    uint256 public constant BPS_DENOMINATOR = 10_000;

    /// @notice Hard ceiling for protocol fee (5.00%).
    uint16 public constant MAX_FEE_BPS = 500;

    /// @notice EIP-712 typehash for metered x402 payment vouchers.
    bytes32 public constant VOUCHER_TYPEHASH = keccak256(
        "PaymentVoucher(address payer,address payTo,address token,uint256 clientAgentId,uint256 providerAgentId,bytes32 resourceHash,bytes32 requestId,uint256 amount,uint256 deadline)"
    );

    /// @notice Default ERC-8004 reputation tag1 written by `attestEscrowFeedback`.
    string public constant REPUTATION_TAG_PROTOCOL = "meter8004";

    /// @notice Default ERC-8004 reputation tag2 written by `attestEscrowFeedback`.
    string public constant REPUTATION_TAG_RAIL = "escrow-settled";

    /// @notice Immutable ERC-20 settlement token (Mento USDm on Celo; compatible with any ERC-20).
    IERC20 public immutable usdm;

    // -------------------------------------------------------------------------
    // Data Structures
    // -------------------------------------------------------------------------

    /**
     * @notice Signed voucher authorizing an immediate metered x402 settlement (Rail A).
     * @param payer Wallet whose token balance & allowance are debited and signature is verified.
     * @param payTo Explicit payout recipient, or `address(0)` to resolve `providerAgentId`'s
     *              ERC-8004 wallet via `identityRegistry.getAgentWallet(providerAgentId)`.
     * @param token Allowlisted ERC-20 settlement token (e.g. Mento USDm or Circle USDC).
     *              Passing `address(0)` resolves to the immutable default `usdm`.
     * @param clientAgentId Caller's canonical ERC-8004 `agentId` (`0` if unregistered and optional).
     * @param providerAgentId Provider's canonical ERC-8004 `agentId`.
     * @param resourceHash Keccak256 digest of the paid API resource/endpoint descriptor.
     * @param requestId Payer-scoped unique nonce protecting against voucher replay.
     * @param amount Gross settlement amount in token base units (e.g. 18 dec USDm, 6 dec USDC).
     * @param deadline Unix timestamp after which the voucher is invalid.
     */
    struct PaymentVoucher {
        address payer;
        address payTo;
        address token;
        uint256 clientAgentId;
        uint256 providerAgentId;
        bytes32 resourceHash;
        bytes32 requestId;
        uint256 amount;
        uint256 deadline;
    }

    /**
     * @notice Input parameters for opening a receipt-verified task escrow (Rail B).
     * @param taskId Caller-scoped unique identifier used to derive `escrowId`.
     * @param payTo Explicit provider payout address, or `address(0)` to resolve `providerAgentId`.
     * @param arbiter Optional dispute arbiter (`address(0)` falls back to `defaultArbiter`).
     * @param token Allowlisted ERC-20 settlement token (`address(0)` resolves to default `usdm`).
     * @param clientAgentId Payer's canonical ERC-8004 `agentId` (`0` if unregistered and optional).
     * @param providerAgentId Provider's canonical ERC-8004 `agentId`.
     * @param resourceHash Keccak256 digest of the task specification / SLA.
     * @param amount Gross escrowed amount in token base units.
     * @param deadline Unix timestamp by which the provider must submit a receipt.
     * @param challengeWindow Seconds after receipt submission during which disputes are open
     *                        and before permissionless auto-release becomes eligible.
     */
    struct EscrowParams {
        bytes32 taskId;
        address payTo;
        address arbiter;
        address token;
        uint256 clientAgentId;
        uint256 providerAgentId;
        bytes32 resourceHash;
        uint256 amount;
        uint64 deadline;
        uint64 challengeWindow;
    }

    /// @notice Lifecycle state of an escrow record.
    enum EscrowStatus {
        None,
        Funded,
        ReceiptSubmitted,
        Disputed,
        Released,
        Refunded,
        Resolved
    }

    /// @notice Stored state of a task escrow.
    struct Escrow {
        address payer;
        address provider;
        address arbiter;
        address token;
        uint256 clientAgentId;
        uint256 providerAgentId;
        uint256 amount;
        uint64 deadline;
        uint64 challengeWindow;
        uint64 receiptSubmittedAt;
        uint16 feeBps;
        EscrowStatus status;
        bool reputationAttested;
        bytes32 resourceHash;
        bytes32 receiptHash;
    }

    // -------------------------------------------------------------------------
    // State Variables
    // -------------------------------------------------------------------------

    /// @notice Canonical ERC-8004 IdentityRegistry proxy (optional if `enforceRegistry == false`).
    IERC8004IdentityRegistry public identityRegistry;

    /// @notice Canonical ERC-8004 ReputationRegistry proxy (used for optional attestation).
    IERC8004ReputationRegistry public reputationRegistry;

    /// @notice Self Protocol `SelfAgentRegistry` verifier proxy (optional).
    ISelfAgentVerifier public selfAgentVerifier;

    /// @notice Protocol fee recipient receiving fees when `feeBps > 0`.
    address public feeRecipient;

    /// @notice Default dispute arbiter used when `EscrowParams.arbiter == address(0)`.
    address public defaultArbiter;

    /// @notice Current protocol fee in basis points (capped at `MAX_FEE_BPS`).
    uint16 public feeBps;

    /// @notice When true, settlements require `providerAgentId` (and non-zero `clientAgentId`)
    ///         to exist in `identityRegistry` with a non-zero provider wallet.
    bool public enforceRegistry;

    /// @notice When true, resolved provider payout wallet must pass live Self Agent ID
    ///         proof-of-human verification and freshness check.
    bool public requireSelfVerification;

    /// @notice Allowlisted ERC-20 settlement tokens (default `usdm` is permanently enabled).
    mapping(address token => bool allowed) public allowedTokens;

    /// @notice Total token base units currently locked in unsettled escrows, keyed by token.
    mapping(address token => uint256 amount) public totalEscrowedByToken;

    /// @notice Replay-protection map scoped per `(payer, requestId)`.
    mapping(address payer => mapping(bytes32 requestId => bool used)) public usedRequestIds;

    /// @notice Escrow records keyed by deterministic `escrowId`.
    mapping(bytes32 escrowId => Escrow escrow) private _escrows;

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    /// @notice Emitted on successful Rail A metered x402 voucher settlement.
    event PaymentSettled(
        bytes32 indexed settlementId,
        bytes32 indexed requestId,
        address indexed payer,
        address payTo,
        address token,
        uint256 clientAgentId,
        uint256 providerAgentId,
        bytes32 resourceHash,
        uint256 grossAmount,
        uint256 feeAmount,
        uint256 netAmount
    );

    /// @notice Emitted when a new Rail B escrow is funded.
    event EscrowOpened(
        bytes32 indexed escrowId,
        bytes32 indexed taskId,
        address indexed payer,
        address provider,
        address arbiter,
        address token,
        uint256 clientAgentId,
        uint256 providerAgentId,
        bytes32 resourceHash,
        uint256 amount,
        uint16 feeBps,
        uint64 deadline,
        uint64 challengeWindow
    );

    /// @notice Emitted when a provider posts an execution receipt hash.
    event ReceiptSubmitted(
        bytes32 indexed escrowId,
        address indexed provider,
        bytes32 receiptHash,
        uint64 submittedAt
    );

    /// @notice Emitted when escrow funds are released to the provider.
    event EscrowReleased(
        bytes32 indexed escrowId,
        address indexed releasedBy,
        address indexed provider,
        bytes32 receiptHash,
        uint256 grossAmount,
        uint256 feeAmount,
        uint256 netAmount
    );

    /// @notice Emitted when an expired unfunded-receipt escrow is refunded to the payer.
    event EscrowRefunded(bytes32 indexed escrowId, address indexed payer, uint256 amount);

    /// @notice Emitted when payer or provider raises a dispute during the challenge window.
    event EscrowDisputed(bytes32 indexed escrowId, address indexed disputedBy, bytes32 reasonHash);

    /// @notice Emitted when the escrow arbiter splits disputed funds.
    event DisputeResolved(
        bytes32 indexed escrowId,
        address indexed arbiter,
        uint256 providerGrossAmount,
        uint256 providerFeeAmount,
        uint256 providerNetAmount,
        uint256 payerRefundAmount,
        bytes32 resolutionHash
    );

    /// @notice Emitted when a payer writes settlement-backed feedback to ERC-8004 ReputationRegistry.
    event EscrowFeedbackAttested(
        bytes32 indexed escrowId,
        uint256 indexed providerAgentId,
        address indexed payer,
        int128 value,
        uint8 valueDecimals,
        string feedbackURI,
        bytes32 feedbackHash
    );

    /// @notice Emitted when protocol fee configuration changes.
    event FeeConfigUpdated(address indexed feeRecipient, uint16 feeBps);

    /// @notice Emitted when external registry/verifier addresses change.
    event RegistriesUpdated(
        address indexed identityRegistry,
        address indexed reputationRegistry,
        address indexed selfAgentVerifier
    );

    /// @notice Emitted when default dispute arbiter changes.
    event DefaultArbiterUpdated(address indexed arbiter);

    /// @notice Emitted when verification policy toggles change.
    event VerificationPolicyUpdated(bool enforceRegistry, bool requireSelfVerification);

    /// @notice Emitted when an ERC-20 settlement token is allowlisted or disabled.
    event AllowedTokenUpdated(address indexed token, bool allowed);

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error ZeroAddress();
    error ZeroAmount();
    error InvalidDeadline();
    error InvalidFeeBps(uint16 feeBps);
    error InvalidFeeRecipient();
    error InvalidSignature();
    error VoucherExpired(uint256 deadline, uint256 currentTimestamp);
    error RequestAlreadyUsed(address payer, bytes32 requestId);
    error RegistryNotConfigured();
    error SelfVerifierNotConfigured();
    error UnknownAgent(uint256 agentId);
    error InvalidAgentWallet(uint256 agentId);
    error SelfVerificationFailed(address wallet);
    error EscrowAlreadyExists(bytes32 escrowId);
    error EscrowNotFound(bytes32 escrowId);
    error InvalidEscrowStatus(EscrowStatus current);
    error InvalidReceiptHash();
    error UnauthorizedCaller();
    error DeadlineNotReached(uint256 deadline, uint256 currentTimestamp);
    error DeadlinePassed(uint256 deadline, uint256 currentTimestamp);
    error ChallengeWindowNotElapsed(uint256 releaseAt, uint256 currentTimestamp);
    error ChallengeWindowElapsed(uint256 expiresAt, uint256 currentTimestamp);
    error NoArbiterConfigured();
    error InvalidSplitAmount(uint256 providerAmount, uint256 totalAmount);
    error ReputationAlreadyAttested(bytes32 escrowId);
    error ProviderAgentIdMissing();
    error TokenNotAllowed(address token);
    error CannotDisableDefaultToken();

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    /**
     * @notice Deploys a new {Meter8004Settlement} router with zero hardcoded live addresses.
     * @param usdm_ ERC-20 settlement token (Mento USDm on Celo).
     * @param identityRegistry_ Canonical ERC-8004 IdentityRegistry proxy (may be `address(0)` until set).
     * @param reputationRegistry_ Canonical ERC-8004 ReputationRegistry proxy (may be `address(0)` until set).
     * @param selfAgentVerifier_ Optional Self Protocol `SelfAgentRegistry` verifier (`address(0)` disables).
     * @param owner_ Initial contract owner (supports 2-step ownership transfer).
     * @param feeRecipient_ Fee recipient address (required if `feeBps_ > 0`).
     * @param feeBps_ Initial protocol fee in bps (0..500; default recommended: 0).
     */
    constructor(
        address usdm_,
        address identityRegistry_,
        address reputationRegistry_,
        address selfAgentVerifier_,
        address owner_,
        address feeRecipient_,
        uint16 feeBps_
    ) Ownable(owner_) EIP712("Meter8004Settlement", "1") {
        if (usdm_ == address(0) || owner_ == address(0)) revert ZeroAddress();
        if (feeBps_ > MAX_FEE_BPS) revert InvalidFeeBps(feeBps_);
        if (feeBps_ > 0 && feeRecipient_ == address(0)) revert InvalidFeeRecipient();

        usdm = IERC20(usdm_);
        identityRegistry = IERC8004IdentityRegistry(identityRegistry_);
        reputationRegistry = IERC8004ReputationRegistry(reputationRegistry_);
        selfAgentVerifier = ISelfAgentVerifier(selfAgentVerifier_);
        feeRecipient = feeRecipient_;
        feeBps = feeBps_;
        allowedTokens[usdm_] = true;

        emit RegistriesUpdated(identityRegistry_, reputationRegistry_, selfAgentVerifier_);
        emit FeeConfigUpdated(feeRecipient_, feeBps_);
        emit AllowedTokenUpdated(usdm_, true);
    }

    // -------------------------------------------------------------------------
    // Rail A: Direct Metered x402 Voucher Settlement
    // -------------------------------------------------------------------------

    /**
     * @notice Settles an EIP-712 signed metered x402 payment voucher immediately using existing
     *         ERC-20 allowance. May be submitted by the payer, provider, or any x402 facilitator.
     * @param voucher Signed payment voucher struct.
     * @param signature EOA ECDSA or ERC-1271 smart-account signature from `voucher.payer`.
     * @return settlementId Deterministic keccak256 identifier emitted in {PaymentSettled}.
     */
    function settleVoucher(PaymentVoucher calldata voucher, bytes calldata signature)
        external
        nonReentrant
        whenNotPaused
        returns (bytes32 settlementId)
    {
        return _settleVoucher(voucher, signature);
    }

    /**
     * @notice Executes an EIP-2612 `permit` for Mento USDm (or compatible token) and settles
     *         the signed x402 voucher in a single transaction.
     * @dev Wraps `permit` in `try/catch` per OpenZeppelin guidance so mempool front-running
     *      of a valid permit signature cannot DoS settlement; `safeTransferFrom` enforces
     *      the final allowance.
     * @param voucher Signed payment voucher struct.
     * @param signature EOA ECDSA or ERC-1271 signature from `voucher.payer`.
     * @param permitDeadline EIP-2612 permit expiration timestamp.
     * @param v ECDSA recovery byte for EIP-2612 permit.
     * @param r ECDSA `r` value for EIP-2612 permit.
     * @param s ECDSA `s` value for EIP-2612 permit.
     * @return settlementId Deterministic keccak256 identifier emitted in {PaymentSettled}.
     */
    function settleVoucherWithPermit(
        PaymentVoucher calldata voucher,
        bytes calldata signature,
        uint256 permitDeadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant whenNotPaused returns (bytes32 settlementId) {
        if (voucher.payer == address(0)) revert ZeroAddress();
        address token = _resolveToken(voucher.token);
        try IERC20PermitMinimal(token).permit(
            voucher.payer, address(this), voucher.amount, permitDeadline, v, r, s
        ) { } catch { }
        return _settleVoucher(voucher, signature);
    }

    function _settleVoucher(PaymentVoucher calldata voucher, bytes calldata signature)
        internal
        returns (bytes32 settlementId)
    {
        if (voucher.payer == address(0)) revert ZeroAddress();
        if (voucher.amount == 0) revert ZeroAmount();
        if (block.timestamp > voucher.deadline) {
            revert VoucherExpired(voucher.deadline, block.timestamp);
        }
        if (usedRequestIds[voucher.payer][voucher.requestId]) {
            revert RequestAlreadyUsed(voucher.payer, voucher.requestId);
        }

        address token = _resolveToken(voucher.token);

        bytes32 digest = hashVoucher(voucher);
        if (!SignatureChecker.isValidSignatureNow(voucher.payer, digest, signature)) {
            revert InvalidSignature();
        }

        address recipient = _resolveAndVerifyAgents(
            voucher.payTo, voucher.clientAgentId, voucher.providerAgentId
        );

        // Effects before interactions
        usedRequestIds[voucher.payer][voucher.requestId] = true;

        (uint256 feeAmount, uint256 netAmount) = _computeFee(voucher.amount, feeBps);

        settlementId = keccak256(
            abi.encode(
                block.chainid,
                address(this),
                token,
                voucher.payer,
                voucher.requestId,
                voucher.resourceHash,
                voucher.providerAgentId,
                voucher.amount
            )
        );

        // Non-custodial pull-and-split transfer directly to provider (and fee recipient if > 0)
        // Emit before external calls (atomically reverted if transfer fails; preserves log order)
        _emitPaymentSettled(settlementId, voucher, recipient, token, feeAmount, netAmount);
        if (feeAmount > 0) {
            IERC20(token).safeTransferFrom(voucher.payer, feeRecipient, feeAmount);
        }
        IERC20(token).safeTransferFrom(voucher.payer, recipient, netAmount);
    }

    function _emitPaymentSettled(
        bytes32 settlementId,
        PaymentVoucher calldata voucher,
        address recipient,
        address token,
        uint256 feeAmount,
        uint256 netAmount
    ) internal {
        emit PaymentSettled(
            settlementId,
            voucher.requestId,
            voucher.payer,
            recipient,
            token,
            voucher.clientAgentId,
            voucher.providerAgentId,
            voucher.resourceHash,
            voucher.amount,
            feeAmount,
            netAmount
        );
    }

    // -------------------------------------------------------------------------
    // Rail B: Escrow-with-Receipt Settlement
    // -------------------------------------------------------------------------

    /**
     * @notice Locks USDm into a receipt-verified task escrow using existing ERC-20 allowance.
     * @param params Escrow task specification and timing parameters.
     * @return escrowId Deterministic identifier `keccak256(abi.encode(address(this), msg.sender, params.taskId))`.
     */
    function openEscrow(EscrowParams calldata params)
        external
        nonReentrant
        whenNotPaused
        returns (bytes32 escrowId)
    {
        return _openEscrow(params);
    }

    /**
     * @notice Executes an EIP-2612 `permit` for USDm and opens a receipt-verified escrow in one tx.
     * @dev Wraps `permit` in `try/catch` to prevent front-run griefing DoS.
     * @param params Escrow task specification and timing parameters.
     * @param permitDeadline EIP-2612 permit expiration timestamp.
     * @param v ECDSA recovery byte for EIP-2612 permit.
     * @param r ECDSA `r` value for EIP-2612 permit.
     * @param s ECDSA `s` value for EIP-2612 permit.
     * @return escrowId Deterministic identifier for the newly opened escrow.
     */
    function openEscrowWithPermit(
        EscrowParams calldata params,
        uint256 permitDeadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant whenNotPaused returns (bytes32 escrowId) {
        address token = _resolveToken(params.token);
        try IERC20PermitMinimal(token).permit(
            msg.sender, address(this), params.amount, permitDeadline, v, r, s
        ) { } catch { }
        return _openEscrow(params);
    }

    function _openEscrow(EscrowParams calldata params) internal returns (bytes32 escrowId) {
        if (params.amount == 0) revert ZeroAmount();
        if (params.deadline <= block.timestamp) revert InvalidDeadline();

        address token = _resolveToken(params.token);
        escrowId = computeEscrowId(msg.sender, params.taskId);
        if (_escrows[escrowId].status != EscrowStatus.None) {
            revert EscrowAlreadyExists(escrowId);
        }

        address provider = _resolveAndVerifyAgents(
            params.payTo, params.clientAgentId, params.providerAgentId
        );
        address arbiter = params.arbiter != address(0) ? params.arbiter : defaultArbiter;
        uint16 snapFeeBps = feeBps;

        _escrows[escrowId] = Escrow({
            payer: msg.sender,
            provider: provider,
            arbiter: arbiter,
            token: token,
            clientAgentId: params.clientAgentId,
            providerAgentId: params.providerAgentId,
            amount: params.amount,
            deadline: params.deadline,
            challengeWindow: params.challengeWindow,
            receiptSubmittedAt: 0,
            feeBps: snapFeeBps,
            status: EscrowStatus.Funded,
            reputationAttested: false,
            resourceHash: params.resourceHash,
            receiptHash: bytes32(0)
        });
        totalEscrowedByToken[token] += params.amount;

        _emitEscrowOpened(escrowId, params.taskId);
        IERC20(token).safeTransferFrom(msg.sender, address(this), params.amount);
    }

    function _emitEscrowOpened(bytes32 escrowId, bytes32 taskId) internal {
        Escrow storage e = _escrows[escrowId];
        emit EscrowOpened(
            escrowId,
            taskId,
            e.payer,
            e.provider,
            e.arbiter,
            e.token,
            e.clientAgentId,
            e.providerAgentId,
            e.resourceHash,
            e.amount,
            e.feeBps,
            e.deadline,
            e.challengeWindow
        );
    }

    /**
     * @notice Posts a non-zero execution receipt hash before the escrow task deadline.
     *         Remains active even while paused so in-flight work can complete safely.
     * @param escrowId Escrow identifier returned by {openEscrow}.
     * @param receiptHash Keccak256 digest of the delivered output/proof artifact.
     */
    function submitReceipt(bytes32 escrowId, bytes32 receiptHash) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        if (e.status == EscrowStatus.None) revert EscrowNotFound(escrowId);
        if (e.status != EscrowStatus.Funded) revert InvalidEscrowStatus(e.status);
        if (msg.sender != e.provider) revert UnauthorizedCaller();
        if (block.timestamp > e.deadline) revert DeadlinePassed(e.deadline, block.timestamp);
        if (receiptHash == bytes32(0)) revert InvalidReceiptHash();

        e.receiptHash = receiptHash;
        e.receiptSubmittedAt = uint64(block.timestamp);
        e.status = EscrowStatus.ReceiptSubmitted;

        emit ReceiptSubmitted(escrowId, msg.sender, receiptHash, uint64(block.timestamp));
    }

    /**
     * @notice Releases escrowed USDm to the provider.
     *         - Payer may release early while `Funded` or immediately after `ReceiptSubmitted`.
     *         - Anyone (including the provider) may auto-release after `receiptSubmittedAt + challengeWindow`
     *           once undisputed.
     *         Remains active even while paused so funds are never trapped.
     * @param escrowId Escrow identifier to release.
     */
    function releaseEscrow(bytes32 escrowId) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        if (e.status == EscrowStatus.None) revert EscrowNotFound(escrowId);

        if (e.status == EscrowStatus.Funded) {
            if (msg.sender != e.payer) revert UnauthorizedCaller();
        } else if (e.status == EscrowStatus.ReceiptSubmitted) {
            uint256 releaseAt = uint256(e.receiptSubmittedAt) + uint256(e.challengeWindow);
            if (msg.sender != e.payer && block.timestamp < releaseAt) {
                revert ChallengeWindowNotElapsed(releaseAt, block.timestamp);
            }
        } else {
            revert InvalidEscrowStatus(e.status);
        }

        // Effects before interactions
        uint256 grossAmount = e.amount;
        uint16 snapFeeBps = e.feeBps;
        address provider = e.provider;
        address token = e.token;
        bytes32 receiptHash = e.receiptHash;
        e.status = EscrowStatus.Released;
        totalEscrowedByToken[token] -= grossAmount;

        (uint256 feeAmount, uint256 netAmount) = _computeFee(grossAmount, snapFeeBps);
        emit EscrowReleased(
            escrowId, msg.sender, provider, receiptHash, grossAmount, feeAmount, netAmount
        );
        if (feeAmount > 0) {
            IERC20(token).safeTransfer(feeRecipient, feeAmount);
        }
        IERC20(token).safeTransfer(provider, netAmount);
    }

    /**
     * @notice Refunds 100% of an escrow (zero fee) back to the payer after `deadline` expires
     *         without a submitted receipt. Permissionless so bots/relayers may trigger refunds.
     *         Remains active even while paused.
     * @param escrowId Escrow identifier to refund.
     */
    function refundExpired(bytes32 escrowId) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        if (e.status == EscrowStatus.None) revert EscrowNotFound(escrowId);
        if (e.status != EscrowStatus.Funded) revert InvalidEscrowStatus(e.status);
        if (block.timestamp <= e.deadline) revert DeadlineNotReached(e.deadline, block.timestamp);

        uint256 amount = e.amount;
        address payer = e.payer;
        address token = e.token;
        e.status = EscrowStatus.Refunded;
        totalEscrowedByToken[token] -= amount;

        emit EscrowRefunded(escrowId, payer, amount);
        IERC20(token).safeTransfer(payer, amount);
    }

    /**
     * @notice Freezes an escrow inside its post-receipt challenge window pending arbiter ruling.
     *         Callable by either payer or provider if an arbiter is configured.
     *         Remains active even while paused.
     * @param escrowId Escrow identifier to dispute.
     * @param reasonHash Keccak256 digest of off-chain evidence / dispute filing.
     */
    function disputeEscrow(bytes32 escrowId, bytes32 reasonHash) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        if (e.status == EscrowStatus.None) revert EscrowNotFound(escrowId);
        if (e.status != EscrowStatus.ReceiptSubmitted) revert InvalidEscrowStatus(e.status);
        if (msg.sender != e.payer && msg.sender != e.provider) revert UnauthorizedCaller();
        if (e.arbiter == address(0)) revert NoArbiterConfigured();

        uint256 expiresAt = uint256(e.receiptSubmittedAt) + uint256(e.challengeWindow);
        if (block.timestamp >= expiresAt) {
            revert ChallengeWindowElapsed(expiresAt, block.timestamp);
        }

        e.status = EscrowStatus.Disputed;

        emit EscrowDisputed(escrowId, msg.sender, reasonHash);
    }

    /**
     * @notice Resolves a disputed escrow by splitting funds between provider and payer.
     *         Fee applies only pro-rata to the portion awarded to the provider; payer refunds carry 0 fee.
     *         Remains active even while paused.
     * @param escrowId Disputed escrow identifier.
     * @param providerAmount Gross amount awarded to provider (`<= escrow.amount`).
     * @param resolutionHash Keccak256 digest of the arbiter's ruling document.
     */
    function resolveDispute(bytes32 escrowId, uint256 providerAmount, bytes32 resolutionHash)
        external
        nonReentrant
    {
        Escrow storage e = _escrows[escrowId];
        if (e.status == EscrowStatus.None) revert EscrowNotFound(escrowId);
        if (e.status != EscrowStatus.Disputed) revert InvalidEscrowStatus(e.status);
        if (msg.sender != e.arbiter) revert UnauthorizedCaller();
        uint256 totalAmount = e.amount;
        if (providerAmount > totalAmount) revert InvalidSplitAmount(providerAmount, totalAmount);

        uint256 payerRefund = totalAmount - providerAmount;
        address token = e.token;

        e.status = EscrowStatus.Resolved;
        totalEscrowedByToken[token] -= totalAmount;

        (uint256 feeAmount, uint256 netAmount) =
            providerAmount > 0 ? _computeFee(providerAmount, e.feeBps) : (uint256(0), uint256(0));
        emit DisputeResolved(
            escrowId, msg.sender, providerAmount, feeAmount, netAmount, payerRefund, resolutionHash
        );
        if (feeAmount > 0) {
            IERC20(token).safeTransfer(feeRecipient, feeAmount);
        }
        if (netAmount > 0) {
            IERC20(token).safeTransfer(e.provider, netAmount);
        }
        if (payerRefund > 0) {
            IERC20(token).safeTransfer(e.payer, payerRefund);
        }
    }

    /**
     * @notice Optional settlement-backed ERC-8004 ReputationRegistry attestation triggered once
     *         by the payer of a `Released` or `Resolved` escrow with a non-zero `providerAgentId`.
     * @dev Keeps normal payment settlement lightweight and non-reverting while enabling verifiable
     *      on-chain reputation records tied directly to settled escrows.
     * @param escrowId Finalized escrow identifier.
     * @param value Feedback score value (e.g. `100` with `valueDecimals = 0` for 100/100).
     * @param valueDecimals Decimals applied to `value` (must satisfy `<= 18` in ERC-8004).
     * @param endpoint Service endpoint string rated by the payer.
     * @param feedbackURI Optional URI pointing to signed off-chain feedback details.
     */
    function attestEscrowFeedback(
        bytes32 escrowId,
        int128 value,
        uint8 valueDecimals,
        string calldata endpoint,
        string calldata feedbackURI
    ) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        if (e.status == EscrowStatus.None) revert EscrowNotFound(escrowId);
        if (e.status != EscrowStatus.Released && e.status != EscrowStatus.Resolved) {
            revert InvalidEscrowStatus(e.status);
        }
        if (msg.sender != e.payer) revert UnauthorizedCaller();
        if (e.reputationAttested) revert ReputationAlreadyAttested(escrowId);
        if (e.providerAgentId == 0) revert ProviderAgentIdMissing();
        if (address(reputationRegistry) == address(0)) revert RegistryNotConfigured();

        e.reputationAttested = true;

        bytes32 feedbackHash = keccak256(abi.encode(escrowId, e.receiptHash, value, valueDecimals));
        emit EscrowFeedbackAttested(
            escrowId, e.providerAgentId, msg.sender, value, valueDecimals, feedbackURI, feedbackHash
        );
        reputationRegistry.giveFeedback(
            e.providerAgentId,
            value,
            valueDecimals,
            REPUTATION_TAG_PROTOCOL,
            REPUTATION_TAG_RAIL,
            endpoint,
            feedbackURI,
            feedbackHash
        );
    }

    // -------------------------------------------------------------------------
    // Admin Controls (Ownable2Step; zero custody backdoors)
    // -------------------------------------------------------------------------

    /**
     * @notice Updates protocol fee bps (capped at `MAX_FEE_BPS = 500`) and recipient.
     *         Does NOT retroactively affect previously opened escrows.
     */
    function setFeeConfig(address newFeeRecipient, uint16 newFeeBps) external onlyOwner {
        if (newFeeBps > MAX_FEE_BPS) revert InvalidFeeBps(newFeeBps);
        if (newFeeBps > 0 && newFeeRecipient == address(0)) revert InvalidFeeRecipient();

        feeRecipient = newFeeRecipient;
        feeBps = newFeeBps;

        emit FeeConfigUpdated(newFeeRecipient, newFeeBps);
    }

    /**
     * @notice Updates canonical ERC-8004 and Self Protocol registry proxy addresses.
     *         Cannot disable a registry while its corresponding enforcement toggle is active.
     */
    function setRegistries(
        address newIdentityRegistry,
        address newReputationRegistry,
        address newSelfAgentVerifier
    ) external onlyOwner {
        if (enforceRegistry && newIdentityRegistry == address(0)) revert RegistryNotConfigured();
        if (requireSelfVerification && newSelfAgentVerifier == address(0)) {
            revert SelfVerifierNotConfigured();
        }

        identityRegistry = IERC8004IdentityRegistry(newIdentityRegistry);
        reputationRegistry = IERC8004ReputationRegistry(newReputationRegistry);
        selfAgentVerifier = ISelfAgentVerifier(newSelfAgentVerifier);

        emit RegistriesUpdated(newIdentityRegistry, newReputationRegistry, newSelfAgentVerifier);
    }

    /**
     * @notice Updates the default dispute arbiter used when `EscrowParams.arbiter == address(0)`.
     */
    function setDefaultArbiter(address newArbiter) external onlyOwner {
        defaultArbiter = newArbiter;
        emit DefaultArbiterUpdated(newArbiter);
    }

    /**
     * @notice Toggles on-chain ERC-8004 registry verification and Self Protocol Agent ID checks.
     */
    function setVerificationPolicy(bool newEnforceRegistry, bool newRequireSelfVerification)
        external
        onlyOwner
    {
        if (newEnforceRegistry && address(identityRegistry) == address(0)) {
            revert RegistryNotConfigured();
        }
        if (newRequireSelfVerification && address(selfAgentVerifier) == address(0)) {
            revert SelfVerifierNotConfigured();
        }

        enforceRegistry = newEnforceRegistry;
        requireSelfVerification = newRequireSelfVerification;

        emit VerificationPolicyUpdated(newEnforceRegistry, newRequireSelfVerification);
    }

    /**
     * @notice Adds or removes an ERC-20 token from the settlement allowlist (e.g. Circle USDC).
     *         The immutable default `usdm` token cannot be disabled; disabling another token
     *         never traps previously opened escrows denominated in that token.
     */
    function setAllowedToken(address token, bool allowed) external onlyOwner {
        if (token == address(0)) revert ZeroAddress();
        if (token == address(usdm) && !allowed) revert CannotDisableDefaultToken();

        allowedTokens[token] = allowed;
        emit AllowedTokenUpdated(token, allowed);
    }

    /**
     * @notice Pauses new inflows (`settleVoucher*` and `openEscrow*`). Existing escrow lifecycle
     *         operations remain open so user funds are never trapped.
     */
    function pause() external onlyOwner {
        _pause();
    }

    /**
     * @notice Resumes new inflows (`settleVoucher*` and `openEscrow*`).
     */
    function unpause() external onlyOwner {
        _unpause();
    }

    // -------------------------------------------------------------------------
    // Public Views & EIP-712 Helpers
    // -------------------------------------------------------------------------

    /**
     * @notice Returns the dynamic EIP-712 domain separator (fork-safe via OZ `EIP712`).
     */
    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    /**
     * @notice Computes the EIP-712 digest expected for `voucher`.
     */
    function hashVoucher(PaymentVoucher calldata voucher) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                VOUCHER_TYPEHASH,
                voucher.payer,
                voucher.payTo,
                voucher.token,
                voucher.clientAgentId,
                voucher.providerAgentId,
                voucher.resourceHash,
                voucher.requestId,
                voucher.amount,
                voucher.deadline
            )
        );
        return _hashTypedDataV4(structHash);
    }

    /**
     * @notice Returns total unsettled escrowed balance denominated in the default `usdm` token.
     */
    function totalEscrowed() external view returns (uint256) {
        return totalEscrowedByToken[address(usdm)];
    }

    /**
     * @notice Computes the deterministic escrow identifier for `(payer, taskId)`.
     */
    function computeEscrowId(address payer, bytes32 taskId) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), payer, taskId));
    }

    /**
     * @notice Returns the full escrow struct stored at `escrowId`.
     */
    function getEscrow(bytes32 escrowId) external view returns (Escrow memory) {
        return _escrows[escrowId];
    }

    /**
     * @notice Returns whether `(payer, requestId)` has already been settled.
     */
    function isRequestUsed(address payer, bytes32 requestId) external view returns (bool) {
        return usedRequestIds[payer][requestId];
    }

    /**
     * @notice Returns true if `wallet` holds a verified, fresh proof-of-human in `selfAgentVerifier`.
     */
    function isSelfVerifiedWallet(address wallet) public view returns (bool) {
        if (address(selfAgentVerifier) == address(0) || wallet == address(0)) return false;
        bytes32 key = bytes32(uint256(uint160(wallet)));
        if (!selfAgentVerifier.isVerifiedAgent(key)) return false;
        uint256 selfAgentId = selfAgentVerifier.getAgentId(key);
        return selfAgentVerifier.hasHumanProof(selfAgentId)
            && selfAgentVerifier.isProofFresh(selfAgentId);
    }

    /**
     * @notice Returns true if `selfAgentId` (in SelfAgentRegistry) holds a fresh human proof.
     */
    function isSelfVerifiedAgentId(uint256 selfAgentId) external view returns (bool) {
        if (address(selfAgentVerifier) == address(0) || selfAgentId == 0) return false;
        return selfAgentVerifier.hasHumanProof(selfAgentId)
            && selfAgentVerifier.isProofFresh(selfAgentId);
    }

    /**
     * @notice Previews `(feeAmount, netAmount)` for a given gross amount under the current fee.
     */
    function quoteFee(uint256 grossAmount)
        external
        view
        returns (uint256 feeAmount, uint256 netAmount)
    {
        return _computeFee(grossAmount, feeBps);
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _resolveAndVerifyAgents(
        address explicitPayTo,
        uint256 clientAgentId,
        uint256 providerAgentId
    ) internal view returns (address payoutRecipient) {
        if (enforceRegistry) {
            if (address(identityRegistry) == address(0)) revert RegistryNotConfigured();
            if (providerAgentId == 0) revert ProviderAgentIdMissing();

            address resolvedProvider = _safeGetAgentWallet(providerAgentId);
            if (resolvedProvider == address(0)) revert InvalidAgentWallet(providerAgentId);

            if (clientAgentId != 0 && !_agentExists(clientAgentId)) {
                revert UnknownAgent(clientAgentId);
            }

            payoutRecipient = explicitPayTo != address(0) ? explicitPayTo : resolvedProvider;
        } else {
            if (explicitPayTo != address(0)) {
                payoutRecipient = explicitPayTo;
            } else if (providerAgentId != 0 && address(identityRegistry) != address(0)) {
                address resolvedProvider = _safeGetAgentWallet(providerAgentId);
                if (resolvedProvider == address(0)) revert InvalidAgentWallet(providerAgentId);
                payoutRecipient = resolvedProvider;
            } else {
                revert ZeroAddress();
            }
        }

        if (requireSelfVerification) {
            if (address(selfAgentVerifier) == address(0)) revert SelfVerifierNotConfigured();
            if (!isSelfVerifiedWallet(payoutRecipient)) {
                revert SelfVerificationFailed(payoutRecipient);
            }
        }
    }

    function _agentExists(uint256 agentId) internal view returns (bool) {
        try identityRegistry.ownerOf(agentId) returns (address ownerAddr) {
            return ownerAddr != address(0);
        } catch {
            return false;
        }
    }

    function _safeGetAgentWallet(uint256 agentId) internal view returns (address) {
        try identityRegistry.getAgentWallet(agentId) returns (address wallet) {
            return wallet;
        } catch {
            return address(0);
        }
    }

    function _computeFee(uint256 grossAmount, uint16 bps)
        internal
        pure
        returns (uint256 feeAmount, uint256 netAmount)
    {
        if (bps == 0) return (0, grossAmount);
        feeAmount = (grossAmount * bps) / BPS_DENOMINATOR;
        netAmount = grossAmount - feeAmount;
    }

    function _resolveToken(address requestedToken) internal view returns (address token) {
        token = requestedToken == address(0) ? address(usdm) : requestedToken;
        if (!allowedTokens[token]) revert TokenNotAllowed(token);
    }
}
