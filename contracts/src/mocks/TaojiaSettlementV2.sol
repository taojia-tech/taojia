// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TaojiaSettlement} from "../TaojiaSettlement.sol";

/// @title TaojiaSettlementV2
/// @notice Upgrade target for tests. Appends new storage after V1's layout and adds one function.
contract TaojiaSettlementV2 is TaojiaSettlement {
    uint256 public newField;

    function setNewField(uint256 v) external onlyAdmin {
        newField = v;
    }

    function version() external pure returns (uint256) {
        return 2;
    }
}
