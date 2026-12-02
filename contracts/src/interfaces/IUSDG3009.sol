// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title IUSDG3009
/// @notice Minimal EIP-3009 surface of USDG as used by TaojiaSettlement.
/// @dev USDG (0x5fc5...d168) is 6 decimals and exposes receiveWithAuthorization / transferWithAuthorization
///      (config/chain.json). Once called, the authorization is consumed for (from, nonce).
interface IUSDG3009 {
    /// @notice Receive a signed authorization: `from` authorizes `to` (which MUST be msg.sender) to move `value`.
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}
