// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Permit.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {IPromptPayTreasury} from "./interfaces/IPromptPayTreasury.sol";

contract PromptPayTreasury is IPromptPayTreasury, EIP712, Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 private constant MAX_TOKEN_AMOUNT = 5_000_000;
    bytes32 private constant QUOTE_TYPEHASH = keccak256(
        "Quote(bytes32 orderId,address payer,bytes32 qrCommitment,uint256 thbSatang,uint256 tokenAmount,uint256 expiry)"
    );

    struct Order {
        uint256 tokenAmount;
        uint64 refundableAt;
        uint64 processingAt;
        address payer;
        Status status;
    }

    IERC20 public immutable usdc;
    address public treasury;
    address public quoteSigner;
    address public operator;
    uint64 public refundDelay;
    uint64 public processingTimeout;

    mapping(bytes32 orderId => Order) private _orders;

    constructor(
        IERC20 usdc_,
        address treasury_,
        address quoteSigner_,
        address operator_,
        uint64 refundDelay_,
        uint64 processingTimeout_
    ) EIP712("PromptPayTreasury", "1") Ownable(msg.sender) {
        require(address(usdc_) != address(0), "zero usdc");
        require(treasury_ != address(0), "zero treasury");
        require(quoteSigner_ != address(0), "zero quote signer");
        require(operator_ != address(0), "zero operator");

        usdc = usdc_;
        treasury = treasury_;
        quoteSigner = quoteSigner_;
        operator = operator_;
        refundDelay = refundDelay_;
        processingTimeout = processingTimeout_;
    }

    function orders(bytes32 orderId)
        external
        view
        override
        returns (address payer, uint256 tokenAmount, uint64 refundableAt, uint64 processingAt, Status status)
    {
        Order storage order = _orders[orderId];
        return (order.payer, order.tokenAmount, order.refundableAt, order.processingAt, order.status);
    }

    function payPromptPay(Quote calldata q, bytes calldata sig, Permit calldata p)
        external
        override
        whenNotPaused
        nonReentrant
    {
        require(msg.sender == q.payer, "caller not payer");
        require(_orders[q.orderId].status == Status.None, "order exists");
        require(block.timestamp <= q.expiry, "quote expired");
        require(q.tokenAmount <= MAX_TOKEN_AMOUNT, "over cap");
        require(q.tokenAmount > 0, "zero amount");
        require(q.thbSatang > 0, "zero thb");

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
        require(ECDSA.recover(_hashTypedDataV4(structHash), sig) == quoteSigner, "bad signature");

        uint64 refundableAt = uint64(block.timestamp) + refundDelay;
        Order storage order = _orders[q.orderId];
        order.tokenAmount = q.tokenAmount;
        order.refundableAt = refundableAt;
        order.payer = q.payer;
        order.status = Status.Paid;

        if (p.deadline != 0) {
            try IERC20Permit(address(usdc)).permit(
                msg.sender, address(this), q.tokenAmount, p.deadline, p.v, p.r, p.s
            ) {} catch {}
        }
        usdc.safeTransferFrom(msg.sender, address(this), q.tokenAmount);

        emit PaymentReceived(q.orderId, q.payer, q.qrCommitment, q.thbSatang, q.tokenAmount, refundableAt);
    }

    function markProcessing(bytes32 orderId) external override {
        require(msg.sender == operator, "not operator");
        Order storage order = _orders[orderId];
        require(order.status == Status.Paid, "not paid");

        order.status = Status.Processing;
        order.processingAt = uint64(block.timestamp);
        emit ProcessingStarted(orderId, order.processingAt);
    }

    function recordSettlement(bytes32 orderId, bytes32 transRefHash) external override nonReentrant {
        require(msg.sender == operator, "not operator");
        Order storage order = _orders[orderId];
        require(order.status == Status.Processing, "not processing");

        order.status = Status.Settled;
        usdc.safeTransfer(treasury, order.tokenAmount);
        emit Settled(orderId, treasury, order.tokenAmount, transRefHash);
    }

    function refund(bytes32 orderId) external override nonReentrant {
        Order storage order = _orders[orderId];
        Status status = order.status;
        bool unsettled = status == Status.Paid || status == Status.Processing;
        require(unsettled, "not refundable");

        bool payerAllowed = msg.sender == order.payer
            && (
                (status == Status.Paid && block.timestamp >= order.refundableAt)
                    || (status == Status.Processing
                        && block.timestamp > uint256(order.processingAt) + processingTimeout)
            );
        bool operatorAllowed = msg.sender == operator && unsettled;
        require(payerAllowed || operatorAllowed, "not authorized");

        order.status = Status.Refunded;
        usdc.safeTransfer(order.payer, order.tokenAmount);
        emit Refunded(orderId, order.payer, order.tokenAmount, msg.sender);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function setQuoteSigner(address newQuoteSigner) external onlyOwner {
        require(newQuoteSigner != address(0), "zero quote signer");
        quoteSigner = newQuoteSigner;
    }

    function setOperator(address newOperator) external onlyOwner {
        require(newOperator != address(0), "zero operator");
        operator = newOperator;
    }

    function setTreasury(address newTreasury) external onlyOwner {
        require(newTreasury != address(0), "zero treasury");
        treasury = newTreasury;
    }

    function setRefundDelay(uint64 newRefundDelay) external onlyOwner {
        refundDelay = newRefundDelay;
    }

    function setProcessingTimeout(uint64 newProcessingTimeout) external onlyOwner {
        processingTimeout = newProcessingTimeout;
    }
}
