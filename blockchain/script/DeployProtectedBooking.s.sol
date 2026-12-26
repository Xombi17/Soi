// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IArbitratorV2} from "@kleros/kleros-v2-contracts/arbitration/interfaces/IArbitratorV2.sol";
import {
    IDisputeTemplateRegistry
} from "@kleros/kleros-v2-contracts/arbitration/interfaces/IDisputeTemplateRegistry.sol";

import {ProtectedBooking} from "../src/ProtectedBooking.sol";

contract DeployProtectedBooking is Script {
    address private constant USDC_ARBITRUM_ONE = 0xaf88d065e77c8cC2239327C5EDb3A432268e5831;
    address private constant USDC_ARBITRUM_SEPOLIA = 0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d;
    IArbitratorV2 private constant CORE_ARBITRUM_ONE = IArbitratorV2(0x991d2df165670b9cac3B022f4B68D65b664222ea);
    IArbitratorV2 private constant CORE_ARBITRUM_SEPOLIA = IArbitratorV2(0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479);
    IDisputeTemplateRegistry private constant REGISTRY_ARBITRUM_ONE =
        IDisputeTemplateRegistry(0x0cFBaCA5C72e7Ca5fFABE768E135654fB3F2a5A2);
    IDisputeTemplateRegistry private constant REGISTRY_ARBITRUM_SEPOLIA =
        IDisputeTemplateRegistry(0xe763d31Cb096B4bc7294012B78FC7F148324ebcb);
    uint256 private constant MIN_JURORS = 3;

    function run() external returns (ProtectedBooking deployed) {
        uint256 deployerKey = vm.envUint("ARB_DEPLOYER_KEY");
        address deployer = vm.addr(deployerKey);
        require(deployer == vm.envAddress("ARB_DEPLOYER_ADDRESS"), "deployer key mismatch");

        address usdc;
        IArbitratorV2 core;
        IDisputeTemplateRegistry registry;
        uint256 courtId;
        string memory templateFile;

        if (block.chainid == 421614) {
            usdc = USDC_ARBITRUM_SEPOLIA;
            core = CORE_ARBITRUM_SEPOLIA;
            registry = REGISTRY_ARBITRUM_SEPOLIA;
            courtId = 8;
            templateFile = "booking-template.arbitrumSepolia.json";
        } else if (block.chainid == 42161) {
            usdc = USDC_ARBITRUM_ONE;
            core = CORE_ARBITRUM_ONE;
            registry = REGISTRY_ARBITRUM_ONE;
            courtId = 34;
            templateFile = "booking-template.arbitrumOne.json";
        } else {
            revert("unsupported chain");
        }

        string memory templateData = vm.readFile(string.concat(vm.projectRoot(), "/script/templates/", templateFile));
        string memory templateMappings =
            vm.readFile(string.concat(vm.projectRoot(), "/script/templates/booking-mappings.json"));

        vm.startBroadcast(deployerKey);
        deployed =
            new ProtectedBooking(IERC20(usdc), core, registry, courtId, MIN_JURORS, templateData, templateMappings);
        vm.stopBroadcast();

        console2.log("ProtectedBooking deployed at", address(deployed));
        console2.log("chainId", block.chainid);
        console2.log("usdc", usdc);
        console2.log("courtId", courtId);
        console2.log("templateId", deployed.templateId());
    }
}
