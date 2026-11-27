// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VorithReviewVault} from "../src/VorithReviewVault.sol";
import {VorithPolicyMath as M} from "../src/VorithPolicyMath.sol";
import {
    VorithTestToken,
    VorithNoReturnToken,
    VorithFalseToken,
    VorithFeeToken,
    VorithBlockToken,
    VorithReentrantToken
} from "./VorithMocks.sol";

contract VorithReviewVaultTest is Test {
    VorithReviewVault v;
    VorithTestToken usd;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address carol = address(0xCA201);
    address mallory = address(0xBAD);
    bytes32 constant H = keccak256("draft");

    event DraftQueued(
        uint256 indexed id,
        address indexed sender,
        address indexed token,
        address to,
        uint256 amount,
        bytes32 draftHash,
        uint64 readyAt,
        uint64 expiresAt,
        bool firstTime
    );
    event DraftExecuted(uint256 indexed id, address indexed sender, address indexed to, address token, uint256 amount, bytes32 draftHash);
    event DraftCancelled(uint256 indexed id, address indexed sender, address indexed token, uint256 amount, bool expired);

    function setUp() public {
        vm.warp(1_800_000_000);
        v = new VorithReviewVault();
        usd = new VorithTestToken("Test Dollar", "TUSD", 6);
        usd.mint(alice, 1_000_000e6);
        vm.prank(alice);
        usd.approve(address(v), type(uint256).max);
    }

    function _queue(address token, address to, uint256 amount) internal returns (uint256 id) {
        vm.prank(alice);
        id = v.queue(token, to, amount, H);
    }

    // ------------------------------------------------------------------ happy paths

    function test_queueMovesFundsIntoVaultAndUsesLongWindowForNewRecipient() public {
        vm.expectEmit(true, true, true, true);
        uint64 ready = uint64(block.timestamp) + M.DEFAULT_NEW_WINDOW;
        emit DraftQueued(1, alice, address(usd), bob, 25e6, H, ready, ready + M.EXECUTE_GRACE, true);
        uint256 id = _queue(address(usd), bob, 25e6);
        assertEq(id, 1);
        assertEq(usd.balanceOf(address(v)), 25e6);
        assertEq(v.held(address(usd)), 25e6);
        assertEq(v.openCount(alice), 1);
        VorithReviewVault.Draft memory d = v.getDraft(id);
        assertEq(d.to, bob);
        assertEq(d.window, M.DEFAULT_NEW_WINDOW);
        assertTrue(d.firstTime);
        assertEq(uint8(v.stateOf(id)), uint8(VorithReviewVault.View.InReview));
    }

    function test_executeAfterWindowPaysRecipientAndMarksKnown() public {
        uint256 id = _queue(address(usd), bob, 25e6);
        vm.warp(block.timestamp + M.DEFAULT_NEW_WINDOW);
        assertEq(uint8(v.stateOf(id)), uint8(VorithReviewVault.View.Ready));
        vm.expectEmit(true, true, true, true);
        emit DraftExecuted(id, alice, bob, address(usd), 25e6, H);
        vm.prank(alice);
        v.execute(id);
        assertEq(usd.balanceOf(bob), 25e6);
        assertEq(v.held(address(usd)), 0);
        assertTrue(v.knownRecipient(alice, bob));
        // second draft to bob uses the short window
        uint256 id2 = _queue(address(usd), bob, 1e6);
        assertEq(v.getDraft(id2).window, M.DEFAULT_KNOWN_WINDOW);
        assertFalse(v.getDraft(id2).firstTime);
    }

    function test_cancelDuringWindowReturnsFunds() public {
        uint256 id = _queue(address(usd), bob, 25e6);
        uint256 before = usd.balanceOf(alice);
        vm.expectEmit(true, true, true, true);
        emit DraftCancelled(id, alice, address(usd), 25e6, false);
        vm.prank(alice);
        v.cancel(id);
        assertEq(usd.balanceOf(alice), before + 25e6);
        assertEq(uint8(v.stateOf(id)), uint8(VorithReviewVault.View.Cancelled));
        assertFalse(v.knownRecipient(alice, bob));
    }

    function test_expiredDraftCanOnlyBeCancelled() public {
        uint256 id = _queue(address(usd), bob, 25e6);
        vm.warp(block.timestamp + M.DEFAULT_NEW_WINDOW + M.EXECUTE_GRACE);
        assertEq(uint8(v.stateOf(id)), uint8(VorithReviewVault.View.Expired));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.ActionRefused.selector, M.A_EXPIRED));
        v.execute(id);
        vm.expectEmit(true, true, true, true);
        emit DraftCancelled(id, alice, address(usd), 25e6, true);
        vm.prank(alice);
        v.cancel(id);
        assertEq(usd.balanceOf(address(v)), 0);
    }

    function test_noReturnTokenWorks() public {
        VorithNoReturnToken t = new VorithNoReturnToken();
        t.mint(alice, 10e6);
        vm.prank(alice);
        t.approve(address(v), 10e6);
        uint256 id = _queue(address(t), bob, 10e6);
        vm.warp(block.timestamp + M.DEFAULT_NEW_WINDOW);
        vm.prank(alice);
        v.execute(id);
        assertEq(t.balanceOf(bob), 10e6);
    }

    // ------------------------------------------------------------------ hostile callers

    function test_onlySenderCanExecuteOrCancel() public {
        uint256 id = _queue(address(usd), bob, 25e6);
        vm.warp(block.timestamp + M.DEFAULT_NEW_WINDOW);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.ActionRefused.selector, M.A_NOT_SENDER));
        v.execute(id);
        vm.prank(mallory);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.ActionRefused.selector, M.A_NOT_SENDER));
        v.cancel(id);
    }

    function test_executeTooEarlyRefused() public {
        uint256 id = _queue(address(usd), bob, 25e6);
        vm.warp(block.timestamp + M.DEFAULT_NEW_WINDOW - 1);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.ActionRefused.selector, M.A_TOO_EARLY));
        v.execute(id);
    }

    function test_noDoubleExecuteOrCancel() public {
        uint256 id = _queue(address(usd), bob, 25e6);
        vm.warp(block.timestamp + M.DEFAULT_NEW_WINDOW);
        vm.startPrank(alice);
        v.execute(id);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.ActionRefused.selector, M.A_NOT_QUEUED));
        v.execute(id);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.ActionRefused.selector, M.A_NOT_QUEUED));
        v.cancel(id);
        vm.stopPrank();
    }

    function test_unknownDraft() public {
        assertEq(v.checkExecute(99, alice), M.A_UNKNOWN);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.ActionRefused.selector, M.A_UNKNOWN));
        v.cancel(99);
    }

    function test_queueShapeRefusals() public {
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_ZERO_AMOUNT));
        v.queue(address(usd), bob, 0, H);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_ZERO_RECIPIENT));
        v.queue(address(usd), address(0), 1, H);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_BAD_RECIPIENT));
        v.queue(address(usd), alice, 1, H);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_BAD_RECIPIENT));
        v.queue(address(usd), address(v), 1, H);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_BAD_RECIPIENT));
        v.queue(address(usd), address(usd), 1, H);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_ZERO_DRAFT_HASH));
        v.queue(address(usd), bob, 1, bytes32(0));
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_TOKEN_NOT_CONTRACT));
        v.queue(address(0x1234), bob, 1, H);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_AMOUNT_TOO_LARGE | M.Q_LOW_BALANCE));
        v.queue(address(usd), bob, uint256(type(uint128).max) + 1, H);
        vm.stopPrank();
    }

    function test_allowanceAndBalanceShownBeforeSigning() public {
        (uint256 bits,) = v.checkQueue(carol, address(usd), bob, 5e6, H);
        assertEq(bits & M.Q_REFUSALS, M.Q_LOW_ALLOWANCE | M.Q_LOW_BALANCE);
        assertTrue(bits & M.N_FIRST_TIME != 0);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_LOW_ALLOWANCE | M.Q_LOW_BALANCE));
        v.queue(address(usd), bob, 5e6, H);
    }

    function test_feeOnTransferRefused() public {
        VorithFeeToken t = new VorithFeeToken();
        t.mint(alice, 100e6);
        vm.prank(alice);
        t.approve(address(v), type(uint256).max);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.FeeOnTransfer.selector, 100e6, 99e6));
        v.queue(address(t), bob, 100e6, H);
    }

    function test_falseReturningTokenRefused() public {
        VorithFalseToken t = new VorithFalseToken();
        t.mint(alice, 100e6);
        vm.prank(alice);
        t.approve(address(v), type(uint256).max);
        vm.prank(alice);
        vm.expectRevert(VorithReviewVault.TransferFailed.selector);
        v.queue(address(t), bob, 100e6, H);
    }

    function test_blockedRecipientCannotFreezeFunds() public {
        VorithBlockToken t = new VorithBlockToken();
        t.mint(alice, 100e6);
        vm.prank(alice);
        t.approve(address(v), type(uint256).max);
        uint256 id = _queue(address(t), bob, 100e6);
        t.setBlocked(bob, true);
        vm.warp(block.timestamp + M.DEFAULT_NEW_WINDOW);
        vm.prank(alice);
        vm.expectRevert(VorithReviewVault.TransferFailed.selector);
        v.execute(id);
        vm.prank(alice);
        v.cancel(id);
        assertEq(t.balanceOf(alice), 100e6);
    }

    function test_reentrancyBlockedOnQueueCancelExecute() public {
        VorithReentrantToken t = new VorithReentrantToken();
        t.mint(alice, 100e6);
        vm.prank(alice);
        t.approve(address(v), type(uint256).max);
        // queue -> transferFrom tries to queue again
        t.arm(v, 0, 1);
        _queue(address(t), bob, 10e6);
        assertEq(bytes4(t.lastError()), VorithReviewVault.Reentrancy.selector);
        // cancel -> transfer tries to cancel again
        uint256 id2 = _queue(address(t), bob, 10e6);
        t.arm(v, id2, 2);
        vm.prank(alice);
        v.cancel(id2);
        assertEq(bytes4(t.lastError()), VorithReviewVault.Reentrancy.selector);
        assertEq(t.balanceOf(address(v)), 10e6);
    }

    // ------------------------------------------------------------------ policy

    function test_maxPerDraftAndCooldown() public {
        vm.prank(alice);
        v.setTokenRule(address(usd), 100e6, 1 hours);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_OVER_MAX));
        v.queue(address(usd), bob, 100e6 + 1, H);
        _queue(address(usd), bob, 100e6);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_COOLDOWN));
        v.queue(address(usd), bob, 1e6, H);
        vm.warp(block.timestamp + 1 hours);
        _queue(address(usd), bob, 1e6);
    }

    function test_tighteningIsImmediateLooseningWaits() public {
        vm.startPrank(alice);
        v.setTokenRule(address(usd), 50e6, 0); // from no cap to 50: tighter, immediate
        (uint128 maxNow,,,,) = v.tokenRuleOf(alice, address(usd));
        assertEq(maxNow, 50e6);
        v.setTokenRule(address(usd), 500e6, 0); // looser: waits out the first-time window
        (uint128 m2,, uint128 pm,, uint64 at) = v.tokenRuleOf(alice, address(usd));
        assertEq(m2, 50e6);
        assertEq(pm, 500e6);
        assertEq(at, block.timestamp + M.DEFAULT_NEW_WINDOW);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_OVER_MAX));
        v.queue(address(usd), bob, 60e6, H);
        vm.stopPrank();
        vm.warp(at);
        _queue(address(usd), bob, 60e6);
        (uint128 m3,,,,) = v.tokenRuleOf(alice, address(usd));
        assertEq(m3, 500e6);
    }

    function test_removingCapCountsAsLoosening() public {
        vm.startPrank(alice);
        v.setTokenRule(address(usd), 50e6, 0);
        v.setTokenRule(address(usd), 0, 0);
        (uint128 m,,,, uint64 at) = v.tokenRuleOf(alice, address(usd));
        assertEq(m, 50e6);
        assertGt(at, block.timestamp);
        v.dropPending(address(usd));
        (,,,, uint64 at2) = v.tokenRuleOf(alice, address(usd));
        assertEq(at2, 0);
        vm.stopPrank();
    }

    function test_windows() public {
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.PolicyRefused.selector, M.P_KNOWN_RANGE));
        v.setWindows(1 minutes, 2 hours);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.PolicyRefused.selector, M.P_NEW_RANGE | M.P_NEW_SHORTER));
        v.setWindows(30 minutes, 10 minutes);
        // longer windows: immediate
        v.setWindows(1 hours, 3 days);
        (uint32 k, uint32 n,,,) = v.windowsOf(alice);
        assertEq(k, 1 hours);
        assertEq(n, 3 days);
        // shorter: waits 3 days (the current first-time window)
        v.setWindows(5 minutes, 1 hours);
        (k, n,,, ) = v.windowsOf(alice);
        assertEq(n, 3 days);
        vm.stopPrank();
        uint256 id = _queue(address(usd), bob, 1e6);
        assertEq(v.getDraft(id).window, 3 days);
        vm.warp(block.timestamp + 3 days);
        (k, n,,,) = v.windowsOf(alice);
        assertEq(k, 5 minutes);
        assertEq(n, 1 hours);
    }

    function test_policyIsPerWallet() public {
        vm.prank(mallory);
        v.setTokenRule(address(usd), 1, 7 days);
        (uint128 m,,,,) = v.tokenRuleOf(alice, address(usd));
        assertEq(m, 0);
        _queue(address(usd), bob, 500e6);
    }

    function test_forgetRecipientRestoresLongWindow() public {
        uint256 id = _queue(address(usd), bob, 1e6);
        vm.warp(block.timestamp + M.DEFAULT_NEW_WINDOW);
        vm.prank(alice);
        v.execute(id);
        vm.prank(alice);
        v.forgetRecipient(bob);
        uint256 id2 = _queue(address(usd), bob, 1e6);
        assertEq(v.getDraft(id2).window, M.DEFAULT_NEW_WINDOW);
    }

    function test_openCap() public {
        for (uint256 i = 0; i < M.MAX_OPEN; i++) {
            _queue(address(usd), bob, 1);
        }
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.Refused.selector, M.Q_TOO_MANY_OPEN));
        v.queue(address(usd), bob, 1, H);
        assertEq(v.draftsOf(alice, 45, 100).length, 5);
        assertEq(v.draftsOf(alice, 60, 10).length, 0);
    }

    function test_cooldownTooLongRefused() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(VorithReviewVault.PolicyRefused.selector, M.P_COOLDOWN_RANGE));
        v.setTokenRule(address(usd), 0, 8 days);
    }

    // ------------------------------------------------------------------ fuzz

    function testFuzz_queueThenCancelIsNeutral(uint128 amount, address to) public {
        vm.assume(to != address(0) && to != alice && to != address(v) && to != address(usd));
        amount = uint128(bound(amount, 1, 1_000_000e6));
        uint256 before = usd.balanceOf(alice);
        uint256 id = _queue(address(usd), to, amount);
        vm.prank(alice);
        v.cancel(id);
        assertEq(usd.balanceOf(alice), before);
        assertEq(v.held(address(usd)), 0);
        assertEq(v.openCount(alice), 0);
    }

    function testFuzz_executeOnlyInsideItsWindow(uint32 wait) public {
        uint256 id = _queue(address(usd), bob, 1e6);
        VorithReviewVault.Draft memory d = v.getDraft(id);
        vm.warp(block.timestamp + bound(wait, 0, 30 days));
        uint256 bits = v.checkExecute(id, alice);
        bool inside = block.timestamp >= d.readyAt && block.timestamp < d.expiresAt;
        assertEq(bits == 0, inside);
        vm.prank(alice);
        if (inside) {
            v.execute(id);
            assertEq(usd.balanceOf(bob), 1e6);
        } else {
            vm.expectRevert();
            v.execute(id);
        }
    }

    function testFuzz_policyMathLoosen(uint128 a, uint32 ca, uint128 b, uint32 cb) public pure {
        bool l = M.ruleLoosens(a, ca, b, cb);
        bool expected = (a != 0 && (b == 0 || b > a)) || cb < ca;
        assertEq(l, expected);
    }

    function testFuzz_windowsValid(uint32 k, uint32 n) public pure {
        uint256 bits = M.windowBits(k, n);
        bool valid = k >= M.MIN_KNOWN_WINDOW && k <= M.MAX_WINDOW && n >= M.MIN_NEW_WINDOW && n <= M.MAX_WINDOW && n >= k;
        assertEq(bits == 0, valid);
    }
}
