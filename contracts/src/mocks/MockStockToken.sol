// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title MockStockToken
/// @notice Test double for a Robinhood Chain Stock Token: ERC-20 (18 dp) + EIP-2612 permit + the
///         ERC-8056 subset (uiMultiplier, newUIMultiplier, tokenPaused) plus balanceOfUI and admin helpers.
/// @dev NOT a copy of the real beacon implementation; it only mirrors the surface verified in Section 2.
contract MockStockToken is ERC20, EIP712 {
    error PermitExpired();
    error PermitBadSignature();

    bytes32 private constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");

    mapping(address => uint256) public nonces;

    uint256 private _uiMultiplier;
    uint256 private _newUIMultiplier;
    bool private _tokenPaused;

    constructor(string memory name_, string memory symbol_, uint256 uiMultiplier_) ERC20(name_, symbol_) EIP712(name_, "1") {
        _uiMultiplier = uiMultiplier_;
        _newUIMultiplier = uiMultiplier_;
    }

    function decimals() public pure override returns (uint8) {
        return 18;
    }

    // --- ERC-8056 surface ---

    function uiMultiplier() external view returns (uint256) {
        return _uiMultiplier;
    }

    function newUIMultiplier() external view returns (uint256) {
        return _newUIMultiplier;
    }

    function tokenPaused() external view returns (bool) {
        return _tokenPaused;
    }

    function balanceOfUI(address account) external view returns (uint256) {
        return (balanceOf(account) * _uiMultiplier) / 1e18;
    }

    function totalSupplyUI() external view returns (uint256) {
        return (totalSupply() * _uiMultiplier) / 1e18;
    }

    // --- test admin controls ---

    function setUIMultiplier(uint256 m) external {
        _uiMultiplier = m;
    }

    function setNewUIMultiplier(uint256 m) external {
        _newUIMultiplier = m;
    }

    function setPaused(bool p) external {
        _tokenPaused = p;
    }

    function adminBurn(address from, uint256 amount) external {
        _burn(from, amount);
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    // --- EIP-2612 ---

    function DOMAIN_SEPARATOR() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        if (block.timestamp > deadline) revert PermitExpired();

        uint256 nonce = nonces[owner]++;
        bytes32 structHash = keccak256(abi.encode(PERMIT_TYPEHASH, owner, spender, value, nonce, deadline));
        bytes32 digest = _hashTypedDataV4(structHash);

        address recovered = ECDSA.recover(digest, v, r, s);
        if (recovered != owner) revert PermitBadSignature();

        _approve(owner, spender, value);
    }
}
