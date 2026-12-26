// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {EthToTusdSwap} from "../src/EthToTusdSwap.sol";

/// @notice Sends a tiny amount of OP Sepolia ETH through the swap and logs the tUSD received.
contract SmokeEthToTusdSwap is Script {
    uint256 private constant AMOUNT = 0.0002 ether;

    function run() external returns (uint256 tusdOut) {
        uint256 deployerKey = vm.envUint("DEPLOYER_KEY");
        address deployer = vm.addr(deployerKey);
        require(deployer == vm.envAddress("DEPLOYER_ADDRESS"), "deployer key mismatch");
        EthToTusdSwap swap = EthToTusdSwap(vm.envAddress("SWAP_ADDRESS"));
        IERC20 tusd = IERC20(vm.envAddress("TUSD_ADDRESS"));
        uint256 beforeBalance = tusd.balanceOf(deployer);

        vm.startBroadcast(deployerKey);
        tusdOut = swap.swap{value: AMOUNT}();
        vm.stopBroadcast();

        uint256 afterBalance = tusd.balanceOf(deployer);
        require(afterBalance - beforeBalance == tusdOut, "balance delta mismatch");
        console2.log("swap", address(swap));
        console2.log("tusd", address(tusd));
        console2.log("ethIn", AMOUNT);
        console2.log("tusdOut", tusdOut);
        console2.log("deployer tUSD balance", afterBalance);
    }
}
