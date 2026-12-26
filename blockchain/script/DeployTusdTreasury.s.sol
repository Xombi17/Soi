// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {PromptPayTreasury} from "../src/PromptPayTreasury.sol";

/// @notice Deploys a second PromptPayTreasury on OP Sepolia configured for tUSD.
contract DeployTusdTreasury is Script {
    address private constant QUOTE_SIGNER = 0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf;
    address private constant OPERATOR = 0xf9492B2a471Fe73137e5a44431003Be47e3cA670;

    function run() external returns (PromptPayTreasury deployed) {
        uint256 deployerKey = vm.envUint("DEPLOYER_KEY");
        require(vm.addr(deployerKey) == vm.envAddress("DEPLOYER_ADDRESS"), "deployer key mismatch");
        require(block.chainid == 11155420, "OP Sepolia only");
        address tusd = vm.envAddress("TUSD_ADDRESS");

        vm.startBroadcast(deployerKey);
        deployed =
            new PromptPayTreasury(IERC20(tusd), vm.envAddress("TREASURY_ADDRESS"), QUOTE_SIGNER, OPERATOR, 60, 600);
        vm.stopBroadcast();

        console2.log("PromptPayTreasuryTusd", address(deployed));
        console2.log("tUSD", tusd);
    }
}
