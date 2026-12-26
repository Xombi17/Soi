// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IArbitratorV2} from "@kleros/kleros-v2-contracts/arbitration/interfaces/IArbitratorV2.sol";

import {ProtectedBooking} from "../src/ProtectedBooking.sol";
import {IProtectedBooking} from "../src/interfaces/IProtectedBooking.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";
import {MockKlerosCore} from "./mocks/MockKlerosCore.sol";
import {MockDisputeTemplateRegistry} from "./mocks/MockDisputeTemplateRegistry.sol";

contract ProtectedBookingTest is Test {
    event BookingStatusChanged(bytes32 indexed bookingId, uint8 status);
    event Ruled(bytes32 indexed bookingId, uint256 ruling, uint256 sellerPaid, uint256 payerPaid);
    event DisputeRequest(address indexed _arbitrator, uint256 indexed _arbitratorDisputeID, uint256 _templateId);

    uint256 private constant AMOUNT = 1_000_000;
    uint256 private constant MAX_AMOUNT = 5_000_000;
    string private constant TEMPLATE_DATA = "{\"title\":\"Did the seller deliver the booking as described?\"}";
    string private constant TEMPLATE_MAPPINGS = "[]";

    MockUSDC private usdc;
    MockKlerosCore private core;
    MockDisputeTemplateRegistry private registry;
    ProtectedBooking private booking;

    address private payer;
    address private seller;
    address private stranger;

    function setUp() public {
        vm.warp(1_800_000_000);
        vm.txGasPrice(0);
        payer = makeAddr("payer");
        seller = makeAddr("seller");
        stranger = makeAddr("stranger");

        usdc = new MockUSDC();
        core = new MockKlerosCore();
        registry = new MockDisputeTemplateRegistry();
        booking = new ProtectedBooking(
            IERC20(address(usdc)), IArbitratorV2(address(core)), registry, 8, 3, TEMPLATE_DATA, TEMPLATE_MAPPINGS
        );

        usdc.mint(payer, 100_000_000);
        vm.prank(payer);
        usdc.approve(address(booking), type(uint256).max);
        vm.deal(payer, 10 ether);
        vm.deal(seller, 1 ether);
        vm.deal(stranger, 1 ether);
    }

    function _bookingId(uint256 value) internal pure returns (bytes32) {
        return keccak256(abi.encode(value));
    }

    function _offer(bytes32 bookingId, uint256 amount)
        internal
        returns (uint64 serviceTime, uint64 acceptDeadline, uint64 complaintWindow)
    {
        serviceTime = uint64(block.timestamp) + 2 days;
        acceptDeadline = uint64(block.timestamp) + 1 hours;
        complaintWindow = 1 days;
        vm.prank(payer);
        booking.offer(bookingId, seller, amount, serviceTime, acceptDeadline, complaintWindow, keccak256("terms"));
    }

    function _accept(bytes32 bookingId) internal {
        vm.prank(seller);
        booking.accept(bookingId);
    }

    function _dispute(bytes32 bookingId) internal returns (uint256 disputeId) {
        disputeId = core.nextDisputeId();
        uint256 cost = core.cost();
        vm.prank(payer);
        booking.dispute{value: cost}(bookingId, "https://example.test/evidence");
    }

    function _disputed(bytes32 bookingId, uint256 amount) internal returns (uint256 disputeId) {
        _offer(bookingId, amount);
        _accept(bookingId);
        return _dispute(bookingId);
    }

    function _status(bytes32 bookingId) internal view returns (uint8) {
        (,,,,,,,,, uint8 status) = booking.bookings(bookingId);
        return status;
    }

    function test_constructorRegistersTemplateAndBuildsExtraData() public view {
        assertEq(booking.templateId(), 0);
        assertEq(registry.calls(), 1);
        assertEq(registry.lastTag(), "");
        assertEq(registry.lastData(), TEMPLATE_DATA);
        assertEq(registry.lastMappings(), TEMPLATE_MAPPINGS);
        assertEq(booking.extraData(), abi.encode(uint256(8), uint256(3), uint256(1)));
        assertEq(booking.extraData().length, 96);
        assertEq(address(booking.usdc()), address(usdc));
        assertEq(address(booking.arbitrator()), address(core));
        assertEq(address(booking.templateRegistry()), address(registry));
        assertEq(booking.courtId(), 8);
        assertEq(booking.minJurors(), 3);
        assertEq(booking.MAX_AMOUNT(), MAX_AMOUNT);
    }

    function test_offerAcceptRelease() public {
        bytes32 bookingId = _bookingId(1);
        uint64 serviceTime = uint64(block.timestamp) + 2 days;
        uint64 acceptDeadline = uint64(block.timestamp) + 1 hours;
        uint64 complaintWindow = 1 days;
        bytes32 termsHash = keccak256("terms");

        vm.expectEmit(true, false, false, true, address(booking));
        emit BookingStatusChanged(bookingId, uint8(IProtectedBooking.Status.Offered));
        vm.prank(payer);
        booking.offer(bookingId, seller, AMOUNT, serviceTime, acceptDeadline, complaintWindow, termsHash);

        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Offered));
        assertEq(usdc.balanceOf(payer), 100_000_000 - AMOUNT);
        assertEq(usdc.balanceOf(address(booking)), AMOUNT);

        vm.expectEmit(true, false, false, true, address(booking));
        emit BookingStatusChanged(bookingId, uint8(IProtectedBooking.Status.Accepted));
        _accept(bookingId);

        vm.expectEmit(true, false, false, true, address(booking));
        emit BookingStatusChanged(bookingId, uint8(IProtectedBooking.Status.Released));
        vm.prank(payer);
        booking.release(bookingId);

        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Released));
        assertEq(usdc.balanceOf(seller), AMOUNT);
        assertEq(usdc.balanceOf(address(booking)), 0);
    }

    function test_bookingsGetterReturnsFields() public {
        bytes32 bookingId = _bookingId(1);
        vm.prank(payer);
        booking.offer(
            bookingId,
            seller,
            AMOUNT,
            uint64(1_800_000_000 + 2 days),
            uint64(1_800_000_000 + 1 hours),
            1 days,
            keccak256("terms")
        );
        (
            address payer_,
            address seller_,
            uint256 amount_,
            uint64 serviceTime_,
            uint64 acceptDeadline_,
            uint64 complaintWindow_,
            bytes32 termsHash_,
            uint256 disputeId_,
            uint256 ruling_,
            uint8 status_
        ) = booking.bookings(bookingId);
        assertEq(payer_, payer);
        assertEq(seller_, seller);
        assertEq(amount_, AMOUNT);
        assertEq(serviceTime_, uint64(1_800_000_000 + 2 days));
        assertEq(acceptDeadline_, uint64(1_800_000_000 + 1 hours));
        assertEq(complaintWindow_, 1 days);
        assertEq(termsHash_, keccak256("terms"));
        assertEq(disputeId_, 0);
        assertEq(ruling_, 0);
        assertEq(status_, uint8(IProtectedBooking.Status.Offered));
    }

    function test_offerRejectsBadInputsAndReuse() public {
        bytes32 bookingId = _bookingId(2);
        uint64 nowTs = uint64(block.timestamp);

        vm.startPrank(payer);
        vm.expectRevert(bytes("bad amount"));
        booking.offer(bookingId, seller, 0, nowTs + 2 days, nowTs + 1 hours, 1 days, keccak256("terms"));
        vm.expectRevert(bytes("bad amount"));
        booking.offer(bookingId, seller, MAX_AMOUNT + 1, nowTs + 2 days, nowTs + 1 hours, 1 days, keccak256("terms"));
        vm.expectRevert(bytes("zero seller"));
        booking.offer(bookingId, address(0), AMOUNT, nowTs + 2 days, nowTs + 1 hours, 1 days, keccak256("terms"));
        vm.expectRevert(bytes("deadline after service"));
        booking.offer(bookingId, seller, AMOUNT, nowTs + 1 hours, nowTs + 2 hours, 1 days, keccak256("terms"));
        vm.stopPrank();

        _offer(bookingId, AMOUNT);
        vm.prank(payer);
        vm.expectRevert(bytes("booking exists"));
        booking.offer(bookingId, seller, AMOUNT, nowTs + 3 days, nowTs + 1 hours, 1 days, keccak256("terms"));
    }

    function test_exactMaxAmountIsAllowed() public {
        bytes32 bookingId = _bookingId(3);
        _offer(bookingId, MAX_AMOUNT);
        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Offered));
        assertEq(usdc.balanceOf(address(booking)), MAX_AMOUNT);
    }

    function test_acceptOnlySellerAndBeforeDeadline() public {
        bytes32 bookingId = _bookingId(4);
        (, uint64 acceptDeadline,) = _offer(bookingId, AMOUNT);

        vm.expectRevert(bytes("not seller"));
        vm.prank(stranger);
        booking.accept(bookingId);

        vm.warp(acceptDeadline);
        vm.expectEmit(true, false, false, true, address(booking));
        emit BookingStatusChanged(bookingId, uint8(IProtectedBooking.Status.Accepted));
        vm.prank(seller);
        booking.accept(bookingId);
        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Accepted));

        bytes32 lateBookingId = _bookingId(5);
        (, uint64 lateDeadline,) = _offer(lateBookingId, AMOUNT);
        vm.warp(uint256(lateDeadline) + 1);
        vm.expectRevert(bytes("accept expired"));
        vm.prank(seller);
        booking.accept(lateBookingId);
    }

    function test_cancelAfterDeadline() public {
        bytes32 bookingId = _bookingId(6);
        (, uint64 acceptDeadline,) = _offer(bookingId, AMOUNT);

        vm.expectRevert(bytes("accept deadline open"));
        vm.prank(payer);
        booking.cancel(bookingId);

        vm.warp(acceptDeadline);
        vm.expectRevert(bytes("accept deadline open"));
        vm.prank(payer);
        booking.cancel(bookingId);

        vm.warp(uint256(acceptDeadline) + 1);
        vm.expectRevert(bytes("not payer"));
        vm.prank(stranger);
        booking.cancel(bookingId);

        vm.expectEmit(true, false, false, true, address(booking));
        emit BookingStatusChanged(bookingId, uint8(IProtectedBooking.Status.Refunded));
        vm.prank(payer);
        booking.cancel(bookingId);

        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Refunded));
        assertEq(usdc.balanceOf(payer), 100_000_000);
        assertEq(usdc.balanceOf(address(booking)), 0);
    }

    function test_releaseBlockedBeforeComplaintWindowUnlessPayer() public {
        bytes32 bookingId = _bookingId(7);
        _offer(bookingId, AMOUNT);
        _accept(bookingId);

        vm.expectRevert(bytes("complaint window open"));
        vm.prank(stranger);
        booking.release(bookingId);

        vm.expectEmit(true, false, false, true, address(booking));
        emit BookingStatusChanged(bookingId, uint8(IProtectedBooking.Status.Released));
        vm.prank(payer);
        booking.release(bookingId);
        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Released));
        assertEq(usdc.balanceOf(seller), AMOUNT);
    }

    function test_releaseByAnyoneAfterComplaintWindow() public {
        bytes32 bookingId = _bookingId(8);
        (uint64 serviceTime,, uint64 complaintWindow) = _offer(bookingId, AMOUNT);
        _accept(bookingId);

        uint256 windowEnd = uint256(serviceTime) + uint256(complaintWindow);
        vm.warp(windowEnd);
        vm.expectRevert(bytes("complaint window open"));
        vm.prank(stranger);
        booking.release(bookingId);

        vm.warp(windowEnd + 1);
        vm.expectEmit(true, false, false, true, address(booking));
        emit BookingStatusChanged(bookingId, uint8(IProtectedBooking.Status.Released));
        vm.prank(stranger);
        booking.release(bookingId);
        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Released));
        assertEq(usdc.balanceOf(seller), AMOUNT);
    }

    function test_releaseBeforeAcceptedReverts() public {
        bytes32 bookingId = _bookingId(9);
        _offer(bookingId, AMOUNT);
        vm.expectRevert(bytes("not accepted"));
        vm.prank(payer);
        booking.release(bookingId);
    }

    function test_disputeInsufficientFeeReverts() public {
        bytes32 bookingId = _bookingId(10);
        _offer(bookingId, AMOUNT);
        _accept(bookingId);

        uint256 cost = core.cost();
        vm.expectRevert(bytes("insufficient fee"));
        vm.prank(payer);
        booking.dispute{value: cost - 1}(bookingId, "https://example.test/evidence");
        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Accepted));
    }

    function test_disputeByNonPayerReverts() public {
        bytes32 bookingId = _bookingId(11);
        _offer(bookingId, AMOUNT);
        _accept(bookingId);
        uint256 cost = core.cost();

        vm.expectRevert(bytes("not payer"));
        vm.prank(seller);
        booking.dispute{value: cost}(bookingId, "https://example.test/evidence");

        vm.expectRevert(bytes("not payer"));
        vm.prank(stranger);
        booking.dispute{value: cost}(bookingId, "https://example.test/evidence");
    }

    function test_disputeOutsideWindowReverts() public {
        bytes32 bookingId = _bookingId(12);
        (uint64 serviceTime,, uint64 complaintWindow) = _offer(bookingId, AMOUNT);
        _accept(bookingId);
        uint256 cost = core.cost();

        vm.warp(uint256(serviceTime) + uint256(complaintWindow) + 1);
        vm.expectRevert(bytes("complaint window closed"));
        vm.prank(payer);
        booking.dispute{value: cost}(bookingId, "https://example.test/evidence");
    }

    function test_disputeOnExactWindowBoundarySucceeds() public {
        bytes32 bookingId = _bookingId(13);
        (uint64 serviceTime,, uint64 complaintWindow) = _offer(bookingId, AMOUNT);
        _accept(bookingId);

        vm.warp(uint256(serviceTime) + uint256(complaintWindow));
        uint256 disputeId = _dispute(bookingId);
        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Disputed));
        assertEq(booking.disputeToBooking(disputeId), bookingId);
    }

    function test_disputeCreatesKlerosDisputeAndRefundsExcess() public {
        bytes32 bookingId = _bookingId(14);
        _offer(bookingId, AMOUNT);
        _accept(bookingId);

        uint256 cost = core.cost();
        uint256 excess = 0.5 ether;
        uint256 disputeId = core.nextDisputeId();
        uint256 payerEthBefore = payer.balance;

        vm.expectEmit(true, false, false, true, address(booking));
        emit BookingStatusChanged(bookingId, uint8(IProtectedBooking.Status.Disputed));
        vm.expectEmit(true, true, false, true, address(booking));
        emit DisputeRequest(address(core), disputeId, booking.templateId());
        vm.prank(payer);
        booking.dispute{value: cost + excess}(bookingId, "https://example.test/evidence/14");

        assertEq(core.lastNumberOfChoices(), 3);
        assertEq(core.lastExtraData(), abi.encode(uint256(8), uint256(3), uint256(1)));
        assertEq(core.lastValue(), cost);
        assertEq(core.lastArbitrable(), address(booking));

        (,,,,,,, uint256 storedDisputeId, uint256 ruling, uint8 status) = booking.bookings(bookingId);
        assertEq(storedDisputeId, disputeId);
        assertEq(ruling, 0);
        assertEq(status, uint8(IProtectedBooking.Status.Disputed));
        assertEq(booking.disputeToBooking(disputeId), bookingId);
        assertEq(booking.evidenceUri(bookingId), "https://example.test/evidence/14");
        assertEq(usdc.balanceOf(address(booking)), AMOUNT);
        assertEq(address(booking).balance, 0);
        assertEq(payer.balance, payerEthBefore - cost);
    }

    function test_disputeAtZeroExcessDoesNotRefund() public {
        bytes32 bookingId = _bookingId(15);
        _offer(bookingId, AMOUNT);
        _accept(bookingId);

        uint256 disputeId = _dispute(bookingId);
        assertEq(address(booking).balance, 0);
        assertEq(booking.disputeToBooking(disputeId), bookingId);
        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Disputed));
    }

    function test_doubleDisputeReverts() public {
        bytes32 bookingId = _bookingId(16);
        _offer(bookingId, AMOUNT);
        _accept(bookingId);
        _dispute(bookingId);
        uint256 cost = core.cost();
        vm.expectRevert(bytes("not accepted"));
        vm.prank(payer);
        booking.dispute{value: cost}(bookingId, "https://example.test/evidence/again");
    }

    function test_ruleOnlyArbitrator() public {
        bytes32 bookingId = _bookingId(17);
        uint256 disputeId = _disputed(bookingId, AMOUNT);

        vm.expectRevert(bytes("only arbitrator"));
        vm.prank(payer);
        booking.rule(disputeId, 1);

        vm.expectRevert(bytes("only arbitrator"));
        vm.prank(stranger);
        booking.rule(disputeId, 1);

        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Disputed));
    }

    function test_ruleUnknownDisputeReverts() public {
        vm.expectRevert(bytes("not disputed"));
        vm.prank(address(core));
        booking.rule(999, 1);
    }

    function test_ruleInvalidRulingReverts() public {
        bytes32 bookingId = _bookingId(18);
        uint256 disputeId = _disputed(bookingId, AMOUNT);
        vm.expectRevert(bytes("bad ruling"));
        vm.prank(address(core));
        booking.rule(disputeId, 4);
    }

    function test_rule0PaysSellerInFull() public {
        bytes32 bookingId = _bookingId(19);
        uint256 disputeId = _disputed(bookingId, AMOUNT);
        uint256 sellerBefore = usdc.balanceOf(seller);
        uint256 payerBefore = usdc.balanceOf(payer);

        vm.expectEmit(true, false, false, true, address(booking));
        emit BookingStatusChanged(bookingId, uint8(IProtectedBooking.Status.Ruled));
        vm.expectEmit(true, false, false, true, address(booking));
        emit Ruled(bookingId, 0, AMOUNT, 0);
        vm.prank(address(core));
        booking.rule(disputeId, 0);

        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Ruled));
        assertEq(usdc.balanceOf(seller), sellerBefore + AMOUNT);
        assertEq(usdc.balanceOf(payer), payerBefore);
        assertEq(usdc.balanceOf(address(booking)), 0);
        (,,,,,,,, uint256 ruling,) = booking.bookings(bookingId);
        assertEq(ruling, 0);
    }

    function test_rule1PaysSellerInFull() public {
        bytes32 bookingId = _bookingId(20);
        uint256 disputeId = _disputed(bookingId, AMOUNT);
        uint256 sellerBefore = usdc.balanceOf(seller);

        vm.expectEmit(true, false, false, true, address(booking));
        emit Ruled(bookingId, 1, AMOUNT, 0);
        vm.prank(address(core));
        booking.rule(disputeId, 1);

        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Ruled));
        assertEq(usdc.balanceOf(seller), sellerBefore + AMOUNT);
        assertEq(usdc.balanceOf(address(booking)), 0);
    }

    function test_rule2RefundsPayerInFull() public {
        bytes32 bookingId = _bookingId(21);
        uint256 disputeId = _disputed(bookingId, AMOUNT);
        uint256 sellerBefore = usdc.balanceOf(seller);
        uint256 payerBefore = usdc.balanceOf(payer);

        vm.expectEmit(true, false, false, true, address(booking));
        emit BookingStatusChanged(bookingId, uint8(IProtectedBooking.Status.Ruled));
        vm.expectEmit(true, false, false, true, address(booking));
        emit Ruled(bookingId, 2, 0, AMOUNT);
        vm.prank(address(core));
        booking.rule(disputeId, 2);

        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Ruled));
        assertEq(usdc.balanceOf(seller), sellerBefore);
        assertEq(usdc.balanceOf(payer), payerBefore + AMOUNT);
        assertEq(usdc.balanceOf(address(booking)), 0);
    }

    function test_rule3SplitsEvenly() public {
        bytes32 bookingId = _bookingId(22);
        uint256 disputeId = _disputed(bookingId, AMOUNT);
        uint256 sellerBefore = usdc.balanceOf(seller);
        uint256 payerBefore = usdc.balanceOf(payer);

        vm.expectEmit(true, false, false, true, address(booking));
        emit Ruled(bookingId, 3, AMOUNT / 2, AMOUNT / 2);
        vm.prank(address(core));
        booking.rule(disputeId, 3);

        assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Ruled));
        assertEq(usdc.balanceOf(seller), sellerBefore + AMOUNT / 2);
        assertEq(usdc.balanceOf(payer), payerBefore + AMOUNT / 2);
        assertEq(usdc.balanceOf(address(booking)), 0);
    }

    function test_rule3SplitConservesOddAmount() public {
        uint256 amount = AMOUNT + 1;
        bytes32 bookingId = _bookingId(23);
        uint256 disputeId = _disputed(bookingId, amount);
        uint256 sellerBefore = usdc.balanceOf(seller);
        uint256 payerBefore = usdc.balanceOf(payer);
        uint256 sellerPaid = amount / 2;
        uint256 payerPaid = amount - sellerPaid;

        vm.expectEmit(true, false, false, true, address(booking));
        emit Ruled(bookingId, 3, sellerPaid, payerPaid);
        vm.prank(address(core));
        booking.rule(disputeId, 3);

        assertEq(sellerPaid + payerPaid, amount);
        assertEq(usdc.balanceOf(seller), sellerBefore + sellerPaid);
        assertEq(usdc.balanceOf(payer), payerBefore + payerPaid);
        assertEq(usdc.balanceOf(address(booking)), 0);
    }

    function test_ruleNeverRevertsForValidRulings() public {
        for (uint256 ruling = 0; ruling <= 3; ruling++) {
            bytes32 bookingId = _bookingId(100 + ruling);
            uint256 disputeId = _disputed(bookingId, AMOUNT);
            vm.prank(address(core));
            booking.rule(disputeId, ruling);
            assertEq(_status(bookingId), uint8(IProtectedBooking.Status.Ruled));
            (,,,,,,,, uint256 storedRuling,) = booking.bookings(bookingId);
            assertEq(storedRuling, ruling);
            assertEq(usdc.balanceOf(address(booking)), 0);
        }
    }

    function test_ruleSecondCallIsIdempotent() public {
        bytes32 bookingId = _bookingId(24);
        uint256 disputeId = _disputed(bookingId, AMOUNT);
        uint256 sellerBefore = usdc.balanceOf(seller);

        vm.prank(address(core));
        booking.rule(disputeId, 1);
        assertEq(usdc.balanceOf(seller), sellerBefore + AMOUNT);

        vm.prank(address(core));
        booking.rule(disputeId, 2);
        assertEq(usdc.balanceOf(seller), sellerBefore + AMOUNT);

        (,,,,,,,, uint256 ruling,) = booking.bookings(bookingId);
        assertEq(ruling, 1);
    }

    function test_ruleAfterCancelOrReleaseReverts() public {
        bytes32 releasedId = _bookingId(25);
        _offer(releasedId, AMOUNT);
        _accept(releasedId);
        vm.prank(payer);
        booking.release(releasedId);
        vm.expectRevert(bytes("not disputed"));
        vm.prank(address(core));
        booking.rule(0, 1);

        bytes32 cancelledId = _bookingId(26);
        (, uint64 acceptDeadline,) = _offer(cancelledId, AMOUNT);
        vm.warp(uint256(acceptDeadline) + 1);
        vm.prank(payer);
        booking.cancel(cancelledId);
        vm.expectRevert(bytes("not disputed"));
        vm.prank(address(core));
        booking.rule(1, 1);
    }
}
