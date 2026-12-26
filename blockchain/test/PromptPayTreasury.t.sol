// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

import {PromptPayTreasury} from "../src/PromptPayTreasury.sol";
import {IPromptPayTreasury} from "../src/interfaces/IPromptPayTreasury.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract PromptPayTreasuryTest is Test {
    event PaymentReceived(
        bytes32 indexed orderId,
        address indexed payer,
        bytes32 qrCommitment,
        uint256 thbSatang,
        uint256 tokenAmount,
        uint256 refundableAt
    );
    event ProcessingStarted(bytes32 indexed orderId, uint256 processingAt);
    event Settled(bytes32 indexed orderId, address indexed treasury, uint256 tokenAmount, bytes32 transRefHash);
    event Refunded(bytes32 indexed orderId, address indexed payer, uint256 tokenAmount, address caller);

    uint256 private constant PAYER_PK = 0xA11CE;
    uint256 private constant QUOTE_SIGNER_PK = 0x5E11E;
    uint64 private constant REFUND_DELAY = 60;
    uint64 private constant PROCESSING_TIMEOUT = 600;

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant QUOTE_TYPEHASH = keccak256(
        "Quote(bytes32 orderId,address payer,bytes32 qrCommitment,uint256 thbSatang,uint256 tokenAmount,uint256 expiry)"
    );
    bytes32 private constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");

    MockUSDC private usdc;
    PromptPayTreasury private promptPay;
    address private payer;
    address private quoteSigner;
    address private operator;
    address private treasuryAddr;
    address private stranger;

    function setUp() public {
        vm.warp(1_800_000_000);
        payer = vm.addr(PAYER_PK);
        quoteSigner = vm.addr(QUOTE_SIGNER_PK);
        operator = makeAddr("operator");
        treasuryAddr = makeAddr("treasury");
        stranger = makeAddr("stranger");

        usdc = new MockUSDC();
        promptPay = new PromptPayTreasury(usdc, treasuryAddr, quoteSigner, operator, REFUND_DELAY, PROCESSING_TIMEOUT);
        usdc.mint(payer, 100_000_000);
    }

    function _quote(bytes32 orderId, uint256 tokenAmount, uint256 expiry)
        internal
        view
        returns (IPromptPayTreasury.Quote memory)
    {
        return IPromptPayTreasury.Quote({
            orderId: orderId,
            payer: payer,
            qrCommitment: keccak256("qr-commitment"),
            thbSatang: 12_345,
            tokenAmount: tokenAmount,
            expiry: expiry
        });
    }

    function _quoteNow(bytes32 orderId, uint256 tokenAmount)
        internal
        view
        returns (IPromptPayTreasury.Quote memory)
    {
        return _quote(orderId, tokenAmount, block.timestamp + 120);
    }

    function _noPermit() internal pure returns (IPromptPayTreasury.Permit memory) {
        return IPromptPayTreasury.Permit(0, 0, 0, 0);
    }

    function _domainSeparator() internal view returns (bytes32) {
        return keccak256(
            abi.encode(
                DOMAIN_TYPEHASH,
                keccak256("PromptPayTreasury"),
                keccak256("1"),
                block.chainid,
                address(promptPay)
            )
        );
    }

    function _quoteDigest(IPromptPayTreasury.Quote memory q) internal view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                QUOTE_TYPEHASH,
                q.orderId,
                q.payer,
                q.qrCommitment,
                q.thbSatang,
                q.tokenAmount,
                q.expiry
            )
        );
        return MessageHashUtils.toTypedDataHash(_domainSeparator(), structHash);
    }

    function _signWith(uint256 pk, IPromptPayTreasury.Quote memory q) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, _quoteDigest(q));
        return abi.encodePacked(r, s, v);
    }

    function _permitFor(uint256 pk, uint256 value, uint256 deadline)
        internal
        view
        returns (IPromptPayTreasury.Permit memory)
    {
        address owner = vm.addr(pk);
        bytes32 domain = keccak256(
            abi.encode(
                DOMAIN_TYPEHASH,
                keccak256("USD Coin"),
                keccak256("1"),
                block.chainid,
                address(usdc)
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                PERMIT_TYPEHASH,
                owner,
                address(promptPay),
                value,
                usdc.nonces(owner),
                deadline
            )
        );
        bytes32 digest = MessageHashUtils.toTypedDataHash(domain, structHash);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return IPromptPayTreasury.Permit(deadline, v, r, s);
    }

    function _approvePayer() internal {
        vm.prank(payer);
        usdc.approve(address(promptPay), type(uint256).max);
    }

    function _payWithApproval(IPromptPayTreasury.Quote memory q) internal {
        _approvePayer();
        vm.prank(q.payer);
        promptPay.payPromptPay(q, _signWith(QUOTE_SIGNER_PK, q), _noPermit());
    }

    function _status(bytes32 orderId) internal view returns (IPromptPayTreasury.Status) {
        (,,,, IPromptPayTreasury.Status status) = promptPay.orders(orderId);
        return status;
    }

    function test_badSignatureReverts() public {
        bytes32 orderId = keccak256("bad-sig");
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, 1_000_000);
        bytes memory sig = _signWith(PAYER_PK, q);
        _approvePayer();

        vm.prank(payer);
        vm.expectRevert();
        promptPay.payPromptPay(q, sig, _noPermit());
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.None));
    }

    function test_expiredQuoteReverts() public {
        bytes32 orderId = keccak256("expired");
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, 1_000_000);
        bytes memory sig = _signWith(QUOTE_SIGNER_PK, q);
        _approvePayer();
        vm.warp(q.expiry + 1);

        vm.prank(payer);
        vm.expectRevert();
        promptPay.payPromptPay(q, sig, _noPermit());
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.None));
    }

    function test_wrongPayerReverts() public {
        bytes32 orderId = keccak256("wrong-payer");
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, 1_000_000);
        bytes memory sig = _signWith(QUOTE_SIGNER_PK, q);

        vm.prank(stranger);
        vm.expectRevert();
        promptPay.payPromptPay(q, sig, _noPermit());
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.None));
    }

    function test_reusedOrderIdReverts() public {
        bytes32 orderId = keccak256("reused");
        IPromptPayTreasury.Quote memory first = _quoteNow(orderId, 1_000_000);
        _payWithApproval(first);
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Paid));

        IPromptPayTreasury.Quote memory second = _quoteNow(orderId, 1_000_000);
        vm.prank(payer);
        vm.expectRevert();
        promptPay.payPromptPay(second, _signWith(QUOTE_SIGNER_PK, second), _noPermit());
        assertEq(usdc.balanceOf(address(promptPay)), 1_000_000);
    }

    function test_overCapReverts() public {
        bytes32 orderId = keccak256("over-cap");
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, 5_000_001);
        bytes memory sig = _signWith(QUOTE_SIGNER_PK, q);
        _approvePayer();

        vm.prank(payer);
        vm.expectRevert();
        promptPay.payPromptPay(q, sig, _noPermit());
    }

    function test_exactCapSucceeds() public {
        bytes32 orderId = keccak256("at-cap");
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, 5_000_000);
        _payWithApproval(q);
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Paid));
        assertEq(usdc.balanceOf(address(promptPay)), 5_000_000);
    }

    function test_settleBeforeProcessingReverts() public {
        bytes32 orderId = keccak256("settle-early");
        _payWithApproval(_quoteNow(orderId, 1_000_000));

        vm.prank(operator);
        vm.expectRevert();
        promptPay.recordSettlement(orderId, keccak256("ref"));
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Paid));
    }

    function test_settleTwiceOnlyOneSettlement() public {
        bytes32 orderId = keccak256("settle-twice");
        uint256 amount = 2_000_000;
        _payWithApproval(_quoteNow(orderId, amount));
        vm.prank(operator);
        promptPay.markProcessing(orderId);
        vm.prank(operator);
        promptPay.recordSettlement(orderId, keccak256("DEMO-0001"));
        assertEq(usdc.balanceOf(treasuryAddr), amount);

        vm.prank(operator);
        vm.expectRevert();
        promptPay.recordSettlement(orderId, keccak256("DEMO-0001"));
        assertEq(usdc.balanceOf(treasuryAddr), amount);
        assertEq(usdc.balanceOf(address(promptPay)), 0);
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Settled));
    }

    function test_earlyRefundReverts() public {
        bytes32 orderId = keccak256("early-refund");
        uint256 amount = 1_000_000;
        _payWithApproval(_quoteNow(orderId, amount));
        (, uint256 tokenAmount, uint64 refundableAt,,) = promptPay.orders(orderId);
        assertEq(tokenAmount, amount);
        vm.warp(refundableAt - 1);

        vm.prank(payer);
        vm.expectRevert();
        promptPay.refund(orderId);
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Paid));
    }

    function test_refundByStrangerReverts() public {
        bytes32 orderId = keccak256("stranger-refund");
        _payWithApproval(_quoteNow(orderId, 1_000_000));
        (, , uint64 refundableAt,,) = promptPay.orders(orderId);
        vm.warp(refundableAt);

        vm.prank(stranger);
        vm.expectRevert();
        promptPay.refund(orderId);
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Paid));
    }

    function test_payerRefundAfterDelay() public {
        bytes32 orderId = keccak256("payer-refund");
        uint256 amount = 1_000_000;
        _payWithApproval(_quoteNow(orderId, amount));
        uint256 payerBalanceAfterPay = usdc.balanceOf(payer);
        (, , uint64 refundableAt,,) = promptPay.orders(orderId);
        vm.warp(refundableAt);

        vm.expectEmit(true, true, false, true, address(promptPay));
        emit Refunded(orderId, payer, amount, payer);
        vm.prank(payer);
        promptPay.refund(orderId);

        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Refunded));
        assertEq(usdc.balanceOf(payer), payerBalanceAfterPay + amount);
        assertEq(usdc.balanceOf(address(promptPay)), 0);
    }

    function test_refundDuringProcessingReverts() public {
        bytes32 orderId = keccak256("processing-refund-early");
        _payWithApproval(_quoteNow(orderId, 1_000_000));
        vm.prank(operator);
        promptPay.markProcessing(orderId);
        vm.warp(block.timestamp + 1);

        vm.prank(payer);
        vm.expectRevert();
        promptPay.refund(orderId);
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Processing));
    }

    function test_refundAfterProcessingTimeoutSucceeds() public {
        bytes32 orderId = keccak256("processing-refund-late");
        uint256 amount = 1_000_000;
        _payWithApproval(_quoteNow(orderId, amount));
        vm.prank(operator);
        promptPay.markProcessing(orderId);
        (, , , uint64 processingAt,) = promptPay.orders(orderId);

        vm.warp(uint256(processingAt) + PROCESSING_TIMEOUT);
        vm.prank(payer);
        vm.expectRevert();
        promptPay.refund(orderId);

        vm.warp(uint256(processingAt) + PROCESSING_TIMEOUT + 1);
        vm.prank(payer);
        promptPay.refund(orderId);
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Refunded));
        assertEq(usdc.balanceOf(address(promptPay)), 0);
    }

    function test_settleAfterRefundReverts() public {
        bytes32 orderId = keccak256("settle-after-refund");
        _payWithApproval(_quoteNow(orderId, 1_000_000));
        (, , uint64 refundableAt,,) = promptPay.orders(orderId);
        vm.warp(refundableAt);
        vm.prank(payer);
        promptPay.refund(orderId);

        vm.prank(operator);
        vm.expectRevert();
        promptPay.recordSettlement(orderId, keccak256("ref"));
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Refunded));
    }

    function test_settlementTransfersUsdcToTreasury() public {
        bytes32 orderId = keccak256("settlement-transfer");
        uint256 amount = 2_500_000;
        bytes32 transRefHash = keccak256("DEMO-0001");
        _payWithApproval(_quoteNow(orderId, amount));
        vm.prank(operator);
        promptPay.markProcessing(orderId);

        vm.expectEmit(true, true, false, true, address(promptPay));
        emit Settled(orderId, treasuryAddr, amount, transRefHash);
        vm.prank(operator);
        promptPay.recordSettlement(orderId, transRefHash);

        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Settled));
        assertEq(usdc.balanceOf(treasuryAddr), amount);
        assertEq(usdc.balanceOf(address(promptPay)), 0);
    }

    function test_ordersGetterTracksLifecycle() public {
        bytes32 orderId = keccak256("getter");
        uint256 amount = 1_500_000;
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, amount);
        _payWithApproval(q);

        (address orderPayer, uint256 tokenAmount, uint64 refundableAt, uint64 processingAt, IPromptPayTreasury.Status status) =
            promptPay.orders(orderId);
        assertEq(orderPayer, payer);
        assertEq(tokenAmount, amount);
        assertEq(uint256(refundableAt), block.timestamp + REFUND_DELAY);
        assertEq(uint256(processingAt), 0);
        assertEq(uint256(status), uint256(IPromptPayTreasury.Status.Paid));

        vm.warp(block.timestamp + 5);
        vm.expectEmit(true, false, false, true, address(promptPay));
        emit ProcessingStarted(orderId, block.timestamp);
        vm.prank(operator);
        promptPay.markProcessing(orderId);

        (,,, uint64 newProcessingAt, IPromptPayTreasury.Status newStatus) = promptPay.orders(orderId);
        assertEq(uint256(newProcessingAt), block.timestamp);
        assertEq(uint256(newStatus), uint256(IPromptPayTreasury.Status.Processing));
    }

    function test_emitsPaymentReceived() public {
        bytes32 orderId = keccak256("payment-event");
        uint256 amount = 1_200_000;
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, amount);
        _approvePayer();

        vm.expectEmit(true, true, false, true, address(promptPay));
        emit PaymentReceived(
            orderId,
            payer,
            q.qrCommitment,
            q.thbSatang,
            amount,
            block.timestamp + REFUND_DELAY
        );
        vm.prank(payer);
        promptPay.payPromptPay(q, _signWith(QUOTE_SIGNER_PK, q), _noPermit());
    }

    function test_validPermitWithZeroAllowance() public {
        bytes32 orderId = keccak256("permit-valid");
        uint256 amount = 1_000_000;
        assertEq(usdc.allowance(payer, address(promptPay)), 0);
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, amount);
        IPromptPayTreasury.Permit memory p = _permitFor(PAYER_PK, amount, q.expiry);

        vm.prank(payer);
        promptPay.payPromptPay(q, _signWith(QUOTE_SIGNER_PK, q), p);
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Paid));
        assertEq(usdc.balanceOf(address(promptPay)), amount);
    }

    function test_invalidPermitFallsBackToAllowance() public {
        bytes32 orderId = keccak256("permit-fallback");
        uint256 amount = 1_000_000;
        _approvePayer();
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, amount);
        IPromptPayTreasury.Permit memory badPermit = _permitFor(PAYER_PK, amount, q.expiry);
        badPermit.r = bytes32(uint256(badPermit.r) ^ 1);

        vm.prank(payer);
        promptPay.payPromptPay(q, _signWith(QUOTE_SIGNER_PK, q), badPermit);
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Paid));
    }

    function test_badPermitWithoutAllowanceReverts() public {
        bytes32 orderId = keccak256("permit-no-allowance");
        uint256 amount = 1_000_000;
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, amount);
        IPromptPayTreasury.Permit memory badPermit = _permitFor(QUOTE_SIGNER_PK, amount, q.expiry);

        vm.prank(payer);
        vm.expectRevert();
        promptPay.payPromptPay(q, _signWith(QUOTE_SIGNER_PK, q), badPermit);
    }

    function test_zeroPermitDeadlineUsesAllowance() public {
        bytes32 orderId = keccak256("permit-zero");
        uint256 amount = 1_000_000;
        _approvePayer();
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, amount);

        vm.prank(payer);
        promptPay.payPromptPay(q, _signWith(QUOTE_SIGNER_PK, q), _noPermit());
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Paid));
    }

    function test_operatorCanRefundAnytime() public {
        bytes32 paidId = keccak256("operator-refund-paid");
        uint256 amount = 1_000_000;
        _payWithApproval(_quoteNow(paidId, amount));
        vm.expectEmit(true, true, false, true, address(promptPay));
        emit Refunded(paidId, payer, amount, operator);
        vm.prank(operator);
        promptPay.refund(paidId);
        assertEq(uint256(_status(paidId)), uint256(IPromptPayTreasury.Status.Refunded));

        bytes32 processingId = keccak256("operator-refund-processing");
        _payWithApproval(_quoteNow(processingId, amount));
        vm.prank(operator);
        promptPay.markProcessing(processingId);
        vm.prank(operator);
        promptPay.refund(processingId);
        assertEq(uint256(_status(processingId)), uint256(IPromptPayTreasury.Status.Refunded));
    }

    function test_operatorOnlyFunctions() public {
        bytes32 orderId = keccak256("operator-only");
        _payWithApproval(_quoteNow(orderId, 1_000_000));

        vm.prank(stranger);
        vm.expectRevert();
        promptPay.markProcessing(orderId);
        vm.prank(payer);
        vm.expectRevert();
        promptPay.markProcessing(orderId);
        vm.prank(operator);
        promptPay.markProcessing(orderId);

        vm.prank(stranger);
        vm.expectRevert();
        promptPay.recordSettlement(orderId, keccak256("ref"));
        vm.prank(payer);
        vm.expectRevert();
        promptPay.recordSettlement(orderId, keccak256("ref"));
        vm.prank(operator);
        promptPay.recordSettlement(orderId, keccak256("ref"));
    }

    function test_pauseBlocksNewPaymentsButNotRefunds() public {
        bytes32 firstId = keccak256("pause-first");
        uint256 amount = 1_000_000;
        _payWithApproval(_quoteNow(firstId, amount));

        promptPay.pause();
        bytes32 blockedId = keccak256("pause-blocked");
        IPromptPayTreasury.Quote memory blockedQuote = _quoteNow(blockedId, amount);
        _approvePayer();
        vm.prank(payer);
        vm.expectRevert();
        promptPay.payPromptPay(blockedQuote, _signWith(QUOTE_SIGNER_PK, blockedQuote), _noPermit());

        (, , uint64 refundableAt,,) = promptPay.orders(firstId);
        vm.warp(refundableAt);
        vm.prank(payer);
        promptPay.refund(firstId);
        assertEq(uint256(_status(firstId)), uint256(IPromptPayTreasury.Status.Refunded));

        promptPay.unpause();
        bytes32 thirdId = keccak256("pause-third");
        _payWithApproval(_quoteNow(thirdId, amount));
        assertEq(uint256(_status(thirdId)), uint256(IPromptPayTreasury.Status.Paid));
    }

    function test_ownerSettersAndAccessControl() public {
        vm.prank(stranger);
        vm.expectRevert();
        promptPay.setQuoteSigner(stranger);
        vm.prank(stranger);
        vm.expectRevert();
        promptPay.setOperator(stranger);
        vm.prank(stranger);
        vm.expectRevert();
        promptPay.setTreasury(stranger);
        vm.prank(stranger);
        vm.expectRevert();
        promptPay.setRefundDelay(1);
        vm.prank(stranger);
        vm.expectRevert();
        promptPay.setProcessingTimeout(1);
        vm.prank(stranger);
        vm.expectRevert();
        promptPay.pause();

        uint256 newSignerPk = 0xCAFE;
        address newSigner = vm.addr(newSignerPk);
        address newOperator = makeAddr("newOperator");
        address newTreasury = makeAddr("newTreasury");
        promptPay.setQuoteSigner(newSigner);
        promptPay.setOperator(newOperator);
        promptPay.setTreasury(newTreasury);
        promptPay.setRefundDelay(120);
        promptPay.setProcessingTimeout(300);
        assertEq(promptPay.quoteSigner(), newSigner);
        assertEq(promptPay.operator(), newOperator);
        assertEq(promptPay.treasury(), newTreasury);
        assertEq(promptPay.refundDelay(), 120);
        assertEq(promptPay.processingTimeout(), 300);

        bytes32 orderId = keccak256("rotated-signer");
        IPromptPayTreasury.Quote memory q = _quoteNow(orderId, 1_000_000);
        _approvePayer();
        vm.prank(payer);
        vm.expectRevert();
        promptPay.payPromptPay(q, _signWith(QUOTE_SIGNER_PK, q), _noPermit());

        vm.prank(payer);
        promptPay.payPromptPay(q, _signWith(newSignerPk, q), _noPermit());
        assertEq(uint256(_status(orderId)), uint256(IPromptPayTreasury.Status.Paid));
    }

    function test_zeroQuoteFieldsRevert() public {
        bytes32 zeroThbId = keccak256("zero-thb");
        IPromptPayTreasury.Quote memory zeroThb = _quoteNow(zeroThbId, 1_000_000);
        zeroThb.thbSatang = 0;
        bytes memory zeroThbSig = _signWith(QUOTE_SIGNER_PK, zeroThb);
        _approvePayer();
        vm.prank(payer);
        vm.expectRevert();
        promptPay.payPromptPay(zeroThb, zeroThbSig, _noPermit());

        bytes32 zeroTokenId = keccak256("zero-token");
        IPromptPayTreasury.Quote memory zeroToken = _quoteNow(zeroTokenId, 0);
        bytes memory zeroTokenSig = _signWith(QUOTE_SIGNER_PK, zeroToken);
        vm.prank(payer);
        vm.expectRevert();
        promptPay.payPromptPay(zeroToken, zeroTokenSig, _noPermit());
    }

    function test_onchainEip712Vector() public {
        address vectorPayer = 0x1111111111111111111111111111111111111111;
        address vectorContract = 0x2222222222222222222222222222222222222222;
        uint256 vectorSignerPk = 0x12345;
        address vectorSigner = vm.addr(vectorSignerPk);

        vm.chainId(10);
        vm.warp(1_700_000_000);
        usdc.mint(vectorPayer, 5_000_000);
        deployCodeTo(
            "PromptPayTreasury.sol:PromptPayTreasury",
            abi.encode(usdc, treasuryAddr, vectorSigner, operator, REFUND_DELAY, PROCESSING_TIMEOUT),
            vectorContract
        );
        PromptPayTreasury vectorPromptPay = PromptPayTreasury(vectorContract);

        IPromptPayTreasury.Quote memory q = IPromptPayTreasury.Quote({
            orderId: 0x7dfd8274209068e4ed212cd6fa902f6f1274f4cc56d9bbb1d5b0c6a2c9aad7ba,
            payer: vectorPayer,
            qrCommitment: 0x3cb0616c711623a1d68e1f9586771ba17ba4fed4d9f29f03eea1831c122fc949,
            thbSatang: 12_345,
            tokenAmount: 5_000_000,
            expiry: 1_800_000_000
        });
        bytes32 vectorDigest = 0x5d62c5f538201ad19846ff1d212f70ca8ef9fa1a87e8675070a29d48350955e6;
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(vectorSignerPk, vectorDigest);

        vm.prank(vectorPayer);
        usdc.approve(vectorContract, 5_000_000);
        vm.prank(vectorPayer);
        vectorPromptPay.payPromptPay(q, abi.encodePacked(r, s, v), _noPermit());

        (,,,, IPromptPayTreasury.Status vectorStatus) = vectorPromptPay.orders(q.orderId);
        assertEq(uint256(vectorStatus), uint256(IPromptPayTreasury.Status.Paid));
    }
}
