// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IArbitrableV2} from "@kleros/kleros-v2-contracts/arbitration/interfaces/IArbitrableV2.sol";

interface IProtectedBooking is IArbitrableV2 {
    enum Status {
        None,
        Offered,
        Accepted,
        Released,
        Disputed,
        Ruled,
        Refunded
    }

    event BookingStatusChanged(bytes32 indexed bookingId, uint8 status);

    event Ruled(bytes32 indexed bookingId, uint256 ruling, uint256 sellerPaid, uint256 payerPaid);

    function offer(
        bytes32 bookingId,
        address seller,
        uint256 amount,
        uint64 serviceTime,
        uint64 acceptDeadline,
        uint64 complaintWindow,
        bytes32 termsHash
    ) external;

    function accept(bytes32 bookingId) external;
    function release(bytes32 bookingId) external;
    function dispute(bytes32 bookingId, string calldata evidenceUri) external payable;
    function cancel(bytes32 bookingId) external;

    function bookings(bytes32 bookingId)
        external
        view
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
        );
}
