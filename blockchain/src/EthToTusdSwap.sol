// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

interface ITestUSD {
    function mint(address to, uint256 amount) external;
}

/// @notice Converts bridged testnet ETH into Test USD at an owner-set demo rate.
/// @dev No fee, no custody risk beyond collected ETH, which the owner can withdraw.
contract EthToTusdSwap is Ownable {
    ITestUSD public immutable tusd;
    /// @notice Raw tUSD (6 decimals) per 1 ETH (18 decimals).
    uint256 public tusdPerEth;

    event EthSwapped(address indexed payer, uint256 ethIn, uint256 tusdOut, uint256 rate);
    event RateUpdated(uint256 oldRate, uint256 newRate);

    error ZeroAddress();
    error ZeroAmount();
    error ZeroRate();
    error EthTransferFailed();

    constructor(address tusd_, uint256 tusdPerEth_) Ownable(msg.sender) {
        if (tusd_ == address(0)) revert ZeroAddress();
        if (tusdPerEth_ == 0) revert ZeroRate();
        tusd = ITestUSD(tusd_);
        tusdPerEth = tusdPerEth_;
    }

    /// @notice Sends the caller tUSD at `tusdPerEth` for the ETH attached.
    function swap() external payable returns (uint256 tusdOut) {
        if (msg.value == 0) revert ZeroAmount();
        tusdOut = (msg.value * tusdPerEth) / 1e18;
        if (tusdOut == 0) revert ZeroAmount();
        tusd.mint(msg.sender, tusdOut);
        emit EthSwapped(msg.sender, msg.value, tusdOut, tusdPerEth);
    }

    function setRate(uint256 newRate) external onlyOwner {
        if (newRate == 0) revert ZeroRate();
        uint256 oldRate = tusdPerEth;
        tusdPerEth = newRate;
        emit RateUpdated(oldRate, newRate);
    }

    function withdrawEth() external onlyOwner {
        (bool ok,) = owner().call{value: address(this).balance}("");
        if (!ok) revert EthTransferFailed();
    }
}
