// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title MockERC1271Wallet
/// @notice Minimal smart-contract wallet that validates EIP-1271 signatures by an EOA owner.
///         Used to prove SignatureChecker's ERC-1271 path (success and failure).
contract MockERC1271Wallet is IERC1271 {
    address public owner;
    bool public shouldSucceed;

    constructor(address owner_) {
        owner = owner_;
        shouldSucceed = true;
    }

    function setShouldSucceed(bool v) external {
        shouldSucceed = v;
    }

    function setOwner(address o) external {
        owner = o;
    }

    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
        if (!shouldSucceed) return 0xffffffff;
        (address recovered, ECDSA.RecoverError err, ) = ECDSA.tryRecover(hash, signature);
        if (err == ECDSA.RecoverError.NoError && recovered == owner) return IERC1271.isValidSignature.selector;
        return 0xffffffff;
    }
}
