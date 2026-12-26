// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {IProtectedBooking} from "../src/interfaces/IProtectedBooking.sol";

contract SmokeProtectedBooking is Script {
    address private constant BOOKING = 0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e;
    address private constant USDC = 0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d;
    uint256 private constant AMOUNT = 100_000;

    function run() external {
        uint256 payerKey = vm.envUint("PAYER_KEY");
        uint256 sellerKey = vm.envUint("ARB_SELLER_KEY");
        address seller = vm.addr(sellerKey);

        bytes32 bookingId = keccak256("protected-booking-smoke-1");
        uint64 nowTs = uint64(block.timestamp);

        vm.startBroadcast(payerKey);
        IERC20(USDC).approve(BOOKING, AMOUNT);
        IProtectedBooking(BOOKING)
            .offer(bookingId, seller, AMOUNT, nowTs + 2 days, nowTs + 1 hours, 1 days, keccak256("smoke terms"));
        vm.stopBroadcast();

        vm.startBroadcast(sellerKey);
        IProtectedBooking(BOOKING).accept(bookingId);
        vm.stopBroadcast();

        vm.startBroadcast(payerKey);
        IProtectedBooking(BOOKING).release(bookingId);
        vm.stopBroadcast();

        (,,,,,,,,, uint8 status) = IProtectedBooking(BOOKING).bookings(bookingId);
        console2.log("bookingId");
        console2.logBytes32(bookingId);
        console2.log("status", status);
    }
}
