// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {VorithReviewVault} from "../src/VorithReviewVault.sol";

/// @notice Plain ERC-20 for tests (also deployed on anvil by the E2E as a stand-in token when needed).
contract VorithTestToken {
    string public name;
    string public symbol;
    uint8 public immutable decimals;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    constructor(string memory n, string memory s, uint8 d) {
        name = n;
        symbol = s;
        decimals = d;
    }

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
        totalSupply += v;
    }

    function approve(address s, uint256 v) public virtual returns (bool) {
        allowance[msg.sender][s] = v;
        return true;
    }

    function transfer(address to, uint256 v) public virtual returns (bool) {
        _move(msg.sender, to, v);
        return true;
    }

    function transferFrom(address f, address to, uint256 v) public virtual returns (bool) {
        uint256 a = allowance[f][msg.sender];
        require(a >= v, "allowance");
        if (a != type(uint256).max) allowance[f][msg.sender] = a - v;
        _move(f, to, v);
        return true;
    }

    function _move(address f, address to, uint256 v) internal virtual {
        require(balanceOf[f] >= v, "balance");
        balanceOf[f] -= v;
        balanceOf[to] += v;
    }
}

/// @notice USDT-style: no return values.
contract VorithNoReturnToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
    }

    function approve(address s, uint256 v) external {
        allowance[msg.sender][s] = v;
    }

    function transfer(address to, uint256 v) external {
        require(balanceOf[msg.sender] >= v, "balance");
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
    }

    function transferFrom(address f, address to, uint256 v) external {
        require(allowance[f][msg.sender] >= v && balanceOf[f] >= v, "nope");
        allowance[f][msg.sender] -= v;
        balanceOf[f] -= v;
        balanceOf[to] += v;
    }
}

/// @notice Returns false instead of reverting.
contract VorithFalseToken is VorithTestToken("False", "FALSE", 6) {
    function transferFrom(address, address, uint256) public pure override returns (bool) {
        return false;
    }

    function transfer(address, uint256) public pure override returns (bool) {
        return false;
    }
}

/// @notice Takes 1 % on every move.
contract VorithFeeToken is VorithTestToken("Fee", "FEE", 6) {
    function _move(address f, address to, uint256 v) internal override {
        require(balanceOf[f] >= v, "balance");
        uint256 fee = v / 100;
        balanceOf[f] -= v;
        balanceOf[to] += v - fee;
        balanceOf[address(0xdead)] += fee;
    }
}

/// @notice Blocks transfers to one address (USDC-style blocklist).
contract VorithBlockToken is VorithTestToken("Block", "BLK", 6) {
    mapping(address => bool) public blocked;

    function setBlocked(address a, bool b) external {
        blocked[a] = b;
    }

    function _move(address f, address to, uint256 v) internal override {
        require(!blocked[to] && !blocked[f], "blocked");
        super._move(f, to, v);
    }
}
/// @notice Calls back into the vault during transfer / transferFrom (queue again, execute or cancel again).
contract VorithReentrantToken is VorithTestToken("Re", "RE", 6) {
    VorithReviewVault public vault;
    uint256 public id;
    uint8 public mode; // 1 queue again, 2 cancel again, 3 execute again
    bool public attacked;
    bytes public lastError;

    function arm(VorithReviewVault v, uint256 i, uint8 m) external {
        vault = v;
        id = i;
        mode = m;
        attacked = false;
    }

    function _attack() internal {
        if (address(vault) == address(0) || attacked) return;
        attacked = true;
        if (mode == 1) {
            try vault.queue(address(this), address(0xBEEF), 1, keccak256("again")) {}
            catch (bytes memory e) {
                lastError = e;
            }
        } else if (mode == 2) {
            try vault.cancel(id) {}
            catch (bytes memory e) {
                lastError = e;
            }
        } else if (mode == 3) {
            try vault.execute(id) {}
            catch (bytes memory e) {
                lastError = e;
            }
        }
    }

    function transferFrom(address f, address t, uint256 v) public override returns (bool) {
        _attack();
        return super.transferFrom(f, t, v);
    }

    function transfer(address t, uint256 v) public override returns (bool) {
        _attack();
        return super.transfer(t, v);
    }
}
