// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Base} from "./Base.t.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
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
        settlement.initialize(treasury, admin, address(usdg), new address[](0));
    }

    function test_direct_implementation_init_blocked() public {
        TaojiaSettlement impl = new TaojiaSettlement();
        vm.expectRevert();
        impl.initialize(treasury, admin, address(usdg), new address[](0));
    }

    function test_proxiable_uuid_on_implementation() public {
        TaojiaSettlement impl = new TaojiaSettlement();
        assertEq(
            impl.proxiableUUID(),
            0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc // ERC-1967 impl slot
        );
    }
}

contract InitializeTest is Base {
    function test_initialize_allowlists_launch_tokens() public {
        address[] memory tokens = new address[](1);
        tokens[0] = address(stock);
        TaojiaSettlement s = TaojiaSettlement(
            address(
                new ERC1967Proxy(
                    address(new TaojiaSettlement()),
                    abi.encodeCall(TaojiaSettlement.initialize, (treasury, admin, address(usdg), tokens))
                )
            )
        );
        assertTrue(s.allowedToken(address(stock)));
    }

    function test_initialize_rejects_zero_addresses() public {
        address impl = address(new TaojiaSettlement());
        vm.expectRevert(TaojiaSettlement.ZeroAddress.selector);
        new ERC1967Proxy(impl, abi.encodeCall(TaojiaSettlement.initialize, (address(0), admin, address(usdg), new address[](0))));
    }

    function test_set_treasury_zero_reverts() public {
        vm.prank(admin);
        vm.expectRevert(TaojiaSettlement.ZeroAddress.selector);
        settlement.setTreasury(address(0));
    }
}
