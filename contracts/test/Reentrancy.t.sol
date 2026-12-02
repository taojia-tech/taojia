// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Base} from "./Base.t.sol";
import {TaojiaSettlement} from "../src/TaojiaSettlement.sol";
import {MaliciousStockToken} from "../src/mocks/MaliciousStockToken.sol";

contract ReentrancyTest is Base {
    function test_reentrancy_from_transferFrom_is_blocked() public {
        MaliciousStockToken evil = new MaliciousStockToken("Evil Token", "EVL", MULT);
        vm.prank(admin);
        settlement.setTokenAllowed(address(evil), true);
        evil.mint(seller, 100e18);

        // Seller pre-approves so the token's permit path is irrelevant to this test.
        vm.prank(seller);
        evil.approve(address(settlement), type(uint256).max);

        TaojiaSettlement.Deal memory d1 = makeDeal(keccak256("re-d1"));
        d1.stockToken = address(evil);

        TaojiaSettlement.Deal memory d2 = makeDeal(keccak256("re-d2"));
        d2.stockToken = address(evil);

        // Arm the malicious token to re-enter settle(d2) from inside transferFrom while d1 is settling.
        bytes memory payload = abi.encodeCall(
            TaojiaSettlement.settle,
            (
                d2,
                signDeal(BUYER_PK, d2),
                signDeal(SELLER_PK, d2),
                emptyPermit(),
                buildAuth(BUYER_PK, d2.buyer, d2.usdgAmount + feeEach(d2), keccak256("n-re-d2"))
            )
        );
        evil.arm(address(settlement), payload);

        settleDealWith(
            d1,
            signDeal(BUYER_PK, d1),
            signDeal(SELLER_PK, d1),
            emptyPermit(),
            buildAuth(BUYER_PK, d1.buyer, d1.usdgAmount + feeEach(d1), keccak256("n-re-d1"))
        );

        assertTrue(evil.reentered(), "token did not attempt reentrancy");
        assertFalse(evil.innerCallSucceeded(), "nested settle should have reverted");
        assertTrue(settlement.used(d1.dealId));
        assertFalse(settlement.used(d2.dealId), "nested deal must remain unsettled");
        assertEq(evil.balanceOf(buyer), RAW);
        assertEq(evil.balanceOf(address(settlement)), 0);
        assertEq(usdg.balanceOf(address(settlement)), 0);
    }
}
