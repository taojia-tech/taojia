// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Base} from "./Base.t.sol";
import {TaojiaSettlement} from "../src/TaojiaSettlement.sol";
import {TaojiaSettlementV2} from "../src/mocks/TaojiaSettlementV2.sol";

contract UpgradeTest is Base {
    function test_upgrade_preserves_state_and_adds_field() public {
        // Seed state that must survive the upgrade.
        vm.startPrank(admin);
        settlement.setTokenAllowed(address(0xBEEF), true);
        settlement.setTreasury(makeAddr("newTreasury"));
        vm.stopPrank();

        TaojiaSettlement.Deal memory d = makeDeal(keccak256("upg"));
        settleDeal(d);
        assertTrue(settlement.used(d.dealId));

        address oldTreasury = settlement.treasury();

        TaojiaSettlementV2 v2 = new TaojiaSettlementV2();
        vm.prank(admin);
        settlement.upgradeToAndCall(address(v2), "");

        TaojiaSettlementV2 proxied = TaojiaSettlementV2(address(settlement));

        // New function from V2.
        assertEq(proxied.version(), 2);

        // V1 state intact.
        assertTrue(settlement.used(d.dealId));
        assertTrue(settlement.allowedToken(address(stock)));
        assertTrue(settlement.allowedToken(address(0xBEEF)));
        assertEq(settlement.admin(), admin);
        assertEq(settlement.treasury(), oldTreasury);

        // Appended storage works.
        vm.prank(admin);
        proxied.setNewField(42);
        assertEq(proxied.newField(), 42);
    }

    function test_upgrade_only_admin() public {
        TaojiaSettlementV2 v2 = new TaojiaSettlementV2();
        vm.prank(rando);
        vm.expectRevert(TaojiaSettlement.NotAuthorized.selector);
        settlement.upgradeToAndCall(address(v2), "");
    }

    function test_upgrade_on_implementation_reverts() public {
        TaojiaSettlement impl = new TaojiaSettlement();
        TaojiaSettlementV2 v2 = new TaojiaSettlementV2();
        vm.expectRevert(); // UUPSUnauthorizedCallContext (onlyProxy)
        impl.upgradeToAndCall(address(v2), "");
    }

    function test_reinitialize_blocked() public {
        vm.expectRevert();
        settlement.initialize(treasury, admin, address(usdg));
    }

    function test_direct_implementation_init_blocked() public {
        TaojiaSettlement impl = new TaojiaSettlement();
        vm.expectRevert();
        impl.initialize(treasury, admin, address(usdg));
    }

    function test_proxiable_uuid_on_implementation() public {
        TaojiaSettlement impl = new TaojiaSettlement();
        assertEq(
            impl.proxiableUUID(),
            0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc // ERC-1967 impl slot
        );
    }
}
