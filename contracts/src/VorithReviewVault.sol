// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {VorithPolicyMath as M} from "./VorithPolicyMath.sol";

interface IVorithERC20 {
    function balanceOf(address) external view returns (uint256);
    function allowance(address, address) external view returns (uint256);
}

/// @title VorithReviewVault
/// @notice A two-step send with a review window. A wallet queues an ERC-20 transfer that matches a reviewed draft (the
/// draft's hash is stored with it); the tokens move from the wallet into this vault for that one draft. During the review
/// window the sender can cancel and get the tokens back. After the window the sender executes and the tokens go to the
/// recipient named at queue time, nowhere else. The window is longer for a recipient the wallet has never paid through
/// the vault.
///
/// Money rules:
/// - Each draft holds exactly its amount (measured on the way in; fee-on-transfer tokens are refused). Held per draft,
///   counted per token in `held`, and leaves only by execute (to the fixed recipient) or cancel (back to the sender).
/// - Only the sender can execute or cancel its own drafts. Cancel works at any time while the draft is queued, also after
///   it expired; execute works from readyAt until expiresAt.
/// - Per-wallet policy: review windows (known / first-time recipient) and per-token rules (max per draft, cooldown).
///   Tightening applies at once; loosening waits out the wallet's current first-time window, so a rushed change cannot
///   skip review.
/// - No admin, no owner, no pause over other people's drafts, no fee, no upgrade, not payable. Native ETH is not supported.
/// - Every refusal has a view (checkQueue / checkExecute / checkCancel) that returns reason bits before anyone signs.
contract VorithReviewVault {
    enum Status {
        None,
        Queued,
        Executed,
        Cancelled
    }

    /// @notice Derived state for readers (Expired = queued but past expiresAt; only cancel is left).
    enum View {
        None,
        InReview,
        Ready,
        Expired,
        Executed,
        Cancelled
    }

    struct Draft {
        address sender;
        uint64 queuedAt;
        uint32 window;
        address token;
        uint64 readyAt;
        bool firstTime;
        Status status;
        address to;
        uint64 expiresAt;
        uint64 closedAt;
        uint128 amount;
        bytes32 draftHash;
    }

    struct Windows {
        uint32 known;
        uint32 fresh;
        bool set;
    }

    struct PendingWindows {
        uint32 known;
        uint32 fresh;
        uint64 effectiveAt;
    }

    struct Rule {
        uint128 maxPerDraft;
        uint32 cooldown;
    }

    struct PendingRule {
        uint128 maxPerDraft;
        uint32 cooldown;
        uint64 effectiveAt;
    }

    uint256 public draftCount;
    mapping(uint256 => Draft) internal _drafts;
    mapping(address => uint256[]) internal _draftsOf;
    mapping(address => uint16) public openCount;
    /// @notice Tokens held for queued drafts, per token.
    mapping(address => uint256) public held;
    /// @notice True once `sender` has executed a draft to `to` through the vault.
    mapping(address => mapping(address => bool)) public knownRecipient;
    mapping(address => mapping(address => uint64)) public lastQueuedAt;

    mapping(address => Windows) internal _windows;
    mapping(address => PendingWindows) internal _pendingWindows;
    mapping(address => mapping(address => Rule)) internal _rules;
    mapping(address => mapping(address => PendingRule)) internal _pendingRules;

    uint256 private _lock = 1;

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
    event WindowsChanged(address indexed wallet, uint32 knownWindow, uint32 newWindow, uint64 effectiveAt);
    event TokenRuleChanged(address indexed wallet, address indexed token, uint128 maxPerDraft, uint32 cooldown, uint64 effectiveAt);
    event PendingDropped(address indexed wallet, address indexed token);
    event RecipientForgotten(address indexed wallet, address indexed to);

    error Refused(uint256 bits);
    error ActionRefused(uint256 bits);
    error PolicyRefused(uint256 bits);
    error FeeOnTransfer(uint256 expected, uint256 received);
    error TransferFailed();
    error Reentrancy();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    // =========================================================================================================
    // Drafts
    // =========================================================================================================

    /// @notice Queue a reviewed transfer. Pulls `amount` of `token` from the caller into the vault for this draft only.
    /// @param draftHash keccak256 of the reviewed draft (ask + decoded transaction), kept off chain
    function queue(address token, address to, uint256 amount, bytes32 draftHash) external nonReentrant returns (uint256 id) {
        (uint256 bits, uint32 window) = checkQueue(msg.sender, token, to, amount, draftHash);
        if (bits & M.Q_REFUSALS != 0) revert Refused(bits & M.Q_REFUSALS);
        bool firstTime = bits & M.N_FIRST_TIME != 0;
        _settlePolicy(msg.sender, token);

        id = ++draftCount;
        Draft storage d = _drafts[id];
        d.sender = msg.sender;
        d.token = token;
        d.to = to;
        d.amount = uint128(amount);
        d.draftHash = draftHash;
        d.queuedAt = uint64(block.timestamp);
        d.window = window;
        d.readyAt = uint64(block.timestamp) + window;
        d.expiresAt = d.readyAt + M.EXECUTE_GRACE;
        d.firstTime = firstTime;
        d.status = Status.Queued;
        _draftsOf[msg.sender].push(id);
        openCount[msg.sender] += 1;
        lastQueuedAt[msg.sender][token] = uint64(block.timestamp);
        held[token] += amount;

        // The pull is the only external call, and it is measured.
        uint256 before = IVorithERC20(token).balanceOf(address(this));
        _safeTransferFrom(token, msg.sender, address(this), amount);
        uint256 received = IVorithERC20(token).balanceOf(address(this)) - before;
        if (received != amount) revert FeeOnTransfer(amount, received);

        emit DraftQueued(id, msg.sender, token, to, amount, draftHash, d.readyAt, d.expiresAt, firstTime);
    }

    /// @notice Send a queued draft to its recipient once its review window is over.
    function execute(uint256 id) external nonReentrant {
        uint256 bits = checkExecute(id, msg.sender);
        if (bits != 0) revert ActionRefused(bits);
        Draft storage d = _drafts[id];
        d.status = Status.Executed;
        d.closedAt = uint64(block.timestamp);
        openCount[d.sender] -= 1;
        held[d.token] -= d.amount;
        knownRecipient[d.sender][d.to] = true;
        _safeTransfer(d.token, d.to, d.amount);
        emit DraftExecuted(id, d.sender, d.to, d.token, d.amount, d.draftHash);
    }

    /// @notice Return a queued draft's tokens to its sender (during the window, when ready, or after it expired).
    function cancel(uint256 id) external nonReentrant {
        uint256 bits = checkCancel(id, msg.sender);
        if (bits != 0) revert ActionRefused(bits);
        Draft storage d = _drafts[id];
        bool expired = block.timestamp >= d.expiresAt;
        d.status = Status.Cancelled;
        d.closedAt = uint64(block.timestamp);
        openCount[d.sender] -= 1;
        held[d.token] -= d.amount;
        _safeTransfer(d.token, d.sender, d.amount);
        emit DraftCancelled(id, d.sender, d.token, d.amount, expired);
    }

    // =========================================================================================================
    // Policy (each wallet sets its own; nobody else can)
    // =========================================================================================================

    /// @notice Set the review windows. Longer windows apply now; any shorter window waits out the current first-time window.
    function setWindows(uint32 knownWindow, uint32 newWindow) external {
        uint256 bits = M.windowBits(knownWindow, newWindow);
        if (bits != 0) revert PolicyRefused(bits);
        _settlePolicy(msg.sender, address(0));
        (uint32 k, uint32 n) = _effectiveWindows(msg.sender);
        if (M.windowsLoosen(k, n, knownWindow, newWindow)) {
            uint64 at = uint64(block.timestamp) + n;
            _pendingWindows[msg.sender] = PendingWindows(knownWindow, newWindow, at);
            emit WindowsChanged(msg.sender, knownWindow, newWindow, at);
        } else {
            _windows[msg.sender] = Windows(knownWindow, newWindow, true);
            delete _pendingWindows[msg.sender];
            emit WindowsChanged(msg.sender, knownWindow, newWindow, uint64(block.timestamp));
        }
    }

    /// @notice Set the rule for one token: max per draft (0 = no cap) and cooldown between queued drafts.
    function setTokenRule(address token, uint128 maxPerDraft, uint32 cooldown) external {
        uint256 bits;
        if (token == address(0)) bits |= M.P_TOKEN_ZERO;
        if (cooldown > M.MAX_COOLDOWN) bits |= M.P_COOLDOWN_RANGE;
        if (bits != 0) revert PolicyRefused(bits);
        _settlePolicy(msg.sender, token);
        Rule memory cur = _rules[msg.sender][token];
        if (M.ruleLoosens(cur.maxPerDraft, cur.cooldown, maxPerDraft, cooldown)) {
            (, uint32 n) = _effectiveWindows(msg.sender);
            uint64 at = uint64(block.timestamp) + n;
            _pendingRules[msg.sender][token] = PendingRule(maxPerDraft, cooldown, at);
            emit TokenRuleChanged(msg.sender, token, maxPerDraft, cooldown, at);
        } else {
            _rules[msg.sender][token] = Rule(maxPerDraft, cooldown);
            delete _pendingRules[msg.sender][token];
            emit TokenRuleChanged(msg.sender, token, maxPerDraft, cooldown, uint64(block.timestamp));
        }
    }

    /// @notice Drop a scheduled (not yet effective) loosening. token = address(0) drops the windows change.
    function dropPending(address token) external {
        if (token == address(0)) delete _pendingWindows[msg.sender];
        else delete _pendingRules[msg.sender][token];
        emit PendingDropped(msg.sender, token);
    }

    /// @notice Treat a recipient as first-time again (the long window applies to it next time). Tightening: immediate.
    function forgetRecipient(address to) external {
        knownRecipient[msg.sender][to] = false;
        emit RecipientForgotten(msg.sender, to);
    }

    // =========================================================================================================
    // Views
    // =========================================================================================================

    /// @notice Reason bits for queueing (refusals in the low bits, N_FIRST_TIME as a note) and the window that would apply.
    function checkQueue(address sender, address token, address to, uint256 amount, bytes32 draftHash)
        public
        view
        returns (uint256 bits, uint32 window)
    {
        bits = M.shapeBits(sender, address(this), token, to, amount, draftHash, token.code.length > 0);
        (uint128 maxPer, uint32 cooldown) = _effectiveRule(sender, token);
        if (M.overMax(amount, maxPer)) bits |= M.Q_OVER_MAX;
        if (M.inCooldown(lastQueuedAt[sender][token], cooldown, block.timestamp)) bits |= M.Q_COOLDOWN;
        if (openCount[sender] >= M.MAX_OPEN) bits |= M.Q_TOO_MANY_OPEN;
        if (bits & M.Q_TOKEN_NOT_CONTRACT == 0) {
            (bool okA, uint256 allowance_) = _readUint(token, abi.encodeWithSelector(0xdd62ed3e, sender, address(this)));
            if (!okA || allowance_ < amount) bits |= M.Q_LOW_ALLOWANCE;
            (bool okB, uint256 balance_) = _readUint(token, abi.encodeWithSelector(0x70a08231, sender));
            if (!okB || balance_ < amount) bits |= M.Q_LOW_BALANCE;
        }
        bool firstTime = !knownRecipient[sender][to];
        if (firstTime) bits |= M.N_FIRST_TIME;
        (uint32 k, uint32 n) = _effectiveWindows(sender);
        window = M.windowFor(firstTime, k, n);
    }

    function checkExecute(uint256 id, address caller) public view returns (uint256) {
        Draft storage d = _drafts[id];
        return M.actionBits(
            d.status != Status.None, d.sender == caller, d.status == Status.Queued, true, d.readyAt, d.expiresAt, block.timestamp
        );
    }

    function checkCancel(uint256 id, address caller) public view returns (uint256) {
        Draft storage d = _drafts[id];
        return M.actionBits(d.status != Status.None, d.sender == caller, d.status == Status.Queued, false, 0, 0, block.timestamp);
    }

    function getDraft(uint256 id) external view returns (Draft memory) {
        return _drafts[id];
    }

    function stateOf(uint256 id) external view returns (View) {
        Draft storage d = _drafts[id];
        if (d.status == Status.None) return View.None;
        if (d.status == Status.Executed) return View.Executed;
        if (d.status == Status.Cancelled) return View.Cancelled;
        if (block.timestamp >= d.expiresAt) return View.Expired;
        if (block.timestamp >= d.readyAt) return View.Ready;
        return View.InReview;
    }

    function draftCountOf(address sender) external view returns (uint256) {
        return _draftsOf[sender].length;
    }

    /// @notice Draft ids of a sender, newest last, paged.
    function draftsOf(address sender, uint256 offset, uint256 limit) external view returns (uint256[] memory out) {
        uint256[] storage a = _draftsOf[sender];
        uint256 n = a.length;
        if (offset >= n) return new uint256[](0);
        uint256 end = offset + limit;
        if (end > n || end < offset) end = n;
        out = new uint256[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            out[i - offset] = a[i];
        }
    }

    /// @notice Effective windows now, plus any scheduled change.
    function windowsOf(address wallet)
        external
        view
        returns (uint32 knownWindow, uint32 newWindow, uint32 pendingKnown, uint32 pendingNew, uint64 pendingAt)
    {
        (knownWindow, newWindow) = _effectiveWindows(wallet);
        PendingWindows memory p = _pendingWindows[wallet];
        if (p.effectiveAt > block.timestamp) (pendingKnown, pendingNew, pendingAt) = (p.known, p.fresh, p.effectiveAt);
    }

    /// @notice Effective token rule now, plus any scheduled change.
    function tokenRuleOf(address wallet, address token)
        external
        view
        returns (uint128 maxPerDraft, uint32 cooldown, uint128 pendingMax, uint32 pendingCooldown, uint64 pendingAt)
    {
        (maxPerDraft, cooldown) = _effectiveRule(wallet, token);
        PendingRule memory p = _pendingRules[wallet][token];
        if (p.effectiveAt > block.timestamp) (pendingMax, pendingCooldown, pendingAt) = (p.maxPerDraft, p.cooldown, p.effectiveAt);
    }

    // =========================================================================================================
    // Internals
    // =========================================================================================================

    function _effectiveWindows(address w) internal view returns (uint32 k, uint32 n) {
        PendingWindows memory p = _pendingWindows[w];
        if (p.effectiveAt != 0 && p.effectiveAt <= block.timestamp) return (p.known, p.fresh);
        Windows memory s = _windows[w];
        if (!s.set) return (M.DEFAULT_KNOWN_WINDOW, M.DEFAULT_NEW_WINDOW);
        return (s.known, s.fresh);
    }

    function _effectiveRule(address w, address token) internal view returns (uint128, uint32) {
        PendingRule memory p = _pendingRules[w][token];
        if (p.effectiveAt != 0 && p.effectiveAt <= block.timestamp) return (p.maxPerDraft, p.cooldown);
        Rule memory r = _rules[w][token];
        return (r.maxPerDraft, r.cooldown);
    }

    /// @dev Writes matured scheduled changes into the live policy (reads already treat them as live).
    function _settlePolicy(address w, address token) internal {
        PendingWindows memory p = _pendingWindows[w];
        if (p.effectiveAt != 0 && p.effectiveAt <= block.timestamp) {
            _windows[w] = Windows(p.known, p.fresh, true);
            delete _pendingWindows[w];
        }
        if (token != address(0)) {
            PendingRule memory r = _pendingRules[w][token];
            if (r.effectiveAt != 0 && r.effectiveAt <= block.timestamp) {
                _rules[w][token] = Rule(r.maxPerDraft, r.cooldown);
                delete _pendingRules[w][token];
            }
        }
    }

    function _readUint(address token, bytes memory data) internal view returns (bool ok, uint256 value) {
        bytes memory ret;
        (ok, ret) = token.staticcall(data);
        if (!ok || ret.length < 32) return (false, 0);
        value = abi.decode(ret, (uint256));
    }

    /// @dev Accepts tokens that return true and tokens that return nothing (USDT style); refuses false and reverts.
    function _safeTransferFrom(address token, address from, address to, uint256 amount) internal {
        (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0x23b872dd, from, to, amount));
        if (!ok || (ret.length != 0 && (ret.length < 32 || !abi.decode(ret, (bool))))) revert TransferFailed();
    }

    function _safeTransfer(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        if (!ok || (ret.length != 0 && (ret.length < 32 || !abi.decode(ret, (bool))))) revert TransferFailed();
    }
}
