// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IArbitratorV2} from "@kleros/kleros-v2-contracts/arbitration/interfaces/IArbitratorV2.sol";
import {
    IDisputeTemplateRegistry
} from "@kleros/kleros-v2-contracts/arbitration/interfaces/IDisputeTemplateRegistry.sol";

import {IProtectedBooking} from "./interfaces/IProtectedBooking.sol";

contract ProtectedBooking is IProtectedBooking, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_AMOUNT = 5_000_000;
    uint256 private constant NUMBER_OF_CHOICES = 3;
    uint256 private constant DISPUTE_KIT_CLASSIC = 1;

    struct Booking {
        address payer;
        address seller;
        uint256 amount;
        uint64 serviceTime;
        uint64 acceptDeadline;
        uint64 complaintWindow;
        bytes32 termsHash;
        uint256 disputeId;
        uint256 ruling;
        Status status;
    }

    IERC20 public immutable usdc;
    IArbitratorV2 public immutable arbitrator;
    IDisputeTemplateRegistry public immutable templateRegistry;
    uint256 public immutable courtId;
    uint256 public immutable minJurors;
    uint256 public immutable templateId;
    bytes public extraData;

    mapping(bytes32 bookingId => Booking) private _bookings;
    mapping(uint256 disputeId => bytes32 bookingId) public disputeToBooking;
    mapping(bytes32 bookingId => string) public evidenceUri;

    constructor(
        IERC20 usdc_,
        IArbitratorV2 arbitrator_,
        IDisputeTemplateRegistry templateRegistry_,
        uint256 courtId_,
        uint256 minJurors_,
        string memory templateData,
        string memory templateDataMappings
    ) {
        require(address(usdc_) != address(0), "zero usdc");
        require(address(arbitrator_) != address(0), "zero arbitrator");
        require(address(templateRegistry_) != address(0), "zero template registry");
        require(courtId_ != 0, "zero court");
        require(minJurors_ != 0, "zero jurors");

        usdc = usdc_;
        arbitrator = arbitrator_;
        templateRegistry = templateRegistry_;
        courtId = courtId_;
        minJurors = minJurors_;
        // KlerosCore reads court, minJurors and disputeKit from three 32-byte words.
        extraData = abi.encode(courtId_, minJurors_, DISPUTE_KIT_CLASSIC);
        templateId = templateRegistry_.setDisputeTemplate("", templateData, templateDataMappings);
    }

    function offer(
        bytes32 bookingId,
        address seller,
        uint256 amount,
        uint64 serviceTime,
        uint64 acceptDeadline,
        uint64 complaintWindow,
        bytes32 termsHash
    ) external override nonReentrant {
        Booking storage booking = _bookings[bookingId];
        require(booking.status == Status.None, "booking exists");
        require(seller != address(0), "zero seller");
        require(amount > 0 && amount <= MAX_AMOUNT, "bad amount");
        require(acceptDeadline <= serviceTime, "deadline after service");

        booking.payer = msg.sender;
        booking.seller = seller;
        booking.amount = amount;
        booking.serviceTime = serviceTime;
        booking.acceptDeadline = acceptDeadline;
        booking.complaintWindow = complaintWindow;
        booking.termsHash = termsHash;
        booking.status = Status.Offered;
        emit BookingStatusChanged(bookingId, uint8(Status.Offered));

        usdc.safeTransferFrom(msg.sender, address(this), amount);
    }

    function accept(bytes32 bookingId) external override {
        Booking storage booking = _bookings[bookingId];
        require(booking.status == Status.Offered, "not offered");
        require(msg.sender == booking.seller, "not seller");
        require(block.timestamp <= booking.acceptDeadline, "accept expired");

        booking.status = Status.Accepted;
        emit BookingStatusChanged(bookingId, uint8(Status.Accepted));
    }

    function release(bytes32 bookingId) external override nonReentrant {
        Booking storage booking = _bookings[bookingId];
        require(booking.status == Status.Accepted, "not accepted");
        if (msg.sender != booking.payer) {
            require(
                block.timestamp > uint256(booking.serviceTime) + uint256(booking.complaintWindow),
                "complaint window open"
            );
        }

        booking.status = Status.Released;
        emit BookingStatusChanged(bookingId, uint8(Status.Released));
        usdc.safeTransfer(booking.seller, booking.amount);
    }

    function dispute(bytes32 bookingId, string calldata _evidenceUri) external payable override nonReentrant {
        Booking storage booking = _bookings[bookingId];
        require(booking.status == Status.Accepted, "not accepted");
        require(msg.sender == booking.payer, "not payer");
        require(
            block.timestamp <= uint256(booking.serviceTime) + uint256(booking.complaintWindow),
            "complaint window closed"
        );

        uint256 cost = arbitrator.arbitrationCost(extraData);
        require(msg.value >= cost, "insufficient fee");

        uint256 disputeId = arbitrator.createDispute{value: cost}(NUMBER_OF_CHOICES, extraData);

        booking.status = Status.Disputed;
        booking.disputeId = disputeId;
        disputeToBooking[disputeId] = bookingId;
        evidenceUri[bookingId] = _evidenceUri;
        emit BookingStatusChanged(bookingId, uint8(Status.Disputed));
        emit DisputeRequest(arbitrator, disputeId, templateId);

        uint256 refund = msg.value - cost;
        if (refund > 0) {
            (bool refunded,) = payable(msg.sender).call{value: refund}("");
            require(refunded, "eth refund failed");
        }
    }

    function cancel(bytes32 bookingId) external override nonReentrant {
        Booking storage booking = _bookings[bookingId];
        require(booking.status == Status.Offered, "not offered");
        require(msg.sender == booking.payer, "not payer");
        require(block.timestamp > booking.acceptDeadline, "accept deadline open");

        booking.status = Status.Refunded;
        emit BookingStatusChanged(bookingId, uint8(Status.Refunded));
        usdc.safeTransfer(booking.payer, booking.amount);
    }

    function rule(uint256 disputeId, uint256 ruling) external override {
        require(msg.sender == address(arbitrator), "only arbitrator");

        bytes32 bookingId = disputeToBooking[disputeId];
        Booking storage booking = _bookings[bookingId];
        if (booking.status == Status.Ruled) {
            return;
        }
        require(booking.status == Status.Disputed, "not disputed");
        require(ruling <= 3, "bad ruling");

        uint256 sellerPaid;
        uint256 payerPaid;
        if (ruling <= 1) {
            sellerPaid = booking.amount;
        } else if (ruling == 2) {
            payerPaid = booking.amount;
        } else {
            sellerPaid = booking.amount / 2;
            payerPaid = booking.amount - sellerPaid;
        }

        booking.ruling = ruling;
        booking.status = Status.Ruled;
        emit BookingStatusChanged(bookingId, uint8(Status.Ruled));
        emit Ruled(bookingId, ruling, sellerPaid, payerPaid);

        if (sellerPaid > 0) {
            usdc.safeTransfer(booking.seller, sellerPaid);
        }
        if (payerPaid > 0) {
            usdc.safeTransfer(booking.payer, payerPaid);
        }
    }

    function bookings(bytes32 bookingId)
        external
        view
        override
        returns (
            address payer,
            address seller,
            uint256 amount,
            uint64 serviceTime,
            uint64 acceptDeadline,
            uint64 complaintWindow,
            bytes32 termsHash,
            uint256 disputeId,
            uint256 ruling,
            uint8 status
        )
    {
        Booking storage booking = _bookings[bookingId];
        return (
            booking.payer,
            booking.seller,
            booking.amount,
            booking.serviceTime,
            booking.acceptDeadline,
            booking.complaintWindow,
            booking.termsHash,
            booking.disputeId,
            booking.ruling,
            uint8(booking.status)
        );
    }
}
