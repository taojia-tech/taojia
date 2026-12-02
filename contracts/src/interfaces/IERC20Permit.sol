// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title IERC20Permit
/// @notice Minimal EIP-2612 permit surface used to pre-approve the seller's Stock Token allowance.
interface IERC20Permit {
    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}
