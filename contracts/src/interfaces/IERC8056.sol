// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title IERC8056
/// @notice Minimal Robinhood Chain Stock Token (ERC-8056) surface used by TaojiaSettlement.
/// @dev Selectors verified onchain 2026-12-02 (config/chain.json): uiMultiplier 0xa60bf13d,
///      newUIMultiplier 0xdc767007, tokenPaused 0x86c75e74.
interface IERC8056 {
    /// @notice Scale factor between raw token units and "UI" base shares; 1e18 == 1 share per raw token.
    function uiMultiplier() external view returns (uint256);

    /// @notice Pending multiplier of an announced corporate action; equals uiMultiplier() when none pending.
    function newUIMultiplier() external view returns (uint256);

    /// @notice True when the token issuer has paused transfers.
    function tokenPaused() external view returns (bool);
}
