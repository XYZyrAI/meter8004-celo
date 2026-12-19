// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { Test } from "forge-std/Test.sol";
import { Ownable } from "@openzeppelin/contracts/access/Ownable.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";
import { MessageHashUtils } from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

import { Meter8004Settlement } from "../src/Meter8004Settlement.sol";
import { MockUSDm, MockNonBoolUSDm, MockReentrantUSDm } from "./mocks/MockUSDm.sol";
import {
    MockERC8004IdentityRegistry,
    MockERC8004ReputationRegistry,
    MockSelfAgentVerifier,
    MockERC1271Wallet
} from "./mocks/MockERC8004.sol";

contract Meter8004SettlementTest is Test {
    MockUSDm internal usdm;
    MockUSDm internal usdc;
    MockERC8004IdentityRegistry internal idRegistry;
    MockERC8004ReputationRegistry internal repRegistry;
    MockSelfAgentVerifier internal selfVerifier;
    Meter8004Settlement internal router;

    address internal owner = makeAddr("owner");
    address internal feeRecipient = makeAddr("feeRecipient");
    address internal arbiter = makeAddr("arbiter");
    address internal facilitator = makeAddr("facilitator");
    address internal attacker = makeAddr("attacker");

    uint256 internal payerPk = 0xA11CE;
    address internal payer;

    uint256 internal payer2Pk = 0xB0B;
    address internal payer2;

    uint256 internal providerPk = 0xC0DE;
    address internal provider;

    uint256 internal clientAgentId;
    uint256 internal providerAgentId;

    bytes32 internal constant RESOURCE_HASH = keccak256("GET /api/x402/agent-quote");
    bytes32 internal constant RECEIPT_HASH = keccak256("receipt:job-001:sha256:ok");
    bytes32 internal constant REASON_HASH = keccak256("dispute:incomplete-output");
    bytes32 internal constant RESOLUTION_HASH = keccak256("ruling:partial-split-60-40");

    uint256 internal constant ONE_USDM = 1e18;
    uint256 internal constant ONE_USDC = 1e6;

    bytes32 internal constant PERMIT_TYPEHASH = keccak256(
        "Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"
    );

    function setUp() public {
        vm.warp(1_766_140_000); // Dec 2025/2026 realistic unix timestamp
        payer = vm.addr(payerPk);
        payer2 = vm.addr(payer2Pk);
        provider = vm.addr(providerPk);

        usdm = new MockUSDm("Mento Dollar", "USDm", 18);
        usdc = new MockUSDm("USD Coin", "USDC", 6);
        idRegistry = new MockERC8004IdentityRegistry();
        repRegistry = new MockERC8004ReputationRegistry(address(idRegistry));
        selfVerifier = new MockSelfAgentVerifier();

        router = new Meter8004Settlement(
            address(usdm),
            address(idRegistry),
            address(repRegistry),
            address(selfVerifier),
            owner,
            feeRecipient,
            0
        );

        clientAgentId = idRegistry.registerAgent(payer, payer, "https://example.com/client.json");
        providerAgentId =
            idRegistry.registerAgent(provider, provider, "https://example.com/provider.json");

        usdm.mint(payer, 1_000 * ONE_USDM);
        usdm.mint(payer2, 1_000 * ONE_USDM);
        usdc.mint(payer, 1_000 * ONE_USDC);

        vm.prank(payer);
        usdm.approve(address(router), type(uint256).max);
        vm.prank(payer2);
        usdm.approve(address(router), type(uint256).max);
        vm.prank(payer);
        usdc.approve(address(router), type(uint256).max);
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    function _makeVoucher(
        address _payer,
        address _payTo,
        address _token,
        bytes32 _requestId,
        uint256 _amount,
        uint256 _deadline
    ) internal view returns (Meter8004Settlement.PaymentVoucher memory) {
        return Meter8004Settlement.PaymentVoucher({
            payer: _payer,
            payTo: _payTo,
            token: _token,
            clientAgentId: clientAgentId,
            providerAgentId: providerAgentId,
            resourceHash: RESOURCE_HASH,
            requestId: _requestId,
            amount: _amount,
            deadline: _deadline
        });
    }

    function _signVoucher(uint256 pk, Meter8004Settlement.PaymentVoucher memory v)
        internal
        view
        returns (bytes memory)
    {
        bytes32 digest = router.hashVoucher(v);
        (uint8 vByte, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, vByte);
    }

    function _signPermit(
        MockUSDm token,
        uint256 ownerPk,
        address spender,
        uint256 value,
        uint256 deadline
    ) internal view returns (uint8 v, bytes32 r, bytes32 s) {
        address tokenOwner = vm.addr(ownerPk);
        bytes32 structHash = keccak256(
            abi.encode(PERMIT_TYPEHASH, tokenOwner, spender, value, token.nonces(tokenOwner), deadline)
        );
        bytes32 digest = MessageHashUtils.toTypedDataHash(token.DOMAIN_SEPARATOR(), structHash);
        return vm.sign(ownerPk, digest);
    }

    function _defaultEscrowParams(bytes32 taskId, uint256 amount)
        internal
        view
        returns (Meter8004Settlement.EscrowParams memory)
    {
        return Meter8004Settlement.EscrowParams({
            taskId: taskId,
            payTo: address(0),
            arbiter: arbiter,
            token: address(usdm),
            clientAgentId: clientAgentId,
            providerAgentId: providerAgentId,
            resourceHash: RESOURCE_HASH,
            amount: amount,
            deadline: uint64(block.timestamp + 1 days),
            challengeWindow: 2 hours
        });
    }

    // -------------------------------------------------------------------------
    // Constructor Tests
    // -------------------------------------------------------------------------

    function test_ConstructorDefaults() public view {
        assertEq(address(router.usdm()), address(usdm));
        assertEq(router.owner(), owner);
        assertEq(router.feeBps(), 0);
        assertEq(router.MAX_FEE_BPS(), 500);
        assertTrue(router.allowedTokens(address(usdm)));
        assertFalse(router.enforceRegistry());
        assertFalse(router.requireSelfVerification());
    }

    function test_ConstructorRevertsOnInvalidConfig() public {
        vm.expectRevert(Meter8004Settlement.ZeroAddress.selector);
        new Meter8004Settlement(address(0), address(0), address(0), address(0), owner, address(0), 0);

        vm.expectRevert(abi.encodeWithSelector(Meter8004Settlement.InvalidFeeBps.selector, uint16(501)));
        new Meter8004Settlement(
            address(usdm), address(0), address(0), address(0), owner, feeRecipient, 501
        );

        vm.expectRevert(Meter8004Settlement.InvalidFeeRecipient.selector);
        new Meter8004Settlement(
            address(usdm), address(0), address(0), address(0), owner, address(0), 100
        );
    }

    // -------------------------------------------------------------------------
    // Rail A: Direct Metered x402 Voucher Settlement Tests
    // -------------------------------------------------------------------------

    function test_SettleVoucher_ExplicitPayToAndZeroFee() public {
        Meter8004Settlement.PaymentVoucher memory v = _makeVoucher(
            payer, provider, address(usdm), keccak256("req-1"), 5 * ONE_USDM, block.timestamp + 300
        );
        bytes memory sig = _signVoucher(payerPk, v);

        uint256 payerBefore = usdm.balanceOf(payer);
        uint256 provBefore = usdm.balanceOf(provider);

        vm.prank(facilitator);
        bytes32 settlementId = router.settleVoucher(v, sig);

        assertTrue(settlementId != bytes32(0));
        assertTrue(router.isRequestUsed(payer, v.requestId));
        assertEq(usdm.balanceOf(payer), payerBefore - 5 * ONE_USDM);
        assertEq(usdm.balanceOf(provider), provBefore + 5 * ONE_USDM);
        assertEq(usdm.balanceOf(feeRecipient), 0);
    }

    function test_SettleVoucher_ResolvesERC8004WalletAndDefaultToken() public {
        Meter8004Settlement.PaymentVoucher memory v = _makeVoucher(
            payer, address(0), address(0), keccak256("req-2"), 2 * ONE_USDM, block.timestamp + 300
        );
        bytes memory sig = _signVoucher(payerPk, v);

        vm.prank(facilitator);
        router.settleVoucher(v, sig);

        assertEq(usdm.balanceOf(provider), 2 * ONE_USDM);
    }

    function test_SettleVoucher_SecondaryAllowlistedUSDC() public {
        Meter8004Settlement.PaymentVoucher memory blocked = _makeVoucher(
            payer, provider, address(usdc), keccak256("req-usdc-blocked"), 10 * ONE_USDC, block.timestamp + 300
        );
        bytes memory blockedSig = _signVoucher(payerPk, blocked);
        vm.expectRevert(
            abi.encodeWithSelector(Meter8004Settlement.TokenNotAllowed.selector, address(usdc))
        );
        router.settleVoucher(blocked, blockedSig);

        vm.prank(owner);
        router.setAllowedToken(address(usdc), true);

        Meter8004Settlement.PaymentVoucher memory v = _makeVoucher(
            payer, provider, address(usdc), keccak256("req-usdc-ok"), 10 * ONE_USDC, block.timestamp + 300
        );
        vm.prank(facilitator);
        router.settleVoucher(v, _signVoucher(payerPk, v));

        assertEq(usdc.balanceOf(provider), 10 * ONE_USDC);
    }

    function test_SettleVoucher_FeeSplitMath() public {
        vm.prank(owner);
        router.setFeeConfig(feeRecipient, 250); // 2.5%

        Meter8004Settlement.PaymentVoucher memory v = _makeVoucher(
            payer, provider, address(usdm), keccak256("req-fee"), 100 * ONE_USDM, block.timestamp + 300
        );
        vm.prank(facilitator);
        router.settleVoucher(v, _signVoucher(payerPk, v));

        assertEq(usdm.balanceOf(feeRecipient), 25 * ONE_USDM / 10); // 2.5 USDm
        assertEq(usdm.balanceOf(provider), 975 * ONE_USDM / 10); // 97.5 USDm
    }

    function test_SettleVoucher_RejectsWrongSignerExpiredReplayAndWrongChainId() public {
        bytes32 reqId = keccak256("req-sec");
        Meter8004Settlement.PaymentVoucher memory v =
            _makeVoucher(payer, provider, address(usdm), reqId, ONE_USDM, block.timestamp + 300);

        // Wrong signer
        bytes memory badSig = _signVoucher(attacker == payer ? payer2Pk : providerPk, v);
        vm.expectRevert(Meter8004Settlement.InvalidSignature.selector);
        router.settleVoucher(v, badSig);

        // Wrong chainId invalidates signature
        bytes memory validSigMainnet = _signVoucher(payerPk, v);
        uint256 originalChain = block.chainid;
        vm.chainId(42220);
        vm.expectRevert(Meter8004Settlement.InvalidSignature.selector);
        router.settleVoucher(v, validSigMainnet);
        vm.chainId(originalChain);

        // Expired deadline
        Meter8004Settlement.PaymentVoucher memory expired = _makeVoucher(
            payer, provider, address(usdm), keccak256("req-exp"), ONE_USDM, block.timestamp - 1
        );
        bytes memory expSig = _signVoucher(payerPk, expired);
        vm.expectRevert(
            abi.encodeWithSelector(
                Meter8004Settlement.VoucherExpired.selector, expired.deadline, block.timestamp
            )
        );
        router.settleVoucher(expired, expSig);

        // Valid settle then replay rejected
        router.settleVoucher(v, validSigMainnet);
        vm.expectRevert(
            abi.encodeWithSelector(Meter8004Settlement.RequestAlreadyUsed.selector, payer, reqId)
        );
        router.settleVoucher(v, validSigMainnet);

        // Cross-payer same requestId succeeds (no griefing DoS)
        Meter8004Settlement.PaymentVoucher memory v2 =
            _makeVoucher(payer2, provider, address(usdm), reqId, ONE_USDM, block.timestamp + 300);
        router.settleVoucher(v2, _signVoucher(payer2Pk, v2));
        assertEq(usdm.balanceOf(provider), 2 * ONE_USDM);
    }

    function test_SettleVoucher_ERC1271SmartAccount() public {
        MockERC1271Wallet smartPayer = new MockERC1271Wallet(payer);
        usdm.mint(address(smartPayer), 50 * ONE_USDM);
        vm.prank(address(smartPayer));
        usdm.approve(address(router), type(uint256).max);

        Meter8004Settlement.PaymentVoucher memory v = _makeVoucher(
            address(smartPayer),
            provider,
            address(usdm),
            keccak256("req-1271"),
            10 * ONE_USDM,
            block.timestamp + 300
        );

        // Bad signer rejected
        bytes memory badSmartSig = _signVoucher(providerPk, v);
        vm.expectRevert(Meter8004Settlement.InvalidSignature.selector);
        router.settleVoucher(v, badSmartSig);

        // Authorized smart-wallet owner signature accepted
        router.settleVoucher(v, _signVoucher(payerPk, v));
        assertEq(usdm.balanceOf(provider), 10 * ONE_USDM);
    }

    function test_SettleVoucherWithPermit() public {
        uint256 freshPk = 0xD00D;
        address freshPayer = vm.addr(freshPk);
        usdm.mint(freshPayer, 20 * ONE_USDM);
        assertEq(usdm.allowance(freshPayer, address(router)), 0);

        uint256 amount = 3 * ONE_USDM;
        uint256 permitDeadline = block.timestamp + 600;
        (uint8 vByte, bytes32 r, bytes32 s) =
            _signPermit(usdm, freshPk, address(router), amount, permitDeadline);

        Meter8004Settlement.PaymentVoucher memory voucher = _makeVoucher(
            freshPayer,
            provider,
            address(usdm),
            keccak256("req-permit-1"),
            amount,
            block.timestamp + 300
        );
        bytes memory sig = _signVoucher(freshPk, voucher);

        vm.prank(facilitator);
        router.settleVoucherWithPermit(voucher, sig, permitDeadline, vByte, r, s);
        assertEq(usdm.balanceOf(provider), amount);
    }

    function test_SettleVoucherWithPermit_FrontRunResilience() public {
        uint256 freshPk = 0xD00E;
        address freshPayer = vm.addr(freshPk);
        usdm.mint(freshPayer, 20 * ONE_USDM);

        uint256 amount = 4 * ONE_USDM;
        uint256 permitDeadline = block.timestamp + 600;
        (uint8 vByte, bytes32 r, bytes32 s) =
            _signPermit(usdm, freshPk, address(router), amount, permitDeadline);

        Meter8004Settlement.PaymentVoucher memory voucher = _makeVoucher(
            freshPayer,
            provider,
            address(usdm),
            keccak256("req-permit-frontrun"),
            amount,
            block.timestamp + 300
        );
        bytes memory sig = _signVoucher(freshPk, voucher);

        // Attacker front-runs the permit tx before facilitator settles
        vm.prank(attacker);
        usdm.permit(freshPayer, address(router), amount, permitDeadline, vByte, r, s);

        // Facilitator call still succeeds cleanly via try/catch defense!
        vm.prank(facilitator);
        router.settleVoucherWithPermit(voucher, sig, permitDeadline, vByte, r, s);
        assertEq(usdm.balanceOf(provider), amount);
    }

    // -------------------------------------------------------------------------
    // Registry & Self Agent ID Policy Tests
    // -------------------------------------------------------------------------

    function test_EnforceRegistryToggle() public {
        vm.prank(owner);
        router.setVerificationPolicy(true, false);

        // Unknown provider agent reverts
        Meter8004Settlement.PaymentVoucher memory badProv = _makeVoucher(
            payer, provider, address(usdm), keccak256("reg-1"), ONE_USDM, block.timestamp + 300
        );
        badProv.providerAgentId = 999;
        bytes memory badProvSig = _signVoucher(payerPk, badProv);
        vm.expectRevert(abi.encodeWithSelector(Meter8004Settlement.InvalidAgentWallet.selector, 999));
        router.settleVoucher(badProv, badProvSig);

        // Unknown non-zero client agent reverts
        Meter8004Settlement.PaymentVoucher memory badClient = _makeVoucher(
            payer, provider, address(usdm), keccak256("reg-2"), ONE_USDM, block.timestamp + 300
        );
        badClient.clientAgentId = 888;
        bytes memory badClientSig = _signVoucher(payerPk, badClient);
        vm.expectRevert(abi.encodeWithSelector(Meter8004Settlement.UnknownAgent.selector, 888));
        router.settleVoucher(badClient, badClientSig);

        // Provider agent ID missing (0) reverts
        Meter8004Settlement.PaymentVoucher memory zeroProv = _makeVoucher(
            payer, provider, address(usdm), keccak256("reg-3"), ONE_USDM, block.timestamp + 300
        );
        zeroProv.providerAgentId = 0;
        bytes memory zeroProvSig = _signVoucher(payerPk, zeroProv);
        vm.expectRevert(Meter8004Settlement.ProviderAgentIdMissing.selector);
        router.settleVoucher(zeroProv, zeroProvSig);

        // Valid registered agents succeed
        Meter8004Settlement.PaymentVoucher memory valid = _makeVoucher(
            payer, address(0), address(usdm), keccak256("reg-ok"), ONE_USDM, block.timestamp + 300
        );
        valid.clientAgentId = 0; // Unregistered caller allowed
        router.settleVoucher(valid, _signVoucher(payerPk, valid));
        assertEq(usdm.balanceOf(provider), ONE_USDM);
    }

    function test_SelfAgentIDVerificationGating() public {
        vm.prank(owner);
        router.setVerificationPolicy(false, true);

        Meter8004Settlement.PaymentVoucher memory v = _makeVoucher(
            payer, provider, address(usdm), keccak256("self-1"), ONE_USDM, block.timestamp + 300
        );
        bytes memory sig = _signVoucher(payerPk, v);

        // Unverified wallet fails
        vm.expectRevert(
            abi.encodeWithSelector(Meter8004Settlement.SelfVerificationFailed.selector, provider)
        );
        router.settleVoucher(v, sig);

        // Verified flag without human proof fails
        selfVerifier.setVerifiedWallet(provider, 1, true, false, block.timestamp + 30 days, 12345);
        vm.expectRevert(
            abi.encodeWithSelector(Meter8004Settlement.SelfVerificationFailed.selector, provider)
        );
        router.settleVoucher(v, sig);

        // Expired proof fails
        selfVerifier.setVerifiedWallet(provider, 1, true, true, block.timestamp - 1, 12345);
        assertFalse(router.isSelfVerifiedWallet(provider));
        assertFalse(router.isSelfVerifiedAgentId(1));
        vm.expectRevert(
            abi.encodeWithSelector(Meter8004Settlement.SelfVerificationFailed.selector, provider)
        );
        router.settleVoucher(v, sig);

        // Verified + human proof + fresh succeeds!
        selfVerifier.setVerifiedWallet(provider, 1, true, true, block.timestamp + 30 days, 12345);
        assertTrue(router.isSelfVerifiedWallet(provider));
        assertTrue(router.isSelfVerifiedAgentId(1));
        router.settleVoucher(v, sig);
        assertEq(usdm.balanceOf(provider), ONE_USDM);
    }

    // -------------------------------------------------------------------------
    // Rail B: Escrow Lifecycle Tests
    // -------------------------------------------------------------------------

    function test_EscrowHappyPath_WithFeeSnapshotAndReputationAttestation() public {
        vm.prank(owner);
        router.setFeeConfig(feeRecipient, 100); // 1% at open time

        Meter8004Settlement.EscrowParams memory p =
            _defaultEscrowParams(keccak256("task-1"), 50 * ONE_USDM);

        vm.prank(payer);
        bytes32 escrowId = router.openEscrow(p);
        assertEq(router.totalEscrowed(), 50 * ONE_USDM);

        // Owner increases fee later — must NOT affect already-open escrow!
        vm.prank(owner);
        router.setFeeConfig(feeRecipient, 500);

        // Non-provider cannot submit receipt
        vm.prank(attacker);
        vm.expectRevert(Meter8004Settlement.UnauthorizedCaller.selector);
        router.submitReceipt(escrowId, RECEIPT_HASH);

        // Provider submits receipt
        vm.prank(provider);
        router.submitReceipt(escrowId, RECEIPT_HASH);

        // Payer releases immediately
        vm.prank(payer);
        router.releaseEscrow(escrowId);

        assertEq(router.totalEscrowed(), 0);
        // Uses snapshotted 1% fee (0.5 USDm), NOT 5% (2.5 USDm)
        assertEq(usdm.balanceOf(feeRecipient), 5 * ONE_USDM / 10);
        assertEq(usdm.balanceOf(provider), 495 * ONE_USDM / 10);

        // Non-payer cannot attest feedback
        vm.prank(attacker);
        vm.expectRevert(Meter8004Settlement.UnauthorizedCaller.selector);
        router.attestEscrowFeedback(escrowId, 95, 0, "/api/x402/agent-quote", "ipfs://QmFeedback");

        // Payer attests settlement-backed ERC-8004 reputation feedback once
        vm.prank(payer);
        router.attestEscrowFeedback(escrowId, 95, 0, "/api/x402/agent-quote", "ipfs://QmFeedback");

        (int128 val, uint8 dec, string memory tag1, string memory tag2, bool revoked) =
            repRegistry.readFeedback(providerAgentId, address(router), 1);
        assertEq(val, 95);
        assertEq(dec, 0);
        assertEq(tag1, "meter8004");
        assertEq(tag2, "escrow-settled");
        assertFalse(revoked);

        // Double attestation reverts
        vm.prank(payer);
        vm.expectRevert(
            abi.encodeWithSelector(Meter8004Settlement.ReputationAlreadyAttested.selector, escrowId)
        );
        router.attestEscrowFeedback(escrowId, 99, 0, "/api/x402/agent-quote", "");
    }

    function test_EscrowChallengeWindowAutoRelease() public {
        Meter8004Settlement.EscrowParams memory p =
            _defaultEscrowParams(keccak256("task-auto"), 10 * ONE_USDM);

        vm.prank(payer);
        bytes32 escrowId = router.openEscrow(p);

        vm.prank(provider);
        router.submitReceipt(escrowId, RECEIPT_HASH);

        // Provider cannot release before challengeWindow elapses
        vm.prank(provider);
        vm.expectRevert(
            abi.encodeWithSelector(
                Meter8004Settlement.ChallengeWindowNotElapsed.selector,
                block.timestamp + p.challengeWindow,
                block.timestamp
            )
        );
        router.releaseEscrow(escrowId);

        // After challengeWindow, anyone (provider/relayer) can auto-release
        vm.warp(block.timestamp + p.challengeWindow);
        vm.prank(facilitator);
        router.releaseEscrow(escrowId);

        assertEq(usdm.balanceOf(provider), 10 * ONE_USDM);
        assertEq(router.totalEscrowed(), 0);
    }

    function test_EscrowTimeoutRefund() public {
        Meter8004Settlement.EscrowParams memory p =
            _defaultEscrowParams(keccak256("task-refund"), 15 * ONE_USDM);
        uint256 payerBefore = usdm.balanceOf(payer);

        vm.prank(payer);
        bytes32 escrowId = router.openEscrow(p);

        // Cannot refund before deadline
        vm.expectRevert(
            abi.encodeWithSelector(
                Meter8004Settlement.DeadlineNotReached.selector, p.deadline, block.timestamp
            )
        );
        router.refundExpired(escrowId);

        // After deadline, permissionless refund sends 100% back to payer (0 fee)
        vm.warp(p.deadline + 1);
        vm.prank(facilitator);
        router.refundExpired(escrowId);

        assertEq(usdm.balanceOf(payer), payerBefore);
        assertEq(router.totalEscrowed(), 0);
    }

    function test_EscrowDisputeAndArbiterResolution() public {
        vm.prank(owner);
        router.setFeeConfig(feeRecipient, 200); // 2%

        Meter8004Settlement.EscrowParams memory p =
            _defaultEscrowParams(keccak256("task-dispute"), 100 * ONE_USDM);
        uint256 payerBefore = usdm.balanceOf(payer);

        vm.prank(payer);
        bytes32 escrowId = router.openEscrow(p);

        vm.prank(provider);
        router.submitReceipt(escrowId, RECEIPT_HASH);

        // Unauthorized dispute reverts
        vm.prank(attacker);
        vm.expectRevert(Meter8004Settlement.UnauthorizedCaller.selector);
        router.disputeEscrow(escrowId, REASON_HASH);

        // Payer disputes inside window
        vm.prank(payer);
        router.disputeEscrow(escrowId, REASON_HASH);

        // Auto-release now blocked
        vm.warp(block.timestamp + 1 days);
        vm.expectRevert(
            abi.encodeWithSelector(
                Meter8004Settlement.InvalidEscrowStatus.selector,
                Meter8004Settlement.EscrowStatus.Disputed
            )
        );
        router.releaseEscrow(escrowId);

        // Non-arbiter cannot resolve
        vm.prank(attacker);
        vm.expectRevert(Meter8004Settlement.UnauthorizedCaller.selector);
        router.resolveDispute(escrowId, 60 * ONE_USDM, RESOLUTION_HASH);

        // Over-split rejected
        vm.prank(arbiter);
        vm.expectRevert(
            abi.encodeWithSelector(
                Meter8004Settlement.InvalidSplitAmount.selector, 101 * ONE_USDM, 100 * ONE_USDM
            )
        );
        router.resolveDispute(escrowId, 101 * ONE_USDM, RESOLUTION_HASH);

        // Arbiter splits 60 USDm to provider (2% fee = 1.2 USDm, net = 58.8 USDm), 40 USDm refund (0 fee)
        vm.prank(arbiter);
        router.resolveDispute(escrowId, 60 * ONE_USDM, RESOLUTION_HASH);

        assertEq(usdm.balanceOf(feeRecipient), 12 * ONE_USDM / 10);
        assertEq(usdm.balanceOf(provider), 588 * ONE_USDM / 10);
        assertEq(usdm.balanceOf(payer), payerBefore - 60 * ONE_USDM);
        assertEq(router.totalEscrowed(), 0);
    }

    function test_OpenEscrowWithPermitAndDisableTokenAfterOpen() public {
        vm.prank(owner);
        router.setAllowedToken(address(usdc), true);

        uint256 freshPk = 0xE11A;
        address freshPayer = vm.addr(freshPk);
        usdc.mint(freshPayer, 25 * ONE_USDC);

        uint256 permitDeadline = block.timestamp + 600;
        (uint8 vByte, bytes32 r, bytes32 s) =
            _signPermit(usdc, freshPk, address(router), 25 * ONE_USDC, permitDeadline);

        Meter8004Settlement.EscrowParams memory p =
            _defaultEscrowParams(keccak256("task-usdc-permit"), 25 * ONE_USDC);
        p.token = address(usdc);

        vm.prank(freshPayer);
        bytes32 escrowId = router.openEscrowWithPermit(p, permitDeadline, vByte, r, s);
        assertEq(router.totalEscrowedByToken(address(usdc)), 25 * ONE_USDC);

        // Disabling USDC later must NEVER trap the already-opened escrow!
        vm.prank(owner);
        router.setAllowedToken(address(usdc), false);

        vm.prank(provider);
        router.submitReceipt(escrowId, RECEIPT_HASH);
        vm.prank(freshPayer);
        router.releaseEscrow(escrowId);

        assertEq(usdc.balanceOf(provider), 25 * ONE_USDC);
        assertEq(router.totalEscrowedByToken(address(usdc)), 0);
    }

    // -------------------------------------------------------------------------
    // SafeERC20 (Non-Bool Token) & Reentrancy Protection Tests
    // -------------------------------------------------------------------------

    function test_NonBoolERC20Support() public {
        MockNonBoolUSDm nbToken = new MockNonBoolUSDm();
        Meter8004Settlement nbRouter = new Meter8004Settlement(
            address(nbToken), address(idRegistry), address(repRegistry), address(0), owner, address(0), 0
        );
        nbToken.mint(payer, 50 * ONE_USDM);
        vm.prank(payer);
        nbToken.approve(address(nbRouter), type(uint256).max);

        Meter8004Settlement.PaymentVoucher memory v = _makeVoucher(
            payer, provider, address(nbToken), keccak256("nb-1"), 7 * ONE_USDM, block.timestamp + 300
        );
        bytes32 digest = nbRouter.hashVoucher(v);
        (uint8 vb, bytes32 r, bytes32 s) = vm.sign(payerPk, digest);
        nbRouter.settleVoucher(v, abi.encodePacked(r, s, vb));
        assertEq(nbToken.balanceOf(provider), 7 * ONE_USDM);

        Meter8004Settlement.EscrowParams memory p =
            _defaultEscrowParams(keccak256("nb-escrow"), 10 * ONE_USDM);
        p.token = address(nbToken);
        vm.prank(payer);
        bytes32 eid = nbRouter.openEscrow(p);
        vm.prank(payer);
        nbRouter.releaseEscrow(eid);
        assertEq(nbToken.balanceOf(provider), 17 * ONE_USDM);
    }

    function test_ReentrancyAttackBlocked() public {
        MockReentrantUSDm rToken = new MockReentrantUSDm();
        Meter8004Settlement rRouter = new Meter8004Settlement(
            address(rToken), address(idRegistry), address(repRegistry), address(0), owner, address(0), 0
        );
        rToken.mint(payer, 100 * ONE_USDM);
        vm.prank(payer);
        rToken.approve(address(rRouter), type(uint256).max);

        Meter8004Settlement.EscrowParams memory p =
            _defaultEscrowParams(keccak256("reenter-escrow"), 10 * ONE_USDM);
        p.token = address(rToken);
        vm.prank(payer);
        bytes32 eid = rRouter.openEscrow(p);

        // Arm malicious token to attempt reentering releaseEscrow mid-transfer
        rToken.arm(address(rRouter), abi.encodeCall(rRouter.releaseEscrow, (eid)));
        vm.prank(payer);
        rRouter.releaseEscrow(eid);

        assertFalse(rToken.reentrancySucceeded());
        assertEq(rToken.balanceOf(provider), 10 * ONE_USDM);
    }

    // -------------------------------------------------------------------------
    // Pause & Ownable2Step Governance Tests
    // -------------------------------------------------------------------------

    function test_PauseHaltsInflowsOnlyAndAllowsEscrowExits() public {
        Meter8004Settlement.EscrowParams memory p =
            _defaultEscrowParams(keccak256("pause-escrow"), 10 * ONE_USDM);
        vm.prank(payer);
        bytes32 eid = router.openEscrow(p);

        vm.prank(owner);
        router.pause();

        // New inflows paused
        Meter8004Settlement.PaymentVoucher memory v = _makeVoucher(
            payer, provider, address(usdm), keccak256("paused-v"), ONE_USDM, block.timestamp + 300
        );
        bytes memory pausedSig = _signVoucher(payerPk, v);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        router.settleVoucher(v, pausedSig);

        Meter8004Settlement.EscrowParams memory pausedEscrow =
            _defaultEscrowParams(keccak256("paused-e"), ONE_USDM);
        vm.prank(payer);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        router.openEscrow(pausedEscrow);

        // Existing escrow lifecycle still completes while paused!
        vm.prank(provider);
        router.submitReceipt(eid, RECEIPT_HASH);
        vm.prank(payer);
        router.releaseEscrow(eid);
        assertEq(usdm.balanceOf(provider), 10 * ONE_USDM);

        vm.prank(owner);
        router.unpause();
        router.settleVoucher(v, _signVoucher(payerPk, v));
        assertEq(usdm.balanceOf(provider), 11 * ONE_USDM);
    }

    function test_Ownable2StepAndGovernanceGuards() public {
        address newOwner = makeAddr("newOwner");

        vm.prank(owner);
        router.transferOwnership(newOwner);
        assertEq(router.owner(), owner);
        assertEq(router.pendingOwner(), newOwner);

        vm.prank(attacker);
        vm.expectRevert(
            abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, attacker)
        );
        router.acceptOwnership();

        vm.prank(newOwner);
        router.acceptOwnership();
        assertEq(router.owner(), newOwner);

        // Cannot disable default immutable usdm
        vm.prank(newOwner);
        vm.expectRevert(Meter8004Settlement.CannotDisableDefaultToken.selector);
        router.setAllowedToken(address(usdm), false);

        // Cannot zero active required registry
        vm.prank(newOwner);
        router.setVerificationPolicy(true, false);
        vm.prank(newOwner);
        vm.expectRevert(Meter8004Settlement.RegistryNotConfigured.selector);
        router.setRegistries(address(0), address(repRegistry), address(selfVerifier));
    }

    // -------------------------------------------------------------------------
    // Fuzz Tests
    // -------------------------------------------------------------------------

    function testFuzz_FeeMathAndVoucherSettlement(uint96 amount, uint16 feeBps_) public {
        vm.assume(amount > 0);
        uint16 cappedBps = uint16(bound(feeBps_, 0, 500));

        vm.prank(owner);
        router.setFeeConfig(feeRecipient, cappedBps);

        usdm.mint(payer, amount);
        uint256 provBefore = usdm.balanceOf(provider);
        uint256 feeBefore = usdm.balanceOf(feeRecipient);

        Meter8004Settlement.PaymentVoucher memory v = _makeVoucher(
            payer,
            provider,
            address(usdm),
            keccak256(abi.encode("fuzz-v", amount, cappedBps)),
            amount,
            block.timestamp + 300
        );
        router.settleVoucher(v, _signVoucher(payerPk, v));

        uint256 feePaid = usdm.balanceOf(feeRecipient) - feeBefore;
        uint256 provPaid = usdm.balanceOf(provider) - provBefore;
        assertEq(feePaid + provPaid, amount);
        assertEq(feePaid, (uint256(amount) * cappedBps) / 10_000);
        assertLe(feePaid, (uint256(amount) * 500) / 10_000);
    }

    function testFuzz_EscrowDisputeSplit(uint96 total, uint96 providerShare, uint16 feeBps_) public {
        vm.assume(total > 0);
        uint256 awarded = bound(providerShare, 0, total);
        uint16 cappedBps = uint16(bound(feeBps_, 0, 500));

        vm.prank(owner);
        router.setFeeConfig(feeRecipient, cappedBps);

        usdm.mint(payer, total);
        uint256 payerBefore = usdm.balanceOf(payer);
        uint256 provBefore = usdm.balanceOf(provider);
        uint256 feeBefore = usdm.balanceOf(feeRecipient);

        Meter8004Settlement.EscrowParams memory p = _defaultEscrowParams(
            keccak256(abi.encode("fuzz-e", total, awarded, cappedBps)), total
        );
        vm.prank(payer);
        bytes32 eid = router.openEscrow(p);
        vm.prank(provider);
        router.submitReceipt(eid, RECEIPT_HASH);
        vm.prank(payer);
        router.disputeEscrow(eid, REASON_HASH);
        vm.prank(arbiter);
        router.resolveDispute(eid, awarded, RESOLUTION_HASH);

        uint256 feePaid = usdm.balanceOf(feeRecipient) - feeBefore;
        uint256 provPaid = usdm.balanceOf(provider) - provBefore;
        uint256 payerRefund = usdm.balanceOf(payer) - (payerBefore - total);
        assertEq(feePaid + provPaid + payerRefund, total);
        assertEq(payerRefund, uint256(total) - awarded);
        assertEq(feePaid, (awarded * cappedBps) / 10_000);
        assertEq(router.totalEscrowed(), 0);
    }
}
