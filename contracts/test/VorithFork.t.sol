// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VorithReviewVault} from "../src/VorithReviewVault.sol";
import {VorithPolicyMath as M} from "../src/VorithPolicyMath.sol";

interface IVorithForkERC20 {
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
    function decimals() external view returns (uint8);
}

interface IVorithWeth {
    function deposit() external payable;
    function approve(address, uint256) external returns (bool);
}

interface IVorithRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata p) external payable returns (uint256);
}

/// @notice Runs against a fork of Robinhood Chain (chain 4663) with the real USDG:
/// forge test --match-contract Fork --fork-url <relay> --evm-version cancun
contract VorithForkTest is Test {
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address constant WETH = 0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73;
    address constant ROUTER = 0xCaf681a66D020601342297493863E78C959E5cb2;
    VorithReviewVault vault;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    function setUp() public {
        if (block.chainid != 4663) return;
        vault = new VorithReviewVault();
        vm.deal(alice, 2 ether);
        vm.startPrank(alice);
        IVorithWeth(WETH).deposit{value: 1 ether}();
        IVorithWeth(WETH).approve(ROUTER, 1 ether);
        uint24[3] memory fees = [uint24(100), 500, 3000];
        for (uint256 i = 0; i < 3; i++) {
            try IVorithRouter02(ROUTER).exactInputSingle(
                IVorithRouter02.ExactInputSingleParams(WETH, USDG, fees[i], alice, 0.2 ether, 1, 0)
            ) {
                break;
            } catch {}
        }
        IVorithForkERC20(USDG).approve(address(vault), type(uint256).max);
        vm.stopPrank();
    }

    function test_fork_usdg_six_decimals_and_funded() public view {
        if (block.chainid != 4663) return;
        assertEq(IVorithForkERC20(USDG).decimals(), 6);
        assertGt(IVorithForkERC20(USDG).balanceOf(alice), 1e6);
    }

    function test_fork_queue_wait_execute_real_usdg() public {
        if (block.chainid != 4663) return;
        uint256 before = IVorithForkERC20(USDG).balanceOf(alice);
        (uint256 bits, uint32 window) = vault.checkQueue(alice, USDG, bob, 1_000_000, keccak256("d"));
        assertEq(bits & M.Q_REFUSALS, 0);
        assertEq(window, M.DEFAULT_NEW_WINDOW);
        vm.prank(alice);
        uint256 id = vault.queue(USDG, bob, 1_000_000, keccak256("d"));
        assertEq(IVorithForkERC20(USDG).balanceOf(alice), before - 1_000_000);
        vm.warp(block.timestamp + window);
        vm.prank(alice);
        vault.execute(id);
        assertEq(IVorithForkERC20(USDG).balanceOf(bob), 1_000_000);
        assertEq(IVorithForkERC20(USDG).balanceOf(address(vault)), 0);
    }

    function test_fork_cancel_returns_real_usdg() public {
        if (block.chainid != 4663) return;
        uint256 before = IVorithForkERC20(USDG).balanceOf(alice);
        vm.prank(alice);
        uint256 id = vault.queue(USDG, bob, 2_000_000, keccak256("d"));
        vm.prank(alice);
        vault.cancel(id);
        assertEq(IVorithForkERC20(USDG).balanceOf(alice), before);
    }
}
