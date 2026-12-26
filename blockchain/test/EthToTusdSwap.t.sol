// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {EthToTusdSwap} from "../src/EthToTusdSwap.sol";
import {TestUSD} from "../src/TestUSD.sol";

contract EthToTusdSwapTest is Test {
    uint256 private constant RATE = 1_577_000_000; // $1,577 per ETH in 6-decimal tUSD

    TestUSD private tusd;
    EthToTusdSwap private swap;
    address private payer;
    address private stranger;

    receive() external payable {}

    function setUp() public {
        payer = makeAddr("payer");
        stranger = makeAddr("stranger");
        tusd = new TestUSD();
        swap = new EthToTusdSwap(address(tusd), RATE);
        tusd.setMinter(address(swap), true);
        vm.deal(payer, 10 ether);
    }

    function testTokenMetadata() public view {
        assertEq(tusd.name(), "Test USD");
        assertEq(tusd.symbol(), "tUSD");
        assertEq(tusd.decimals(), 6);
        assertTrue(tusd.minters(address(this)));
        assertTrue(tusd.minters(address(swap)));
    }

    function testSwapMintsAtConfiguredRate() public {
        vm.prank(payer);
        uint256 out = swap.swap{value: 1 ether}();
        assertEq(out, RATE);
        assertEq(tusd.balanceOf(payer), RATE);
        assertEq(address(swap).balance, 1 ether);
        assertEq(tusd.totalSupply(), RATE);
    }

    function testSmallSwapRoundsDown() public {
        vm.prank(payer);
        uint256 out = swap.swap{value: 0.0002 ether}();
        assertEq(out, 315_400); // 0.0002 * 1577 = 0.3154 tUSD
        assertEq(tusd.balanceOf(payer), 315_400);
    }

    function testZeroValueReverts() public {
        vm.prank(payer);
        vm.expectRevert(EthToTusdSwap.ZeroAmount.selector);
        swap.swap{value: 0}();
    }

    function testOnlyMinterCanMint() public {
        vm.prank(stranger);
        vm.expectRevert(TestUSD.NotMinter.selector);
        tusd.mint(stranger, 1);
    }

    function testOnlyOwnerCanSetRate() public {
        vm.prank(stranger);
        vm.expectRevert();
        swap.setRate(1);
    }

    function testOwnerUpdatesRate() public {
        swap.setRate(2_000_000_000);
        vm.prank(payer);
        uint256 out = swap.swap{value: 0.001 ether}();
        assertEq(out, 2_000_000);
    }

    function testOwnerWithdrawsCollectedEth() public {
        vm.prank(payer);
        swap.swap{value: 0.002 ether}();
        uint256 before = address(this).balance;
        swap.withdrawEth();
        assertEq(address(this).balance - before, 0.002 ether);
        assertEq(address(swap).balance, 0);
    }

    function testStrangerCannotWithdraw() public {
        vm.prank(payer);
        swap.swap{value: 0.002 ether}();
        vm.prank(stranger);
        vm.expectRevert();
        swap.withdrawEth();
    }
}
