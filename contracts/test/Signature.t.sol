// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Base} from "./Base.t.sol";
import {TaojiaSettlement} from "../src/TaojiaSettlement.sol";
import {MockERC1271Wallet} from "../src/mocks/MockERC1271Wallet.sol";

contract SignatureTest is Base {
    // ------------------------------------------------------------------
    // Field tampering: sign the original deal, settle a mutated copy.
    // ------------------------------------------------------------------

    function test_tamper_dealId() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("sig-dealId"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        d.dealId = keccak256("different");
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_tamper_buyer() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("sig-buyer"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        d.buyer = rando;
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_tamper_seller() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("sig-seller"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        d.seller = rando;
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_tamper_stockToken() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("sig-token"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        d.stockToken = rando;
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_tamper_rawAmount() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("sig-raw"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        d.rawAmount = d.rawAmount + 1;
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_tamper_multiplier() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("sig-mult"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        d.multiplier = d.multiplier + 1;
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_tamper_priceUsdg() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("sig-price"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        d.priceUsdg = d.priceUsdg + 1;
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_tamper_usdgAmount() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("sig-usdg"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        d.usdgAmount = d.usdgAmount + 1;
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_tamper_feeBpsEach() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("sig-fee"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        d.feeBpsEach = 16;
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_tamper_deadline() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("sig-deadline"));
        (bytes memory sb, bytes memory ss, TaojiaSettlement.PermitData memory p, TaojiaSettlement.Auth3009 memory a) =
            argsFor(d, defaultNonce(d));
        d.deadline = d.deadline + 120; // still inside the 15-minute window
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    // ------------------------------------------------------------------
    // Wrong signers
    // ------------------------------------------------------------------

    function test_wrong_buyer_signer_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("wrongBuyer"));
        bytes32 dig = digestOf(d);
        bytes memory sb = sign(SELLER_PK, dig); // buyer's slot signed by the seller's key
        bytes memory ss = sign(SELLER_PK, dig);
        TaojiaSettlement.PermitData memory p = buildPermit(SELLER_PK, d.seller, d.rawAmount);
        TaojiaSettlement.Auth3009 memory a = buildAuth(BUYER_PK, d.buyer, d.usdgAmount + feeEach(d), defaultNonce(d));
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_wrong_seller_signer_reverts() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("wrongSeller"));
        bytes32 dig = digestOf(d);
        bytes memory sb = sign(BUYER_PK, dig);
        bytes memory ss = sign(RANDO_PK, dig);
        TaojiaSettlement.PermitData memory p = buildPermit(SELLER_PK, d.seller, d.rawAmount);
        TaojiaSettlement.Auth3009 memory a = buildAuth(BUYER_PK, d.buyer, d.usdgAmount + feeEach(d), defaultNonce(d));
        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, p, a);
    }

    function test_buyer_signature_not_reusable_for_other_price() public {
        TaojiaSettlement.Deal memory d = makeDeal(keccak256("priceReuse"));
        bytes memory buyerSig = signDeal(BUYER_PK, d);

        // Same dealId but a different, higher price: the old buyer signature must not validate.
        TaojiaSettlement.Deal memory d2 = makeDeal(keccak256("priceReuse"));
        d2.priceUsdg = d2.priceUsdg + 1;
        d2.usdgAmount = computeUsdg(d2.rawAmount, d2.multiplier, d2.priceUsdg);

        bytes memory ss2 = signDeal(SELLER_PK, d2);
        TaojiaSettlement.PermitData memory p = buildPermit(SELLER_PK, d2.seller, d2.rawAmount);
        TaojiaSettlement.Auth3009 memory a = buildAuth(BUYER_PK, d2.buyer, d2.usdgAmount + feeEach(d2), defaultNonce(d2));

        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d2, buyerSig, ss2, p, a);
    }

    // ------------------------------------------------------------------
    // ERC-1271 smart wallet
    // ------------------------------------------------------------------

    function test_erc1271_seller_success() public {
        MockERC1271Wallet wallet = new MockERC1271Wallet(seller);
        stock.mint(address(wallet), RAW);
        vm.prank(address(wallet));
        stock.approve(address(settlement), RAW);

        TaojiaSettlement.Deal memory d = makeDeal(keccak256("e1271-ok"));
        d.seller = address(wallet);

        bytes memory sb = signDeal(BUYER_PK, d);
        bytes memory ss = signDeal(SELLER_PK, d); // EOA owner signs; wallet validates via ERC-1271
        TaojiaSettlement.Auth3009 memory a = buildAuth(
            BUYER_PK,
            d.buyer,
            d.usdgAmount + feeEach(d),
            defaultNonce(d)
        );

        uint256 buyerStockBefore = stock.balanceOf(buyer);
        settlement.settle(d, sb, ss, emptyPermit(), a);

        assertEq(stock.balanceOf(buyer), buyerStockBefore + RAW);
        assertTrue(settlement.used(d.dealId));
    }

    function test_erc1271_seller_failure_reverts() public {
        MockERC1271Wallet wallet = new MockERC1271Wallet(seller);
        wallet.setShouldSucceed(false);
        stock.mint(address(wallet), RAW);
        vm.prank(address(wallet));
        stock.approve(address(settlement), RAW);

        TaojiaSettlement.Deal memory d = makeDeal(keccak256("e1271-bad"));
        d.seller = address(wallet);

        bytes memory sb = signDeal(BUYER_PK, d);
        bytes memory ss = signDeal(SELLER_PK, d);
        TaojiaSettlement.Auth3009 memory a = buildAuth(
            BUYER_PK,
            d.buyer,
            d.usdgAmount + feeEach(d),
            defaultNonce(d)
        );

        vm.expectRevert(TaojiaSettlement.BadSignature.selector);
        settlement.settle(d, sb, ss, emptyPermit(), a);
    }
}
