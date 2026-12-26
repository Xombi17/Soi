// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IPromptPayTreasury {
    enum Status {
        None,
        Paid,
        Processing,
        Settled,
        Refunded
    }

    struct Quote {
        bytes32 orderId;
        address payer;
        bytes32 qrCommitment;
        uint256 thbSatang;
        uint256 tokenAmount;
        uint256 expiry;
    }

    struct Permit {
        uint256 deadline;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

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

    function orders(bytes32 orderId)
        external
        view
        returns (address payer, uint256 tokenAmount, uint64 refundableAt, uint64 processingAt, Status status);

    function payPromptPay(Quote calldata q, bytes calldata sig, Permit calldata p) external;
    function markProcessing(bytes32 orderId) external;
    function recordSettlement(bytes32 orderId, bytes32 transRefHash) external;
    function refund(bytes32 orderId) external;
}
