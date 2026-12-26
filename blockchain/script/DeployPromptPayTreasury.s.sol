// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PromptPayTreasury} from "../src/PromptPayTreasury.sol";

contract DeployPromptPayTreasury is Script {
    address private constant USDC_OPTIMISM = 0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85;
    address private constant USDC_OPTIMISM_SEPOLIA = 0x5fd84259d66Cd46123540766Be93DFE6D43130D7;

    function run() external returns (PromptPayTreasury deployed) {
        uint256 deployerKey = vm.envUint("DEPLOYER_KEY");
        address deployer = vm.addr(deployerKey);
        require(deployer == vm.envAddress("DEPLOYER_ADDRESS"), "deployer key mismatch");

        address usdc;
        uint64 refundDelay;
        if (block.chainid == 11155420) {
            usdc = USDC_OPTIMISM_SEPOLIA;
            refundDelay = 60;
        } else if (block.chainid == 10) {
            usdc = USDC_OPTIMISM;
            refundDelay = 600;
        } else {
            revert("unsupported chain");
        }

        vm.startBroadcast(deployerKey);
        deployed = new PromptPayTreasury(
            IERC20(usdc),
            vm.envAddress("TREASURY_ADDRESS"),
            vm.envAddress("QUOTE_SIGNER_ADDRESS"),
            vm.envAddress("OPERATOR_ADDRESS"),
            refundDelay,
            600
        );
        vm.stopBroadcast();

        console2.log("PromptPayTreasury deployed at", address(deployed));
        console2.log("chainId", block.chainid);
        console2.log("usdc", usdc);
        console2.log("refundDelay", refundDelay);
    }
}
