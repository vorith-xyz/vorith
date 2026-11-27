// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title VorithPolicyMath
/// @notice Pure rules of the Vorith review vault: reason bits, review windows, cooldowns and whether a policy change
/// loosens or tightens. Kept apart so the site can mirror them bit for bit (src/lib/vault/bits.ts, parity tests).
library VorithPolicyMath {
    // ------------------------------------------------------------------ limits

    /// @notice Shortest review window a wallet may set for a recipient it has paid through the vault before.
    uint32 internal constant MIN_KNOWN_WINDOW = 5 minutes;
    /// @notice Shortest review window for a first-time recipient.
    uint32 internal constant MIN_NEW_WINDOW = 1 hours;
    /// @notice Longest review window of either kind.
    uint32 internal constant MAX_WINDOW = 14 days;
    /// @notice Windows used until a wallet sets its own.
    uint32 internal constant DEFAULT_KNOWN_WINDOW = 15 minutes;
    uint32 internal constant DEFAULT_NEW_WINDOW = 24 hours;
    /// @notice After the review window a queued draft can be executed for this long; then it expires (cancel still works).
    uint32 internal constant EXECUTE_GRACE = 7 days;
    /// @notice Longest cooldown between two queued drafts of one token.
    uint32 internal constant MAX_COOLDOWN = 7 days;
    /// @notice Open (queued, not executed or cancelled) drafts per wallet.
    uint16 internal constant MAX_OPEN = 50;

    // ------------------------------------------------------------------ queue reasons (refusals)

    uint256 internal constant Q_ZERO_AMOUNT = 1 << 0;
    uint256 internal constant Q_ZERO_RECIPIENT = 1 << 1;
    /// recipient is the sender, the vault or the token itself
    uint256 internal constant Q_BAD_RECIPIENT = 1 << 2;
    uint256 internal constant Q_TOKEN_NOT_CONTRACT = 1 << 3;
    uint256 internal constant Q_OVER_MAX = 1 << 4;
    uint256 internal constant Q_COOLDOWN = 1 << 5;
    uint256 internal constant Q_LOW_ALLOWANCE = 1 << 6;
    uint256 internal constant Q_LOW_BALANCE = 1 << 7;
    uint256 internal constant Q_TOO_MANY_OPEN = 1 << 8;
    uint256 internal constant Q_AMOUNT_TOO_LARGE = 1 << 9;
    uint256 internal constant Q_ZERO_DRAFT_HASH = 1 << 10;
    /// mask of every refusal bit above
    uint256 internal constant Q_REFUSALS = (1 << 11) - 1;

    // ------------------------------------------------------------------ queue notes (information, never a refusal)

    /// the recipient has never received an executed draft from this wallet through the vault: the long window applies
    uint256 internal constant N_FIRST_TIME = 1 << 16;

    // ------------------------------------------------------------------ execute / cancel reasons

    uint256 internal constant A_UNKNOWN = 1 << 0;
    uint256 internal constant A_NOT_SENDER = 1 << 1;
    uint256 internal constant A_NOT_QUEUED = 1 << 2;
    uint256 internal constant A_TOO_EARLY = 1 << 3;
    uint256 internal constant A_EXPIRED = 1 << 4;

    // ------------------------------------------------------------------ policy reasons

    uint256 internal constant P_KNOWN_RANGE = 1 << 0;
    uint256 internal constant P_NEW_RANGE = 1 << 1;
    uint256 internal constant P_NEW_SHORTER = 1 << 2;
    uint256 internal constant P_COOLDOWN_RANGE = 1 << 3;
    uint256 internal constant P_TOKEN_ZERO = 1 << 4;

    // ------------------------------------------------------------------ rules

    /// @notice Refusal bits for queueing `amount` of `token` to `to` from `sender` (everything except allowance/balance/
    /// open count/cooldown, which need state and are added by the vault).
    function shapeBits(address sender, address vault, address token, address to, uint256 amount, bytes32 draftHash, bool tokenHasCode)
        internal
        pure
        returns (uint256 bits)
    {
        if (amount == 0) bits |= Q_ZERO_AMOUNT;
        if (amount > type(uint128).max) bits |= Q_AMOUNT_TOO_LARGE;
        if (to == address(0)) bits |= Q_ZERO_RECIPIENT;
        else if (to == sender || to == vault || to == token) bits |= Q_BAD_RECIPIENT;
        if (!tokenHasCode) bits |= Q_TOKEN_NOT_CONTRACT;
        if (draftHash == bytes32(0)) bits |= Q_ZERO_DRAFT_HASH;
    }

    /// @notice A per-draft cap of zero means "no cap".
    function overMax(uint256 amount, uint128 maxPerDraft) internal pure returns (bool) {
        return maxPerDraft != 0 && amount > maxPerDraft;
    }

    /// @notice True while `now_` is inside the cooldown that started at `last` (0 = never queued).
    function inCooldown(uint64 last, uint32 cooldown, uint256 now_) internal pure returns (bool) {
        return last != 0 && cooldown != 0 && now_ < uint256(last) + cooldown;
    }

    /// @notice The review window that applies: the long one for a first-time recipient.
    function windowFor(bool firstTime, uint32 knownWindow, uint32 newWindow) internal pure returns (uint32) {
        return firstTime ? newWindow : knownWindow;
    }

    /// @notice Refusal bits for a window pair.
    function windowBits(uint32 knownWindow, uint32 newWindow) internal pure returns (uint256 bits) {
        if (knownWindow < MIN_KNOWN_WINDOW || knownWindow > MAX_WINDOW) bits |= P_KNOWN_RANGE;
        if (newWindow < MIN_NEW_WINDOW || newWindow > MAX_WINDOW) bits |= P_NEW_RANGE;
        if (newWindow < knownWindow) bits |= P_NEW_SHORTER;
    }

    /// @notice Shorter windows loosen the policy (a rushed change must wait out the current long window).
    function windowsLoosen(uint32 oldKnown, uint32 oldNew, uint32 nextKnown, uint32 nextNew) internal pure returns (bool) {
        return nextKnown < oldKnown || nextNew < oldNew;
    }

    /// @notice A higher cap (zero = no cap, the loosest) or a shorter cooldown loosens a token rule.
    function ruleLoosens(uint128 oldMax, uint32 oldCooldown, uint128 nextMax, uint32 nextCooldown) internal pure returns (bool) {
        bool capLooser = oldMax != 0 && (nextMax == 0 || nextMax > oldMax);
        return capLooser || nextCooldown < oldCooldown;
    }

    /// @notice Refusal bits for executing or cancelling a draft. `execute` adds the clock checks.
    function actionBits(
        bool exists,
        bool isSender,
        bool queued,
        bool execute,
        uint64 readyAt,
        uint64 expiresAt,
        uint256 now_
    ) internal pure returns (uint256 bits) {
        if (!exists) return A_UNKNOWN;
        if (!isSender) bits |= A_NOT_SENDER;
        if (!queued) bits |= A_NOT_QUEUED;
        if (execute && queued) {
            if (now_ < readyAt) bits |= A_TOO_EARLY;
            if (now_ >= expiresAt) bits |= A_EXPIRED;
        }
    }
}
