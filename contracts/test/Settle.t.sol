// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Base} from "./Base.t.sol";
import {TaojiaSettlement} from "../src/TaojiaSettlement.sol";

contract SettleTest is Base {
    /// @dev Arms vm.expectRevert, then performs exactly one external call: settlement.settle.
    function _expectSettleRevert(
        TaojiaSettlement.Deal memory d,
        bytes memory sigBuyer_,
        bytes memory sigSeller_,
        TaojiaSettlement.PermitData memory p,
        TaojiaSettlement.Auth3009 memory a,
        bytes4 selector
    ) internal {
        vm.expectRevert(selector);
        settlement.settle(d, sigBuyer_, sigSeller_, p, a);
    }

    // ------------------------------------------------------------------
    // Happy path
    // ------------------------------------------------------------------

    function test_settle_success_balances_and_event() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("d1"));
        uint256 fee = feeEach(d);

        uint256 buyerBefore = usdg.balanceOf(buyer);
        uint256 sellerUsdgBefore = usdg.balanceOf(seller);
        uint256 treasuryBefore = usdg.balanceOf(treasury);
        uint256 sellerStockBefore = stock.balanceOf(seller);
        uint256 buyerStockBefore = stock.balanceOf(buyer);

        vm.expectEmit(true, true, true, true, address(settlement));
        emit TaojiaSettlement.Settled(
            d.dealId,
            d.buyer,
            d.seller,
            d.stockToken,
            d.rawAmount,
            d.usdgAmount,
            fee * 2
        );

        settleDeal(d);

        assertEq(usdg.balanceOf(buyer), buyerBefore - (d.usdgAmount + fee));
        assertEq(usdg.balanceOf(seller), sellerUsdgBefore + (d.usdgAmount - fee));
        assertEq(usdg.balanceOf(treasury), treasuryBefore + 2 * fee);
        assertEq(stock.balanceOf(seller), sellerStockBefore - d.rawAmount);
        assertEq(stock.balanceOf(buyer), buyerStockBefore + d.rawAmount);
        assertEq(usdg.balanceOf(address(settlement)), 0);
        assertEq(stock.balanceOf(address(settlement)), 0);
        assertTrue(settlement.used(d.dealId));
    }

    function test_settle_called_by_third_party_is_allowed() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("d-third"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        vm.prank(rando);
        settlement.settle(d, sb, ss, p, a);
        assertTrue(settlement.used(d.dealId));
    }

    // ------------------------------------------------------------------
    // Fees
    // ------------------------------------------------------------------

    function test_settle_fee_zero() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("fee0"));
        d.feeBpsEach = 0;
        uint256 sellerUsdgBefore = usdg.balanceOf(seller);
        settleDeal(d);
        assertEq(usdg.balanceOf(seller), sellerUsdgBefore + d.usdgAmount);
        assertEq(usdg.balanceOf(treasury), 0);
    }

    function test_settle_fee_max_allowed() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("feeMax"));
        d.feeBpsEach = 50;
        uint256 fee = feeEach(d);
        uint256 treasuryBefore = usdg.balanceOf(treasury);
        settleDeal(d);
        assertEq(usdg.balanceOf(treasury), treasuryBefore + 2 * fee);
        assertEq(usdg.balanceOf(address(settlement)), 0);
    }

    function test_settle_fee_too_high_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("feeHigh"));
        d.feeBpsEach = 51;
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.FeeTooHigh.selector);
    }

    function test_settle_fee_conservation() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("feeCons"));
        d.feeBpsEach = 15;
        uint256 fee = feeEach(d);

        uint256 buyerBefore = usdg.balanceOf(buyer);
        uint256 sellerBefore = usdg.balanceOf(seller);
        uint256 treasuryBefore = usdg.balanceOf(treasury);
        settleDeal(d);

        uint256 buyerPaid = buyerBefore - usdg.balanceOf(buyer);
        uint256 sellerGot = usdg.balanceOf(seller) - sellerBefore;
        uint256 treasuryGot = usdg.balanceOf(treasury) - treasuryBefore;

        assertEq(buyerPaid, d.usdgAmount + fee);
        assertEq(sellerGot, d.usdgAmount - fee);
        assertEq(treasuryGot, 2 * fee);
        assertEq(buyerPaid, sellerGot + treasuryGot);
    }

    // ------------------------------------------------------------------
    // Pause / cancel / replay
    // ------------------------------------------------------------------

    function test_settle_reverts_when_paused() public {
        vm.prank(admin);
        settlement.setPaused(true);

        TaojiaSettlement.Deal memory d = makeDeal(keccak256("paused"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.IsPaused.selector);
    }

    function test_settle_replay_deal_id_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("replay"));
        settleDeal(d);

        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.DealUsed.selector);
    }

    function test_cancel_then_settle_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("cancelThenSettle"));

        vm.prank(buyer);
        settlement.cancel(d);
        assertTrue(settlement.used(d.dealId));

        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.DealUsed.selector);
    }

    function test_cancel_marks_used_and_emits() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("cancelEmit"));
        vm.expectEmit(true, true, false, false, address(settlement));
        emit TaojiaSettlement.Cancelled(d.dealId, seller);
        vm.prank(seller);
        settlement.cancel(d);
        assertTrue(settlement.used(d.dealId));
    }

    function test_cancel_unauthorized_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("cancelUnauth"));
        vm.prank(rando);
        vm.expectRevert(TaojiaSettlement.NotAuthorized.selector);
        settlement.cancel(d);
    }

    function test_cancel_replay_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("cancelReplay"));
        vm.prank(buyer);
        settlement.cancel(d);
        vm.prank(buyer);
        vm.expectRevert(TaojiaSettlement.DealUsed.selector);
        settlement.cancel(d);
    }

    // ------------------------------------------------------------------
    // Time / deadline / 3009 validity
    // ------------------------------------------------------------------

    function test_settle_expired_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("expired"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        vm.warp(block.timestamp + 601);
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.Expired.selector);
    }

    function test_settle_deadline_too_far_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("tooFar"));
        d.deadline = uint64(block.timestamp + 901);
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.DeadlineTooFar.selector);
    }

    function test_settle_deadline_exactly_900_ok() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("edge900"));
        d.deadline = uint64(block.timestamp + 900);
        settleDeal(d);
        assertTrue(settlement.used(d.dealId));
    }

    function test_settle_3009_valid_before_expired_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("3009exp"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, ) = argsFor(d, defaultNonce(d));

        // validBefore is already in the past: the USDG mock rejects before checking the signature.
        TaojiaSettlement.Auth3009 memory a;
        a.validAfter = 0;
        a.validBefore = 0;
        a.nonce = keccak256("n-3009exp");

        vm.expectRevert();
        settlement.settle(d, sb, ss, p, a);
    }

    function test_settle_3009_nonce_reuse_reverts() public {
        // Deal A settles consuming nonce N.
        TaojiaSettlement.Deal memory a = makeDeal(keccak256("nonceA"));
        bytes32 nonce = keccak256("shared-nonce");
        settlement.settle(
            a,
            signDeal(BUYER_PK, a),
            signDeal(SELLER_PK, a),
            buildPermit(SELLER_PK, a.seller, a.rawAmount),
            buildAuth(BUYER_PK, a.buyer, a.usdgAmount + feeEach(a), nonce)
        );

        // Deal B (fresh dealId) reuses N: the USDG authorization state must reject it.
        TaojiaSettlement.Deal memory b = makeDeal(keccak256("nonceB"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, ) = argsFor(b, nonce);
        TaojiaSettlement.Auth3009 memory authB = buildAuth(BUYER_PK, b.buyer, b.usdgAmount + feeEach(b), nonce);

        vm.expectRevert();
        settlement.settle(b, sb, ss, p, authB);
    }

    // ------------------------------------------------------------------
    // Token guards
    // ------------------------------------------------------------------

    function test_settle_token_not_allowed_reverts() public {
        vm.prank(admin);
        settlement.setTokenAllowed(address(stock), false);

        TaojiaSettlement.Deal memory d = makeDeal(keccak256("notAllowed"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.TokenNotAllowed.selector);
    }

    function test_settle_token_paused_reverts() public {
        stock.setPaused(true);
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("tokenPaused"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.TokenPaused.selector);
    }

    function test_settle_multiplier_changed_reverts() public {
        stock.setUIMultiplier(MULT + 1);
        stock.setNewUIMultiplier(MULT + 1);
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("multChanged"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.MultiplierChanged.selector);
    }

    function test_settle_pending_new_multiplier_reverts() public {
        stock.setNewUIMultiplier(MULT + 1); // pending corporate action
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("multPending"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.MultiplierChanged.selector);
    }

    // ------------------------------------------------------------------
    // Math
    // ------------------------------------------------------------------

    function test_settle_amount_plus_one_tolerated() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("plus1"));
        d.usdgAmount = computeUsdg(RAW, MULT, PRICE) + 1;
        settleDeal(d);
        assertTrue(settlement.used(d.dealId));
    }

    function test_settle_amount_minus_one_tolerated() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("minus1"));
        d.usdgAmount = computeUsdg(RAW, MULT, PRICE) - 1;
        settleDeal(d);
        assertTrue(settlement.used(d.dealId));
    }

    function test_settle_amount_plus_two_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("plus2"));
        d.usdgAmount = computeUsdg(RAW, MULT, PRICE) + 2;
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.AmountMismatch.selector);
    }

    function test_settle_amount_minus_two_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("minus2"));
        d.usdgAmount = computeUsdg(RAW, MULT, PRICE) - 2;
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.AmountMismatch.selector);
    }

    function test_settle_cap_exactly_ok() public {
        stock.setUIMultiplier(1e18);
        stock.setNewUIMultiplier(1e18);

        TaojiaSettlement.Deal memory d = makeDeal(keccak256("capExact"));
        d.multiplier = 1e18;
        d.priceUsdg = 1e9;
        d.rawAmount = 1e18;
        d.usdgAmount = 1e9; // exactly the cap
        settleDeal(d);
        assertTrue(settlement.used(d.dealId));
    }

    function test_settle_over_cap_reverts() public {
        stock.setUIMultiplier(1e18);
        stock.setNewUIMultiplier(1e18);

        TaojiaSettlement.Deal memory d = makeDeal(keccak256("capOver"));
        d.multiplier = 1e18;
        d.priceUsdg = 1e9;
        d.rawAmount = 1e18 + 1e9; // yields usdgAmount == 1e9 + 1
        d.usdgAmount = 1e9 + 1;
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        _expectSettleRevert(d, sb, ss, p, a, TaojiaSettlement.OverCap.selector);
    }

    function testFuzz_settle_math_consistent(uint256 rawAmount, uint256 multiplier, uint256 priceUsdg) public {
        rawAmount = bound(rawAmount, 1, 1e23);
        multiplier = bound(multiplier, 1e17, 1e19);
        priceUsdg = bound(priceUsdg, 1, 1e9);

        uint256 expected = (rawAmount * multiplier * priceUsdg) / 1e36;
        vm.assume(expected > 0 && expected <= settlement.maxDealUsdg());

        stock.setUIMultiplier(multiplier);
        stock.setNewUIMultiplier(multiplier);
        stock.mint(seller, rawAmount);

        TaojiaSettlement.Deal memory d = makeDeal(keccak256("fuzz"));
        d.rawAmount = rawAmount;
        d.multiplier = multiplier;
        d.priceUsdg = priceUsdg;
        d.usdgAmount = expected;

        settleDeal(d);

        assertEq(usdg.balanceOf(address(settlement)), 0);
        assertEq(stock.balanceOf(address(settlement)), 0);
        assertTrue(settlement.used(d.dealId));
    }

    // ------------------------------------------------------------------
    // Permit behaviour
    // ------------------------------------------------------------------

    function test_settle_permit_used_but_allowance_sufficient_continues() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("permitUsed"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));

        // Front-runner consumes the seller's permit directly, which sets the allowance on the token.
        stock.permit(d.seller, address(settlement), d.rawAmount, p.deadline, p.v, p.r, p.s);
        assertEq(stock.allowance(d.seller, address(settlement)), d.rawAmount);

        // settle re-uses the now-consumed permit: the revert is swallowed and settlement still succeeds.
        settlement.settle(d, sb, ss, p, a);
        assertTrue(settlement.used(d.dealId));
    }

    function test_settle_permit_cancelled_and_no_allowance_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("permitBad"));
        (bytes memory sb, bytes memory ss, , TaojiaSettlement.Auth3009 memory a) = argsFor(d, defaultNonce(d));
        vm.expectRevert(); // ERC20 insufficient allowance surfaces from transferFrom
        settlement.settle(d, sb, ss, emptyPermit(), a);
    }

    // ------------------------------------------------------------------
    // Admin
    // ------------------------------------------------------------------

    function test_admin_setters_only_admin() public {
        vm.startPrank(rando);
        vm.expectRevert(TaojiaSettlement.NotAuthorized.selector);
        settlement.setPaused(true);
        vm.expectRevert(TaojiaSettlement.NotAuthorized.selector);
        settlement.setTokenAllowed(address(stock), false);
        vm.expectRevert(TaojiaSettlement.NotAuthorized.selector);
        settlement.setTreasury(rando);
        vm.stopPrank();
    }

    function test_admin_setters_work_for_admin() public {
        address newTreasury = makeAddr("newTreasury");
        vm.startPrank(admin);
        settlement.setPaused(true);
        settlement.setTokenAllowed(address(stock), false);
        settlement.setTreasury(newTreasury);
        vm.stopPrank();

        assertTrue(settlement.paused());
        assertFalse(settlement.allowedToken(address(stock)));
        assertEq(settlement.treasury(), newTreasury);
    }

    function test_admin_pause_event() public {
        vm.expectEmit(false, false, false, true, address(settlement));
        emit TaojiaSettlement.Paused(true);
        vm.prank(admin);
        settlement.setPaused(true);
    }

    function test_constants() public view {
        assertEq(settlement.maxDealUsdg(), 1_000_000_000);
        assertEq(uint256(settlement.maxFeeBps()), 50);
        assertEq(uint256(settlement.MAX_FEE_BPS()), 50);
        assertEq(uint256(settlement.DEADLINE()), 900);
        assertEq(settlement.DEAL_TYPEHASH(), DEAL_TYPEHASH);
    }
}
