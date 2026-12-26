// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";

import {EthToTusdSwap} from "../src/EthToTusdSwap.sol";
import {TestUSD} from "../src/TestUSD.sol";

/// @notice Deploys Test USD and the ETH -> tUSD swap. OP Sepolia only.
contract DeployTusd is Script {
    uint256 private constant INITIAL_RATE = 1_577_000_000; // $1,577 per ETH, 6 decimals

    function run() external returns (TestUSD tusd, EthToTusdSwap swap) {
        uint256 deployerKey = vm.envUint("DEPLOYER_KEY");
        require(vm.addr(deployerKey) == vm.envAddress("DEPLOYER_ADDRESS"), "deployer key mismatch");
        require(block.chainid == 11155420, "OP Sepolia only");

        vm.startBroadcast(deployerKey);
        tusd = new TestUSD();
        swap = new EthToTusdSwap(address(tusd), INITIAL_RATE);
        tusd.setMinter(address(swap), true);
        vm.stopBroadcast();

        console2.log("TestUSD", address(tusd));
        console2.log("EthToTusdSwap", address(swap));
        console2.log("tusdPerEth", INITIAL_RATE);
    }
}
