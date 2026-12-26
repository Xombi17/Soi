// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IArbitrableV2} from "@kleros/kleros-v2-contracts/arbitration/interfaces/IArbitrableV2.sol";
import {IArbitratorV2} from "@kleros/kleros-v2-contracts/arbitration/interfaces/IArbitratorV2.sol";

contract MockKlerosCore is IArbitratorV2 {
    uint256 public cost = 0.00081 ether;
    uint256 public nextDisputeId;
    uint256 public lastNumberOfChoices;
    bytes public lastExtraData;
    uint256 public lastValue;
    address public lastArbitrable;

    function setCost(uint256 newCost) external {
        cost = newCost;
    }

    function createDispute(uint256 numberOfChoices, bytes calldata extraData)
        external
        payable
        override
        returns (uint256 disputeId)
    {
        require(msg.value >= cost, "fee");
        disputeId = nextDisputeId++;
        lastNumberOfChoices = numberOfChoices;
        lastExtraData = extraData;
        lastValue = msg.value;
        lastArbitrable = msg.sender;
        emit DisputeCreation(disputeId, IArbitrableV2(msg.sender));
    }

    function createDispute(uint256, bytes calldata, IERC20, uint256) external pure override returns (uint256) {
        revert("erc20 unsupported");
    }

    function arbitrationCost(bytes calldata) external view override returns (uint256) {
        return cost;
    }

    function arbitrationCost(bytes calldata, IERC20) external view override returns (uint256) {
        return cost;
    }

    function currentRuling(uint256) external pure override returns (uint256, bool, bool) {
        return (0, false, false);
    }

    function ruleOn(address arbitrable, uint256 disputeId, uint256 ruling) external {
        IArbitrableV2(arbitrable).rule(disputeId, ruling);
    }
}
