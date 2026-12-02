// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Base} from "./Base.t.sol";
import {TaojiaSettlement} from "../src/TaojiaSettlement.sol";
import {MockStockToken} from "../src/mocks/MockStockToken.sol";
import {MockUSDG} from "../src/mocks/MockUSDG.sol";

/// @notice Invariant fuzz harness: drives settle/cancel/pause/allowlist with pre-signed deals.
contract SettlementHandler is Test {
    TaojiaSettlement internal settlement;
    MockStockToken internal stock;
    MockUSDG internal usdg;
    address internal admin;
    address internal buyer;

    TaojiaSettlement.Deal[] internal deals;
    bytes[] internal sigBuyer;
    bytes[] internal sigSeller;
    TaojiaSettlement.PermitData[] internal permits;
    TaojiaSettlement.Auth3009[] internal auths;

    constructor(TaojiaSettlement s, MockStockToken st, MockUSDG u, address a, address b) {
        settlement = s;
        stock = st;
        usdg = u;
        admin = a;
        buyer = b;
    }

    function add(
        TaojiaSettlement.Deal memory d,
        bytes memory sb,
        bytes memory ss,
        TaojiaSettlement.PermitData memory p,
        TaojiaSettlement.Auth3009 memory a
    ) external {
        deals.push(d);
        sigBuyer.push(sb);
        sigSeller.push(ss);
        permits.push(p);
        auths.push(a);
    }

    function settleAt(uint256 seed) external {
        uint256 i = seed % deals.length;
        try settlement.settle(deals[i], sigBuyer[i], sigSeller[i], permits[i], auths[i]) {} catch {}
    }

    function cancelAt(uint256 seed) external {
        uint256 i = seed % deals.length;
        vm.prank(buyer);
        try settlement.cancel(deals[i]) {} catch {}
    }

    function flipPause() external {
        bool next = !settlement.paused();
        vm.prank(admin);
        settlement.setPaused(next);
    }

    function toggleAllowed() external {
        bool next = !settlement.allowedToken(address(stock));
        vm.prank(admin);
        settlement.setTokenAllowed(address(stock), next);
    }
}

contract InvariantTest is Base {
    SettlementHandler internal handler;

    function setUp() public override {
        super.setUp();

        handler = new SettlementHandler(settlement, stock, usdg, admin, buyer);

        // Unlimited seller allowance so every deal can settle without re-signing permits.
        vm.prank(seller);
        stock.approve(address(settlement), type(uint256).max);
        usdg.mint(buyer, 1_000_000e6);

        for (uint256 i = 0; i < 4; i++) {
            TaojiaSettlement.Deal memory d = makeDeal(keccak256(abi.encode("inv", i)));
            handler.add(
                d,
                signDeal(BUYER_PK, d),
                signDeal(SELLER_PK, d),
                emptyPermit(),
                buildAuth(BUYER_PK, d.buyer, d.usdgAmount + feeEach(d), keccak256(abi.encode("inv-n", i)))
            );
        }

        bytes4[] memory selectors = new bytes4[](4);
        selectors[0] = SettlementHandler.settleAt.selector;
        selectors[1] = SettlementHandler.cancelAt.selector;
        selectors[2] = SettlementHandler.flipPause.selector;
        selectors[3] = SettlementHandler.toggleAllowed.selector;
        targetContract(address(handler));
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
    }

    /// @notice The contract must never retain USDG or Stock Token between calls.
    function invariant_contract_balances_zero() public view {
        assertEq(usdg.balanceOf(address(settlement)), 0);
        assertEq(stock.balanceOf(address(settlement)), 0);
    }
}
