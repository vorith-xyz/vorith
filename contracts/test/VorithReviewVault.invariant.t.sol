// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VorithReviewVault} from "../src/VorithReviewVault.sol";
import {VorithTestToken} from "./VorithMocks.sol";

/// @notice Random senders queue, execute, cancel, change policy and move the clock.
contract VorithVaultHandler is Test {
    VorithReviewVault public v;
    VorithTestToken public t;
    address[4] public actors = [address(0x1001), address(0x1002), address(0x1003), address(0x1004)];
    address[3] public recipients = [address(0x2001), address(0x2002), address(0x2003)];
    uint256[] public ids;
    uint256 public paidOut;
    uint256 public returned;
    uint256 public pulledIn;
    mapping(uint256 => bool) public closed;

    constructor(VorithReviewVault v_, VorithTestToken t_) {
        v = v_;
        t = t_;
        for (uint256 i = 0; i < 4; i++) {
            t.mint(actors[i], 1e30);
            vm.prank(actors[i]);
            t.approve(address(v), type(uint256).max);
        }
    }

    function queue(uint256 a, uint256 r, uint256 amount) external {
        address s = actors[a % 4];
        amount = bound(amount, 1, 1e24);
        (uint256 bits,) = v.checkQueue(s, address(t), recipients[r % 3], amount, keccak256("h"));
        vm.prank(s);
        if (bits & ((1 << 11) - 1) != 0) {
            vm.expectRevert();
            v.queue(address(t), recipients[r % 3], amount, keccak256("h"));
            return;
        }
        uint256 id = v.queue(address(t), recipients[r % 3], amount, keccak256("h"));
        ids.push(id);
        pulledIn += amount;
    }

    function execute(uint256 i) external {
        if (ids.length == 0) return;
        uint256 id = ids[i % ids.length];
        VorithReviewVault.Draft memory d = v.getDraft(id);
        bool ok = v.checkExecute(id, d.sender) == 0;
        vm.prank(d.sender);
        if (!ok) {
            vm.expectRevert();
            v.execute(id);
            return;
        }
        v.execute(id);
        paidOut += d.amount;
        closed[id] = true;
    }

    function cancel(uint256 i, uint256 who) external {
        if (ids.length == 0) return;
        uint256 id = ids[i % ids.length];
        VorithReviewVault.Draft memory d = v.getDraft(id);
        address caller = who % 5 == 0 ? address(0xBAD) : d.sender;
        bool ok = v.checkCancel(id, caller) == 0;
        vm.prank(caller);
        if (!ok) {
            vm.expectRevert();
            v.cancel(id);
            return;
        }
        v.cancel(id);
        returned += d.amount;
        closed[id] = true;
    }

    function rule(uint256 a, uint128 max, uint32 cooldown) external {
        vm.prank(actors[a % 4]);
        try v.setTokenRule(address(t), uint128(bound(max, 0, 1e24)), uint32(bound(cooldown, 0, 2 days))) {} catch {}
    }

    function windows(uint256 a, uint32 k, uint32 n) external {
        vm.prank(actors[a % 4]);
        try v.setWindows(uint32(bound(k, 5 minutes, 2 days)), uint32(bound(n, 1 hours, 3 days))) {} catch {}
    }

    function warp(uint256 s) external {
        vm.warp(block.timestamp + bound(s, 1, 3 days));
    }

    function count() external view returns (uint256) {
        return ids.length;
    }

    function openSum() external view returns (uint256 n, uint256 amount) {
        for (uint256 i = 0; i < ids.length; i++) {
            VorithReviewVault.Draft memory d = v.getDraft(ids[i]);
            if (d.status == VorithReviewVault.Status.Queued) {
                n++;
                amount += d.amount;
            }
        }
    }
}

contract VorithReviewVaultInvariantTest is Test {
    VorithReviewVault v;
    VorithTestToken t;
    VorithVaultHandler h;

    function setUp() public {
        vm.warp(1_800_000_000);
        v = new VorithReviewVault();
        t = new VorithTestToken("T", "T", 18);
        h = new VorithVaultHandler(v, t);
        targetContract(address(h));
    }

    /// The vault holds exactly the queued amounts: no more (nothing stranded), no less (every queued draft is backed).
    function invariant_balanceEqualsHeldEqualsQueued() public view {
        (, uint256 amount) = h.openSum();
        assertEq(t.balanceOf(address(v)), v.held(address(t)));
        assertEq(v.held(address(t)), amount);
    }

    /// Money in = money out + money still held.
    function invariant_conservation() public view {
        assertEq(h.pulledIn(), h.paidOut() + h.returned() + v.held(address(t)));
    }

    /// Open counters match the queued drafts.
    function invariant_openCounts() public view {
        (uint256 n,) = h.openSum();
        uint256 sum;
        for (uint256 i = 0; i < 4; i++) {
            sum += v.openCount(h.actors(i));
        }
        assertEq(sum, n);
    }

    /// Nobody but the actors ever received tokens except the three fixed recipients.
    function invariant_onlyNamedRecipientsPaid() public view {
        uint256 got;
        for (uint256 i = 0; i < 3; i++) {
            got += t.balanceOf(h.recipients(i));
        }
        assertEq(got, h.paidOut());
        assertEq(t.balanceOf(address(0xBAD)), 0);
    }
}
