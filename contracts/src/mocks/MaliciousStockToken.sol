// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {MockStockToken} from "./MockStockToken.sol";

/// @title MaliciousStockToken
/// @notice Stock Token double that re-enters TaojiaSettlement from inside transferFrom, to prove the
///         reentrancy guard (and the already-set `used[dealId]`) blocks nested settlements.
contract MaliciousStockToken is MockStockToken {
    address public target;
    bytes public payload;
    bool public armed;
    bool public reentered;
    bool public innerCallSucceeded;

    constructor(string memory name_, string memory symbol_, uint256 uiMultiplier_)
        MockStockToken(name_, symbol_, uiMultiplier_)
    {}

    function arm(address target_, bytes calldata payload_) external {
        target = target_;
        payload = payload_;
        armed = true;
        reentered = false;
        innerCallSucceeded = false;
    }

    function transferFrom(address from, address to, uint256 value) public override returns (bool) {
        if (armed && !reentered) {
            reentered = true;
            (bool ok, ) = target.call(payload);
            innerCallSucceeded = ok;
        }
        return super.transferFrom(from, to, value);
    }
}
