// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Testnet-only demo token. Not USDC or USDT.
contract TestUSD is ERC20, Ownable {
    mapping(address account => bool allowed) public minters;

    event MinterUpdated(address indexed account, bool allowed);

    error ZeroAddress();
    error NotMinter();

    constructor() ERC20("Test USD", "tUSD") Ownable(msg.sender) {
        minters[msg.sender] = true;
        emit MinterUpdated(msg.sender, true);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function setMinter(address account, bool allowed) external onlyOwner {
        if (account == address(0)) revert ZeroAddress();
        minters[account] = allowed;
        emit MinterUpdated(account, allowed);
    }

    function mint(address to, uint256 amount) external {
        if (!minters[msg.sender]) revert NotMinter();
        _mint(to, amount);
    }
}
