// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {TaojiaSettlement} from "../src/TaojiaSettlement.sol";
import {MockStockToken} from "../src/mocks/MockStockToken.sol";
import {MockUSDG} from "../src/mocks/MockUSDG.sol";

/// @notice Shared fixture + EIP-712 helpers for the TaojiaSettlement tests.
abstract contract Base is Test {
    uint256 internal constant BUYER_PK = 0xB0B;
    uint256 internal constant SELLER_PK = 0x5E11E2;
    uint256 internal constant ADMIN_PK = 0xAD11;
    uint256 internal constant RANDO_PK = 0xDEAD;

    uint256 internal constant MULT = 1.0011e18;
    uint256 internal constant PRICE = 301e6; // USDG per base share (6 decimals)
    uint256 internal constant RAW = 1e18; // 1 raw token

    address internal admin;
    address internal buyer;
    address internal seller;
    address internal rando;
    address internal treasury;

    MockStockToken internal stock;
    MockUSDG internal usdg;
    TaojiaSettlement internal settlement;

    bytes32 internal constant DEAL_TYPEHASH =
        keccak256(
            "Deal(bytes32 dealId,address buyer,address seller,address stockToken,uint256 rawAmount,uint256 multiplier,uint256 priceUsdg,uint256 usdgAmount,uint16 feeBpsEach,uint64 deadline)"
        );
    bytes32 internal constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 internal constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");

    function setUp() public virtual {
        admin = vm.addr(ADMIN_PK);
        buyer = vm.addr(BUYER_PK);
        seller = vm.addr(SELLER_PK);
        rando = vm.addr(RANDO_PK);
        treasury = makeAddr("treasury");

        usdg = new MockUSDG();
        stock = new MockStockToken("Apple - Robinhood Token", "AAPL", MULT);

        address impl = address(new TaojiaSettlement());
        address proxy = address(
            new ERC1967Proxy(
                impl, abi.encodeCall(TaojiaSettlement.initialize, (treasury, admin, address(usdg), new address[](0)))
            )
        );
        settlement = TaojiaSettlement(proxy);

        vm.prank(admin);
        settlement.setTokenAllowed(address(stock), true);

        usdg.mint(buyer, 1_000_000e6);
        stock.mint(seller, 1_000_000e18);
    }

    // ------------------------------------------------------------------
    // Deal construction
    // ------------------------------------------------------------------

    function computeUsdg(uint256 raw, uint256 mult, uint256 price) internal pure returns (uint256) {
        return (raw * mult * price) / 1e36;
    }

    function makeDeal(bytes32 dealId) internal view returns (TaojiaSettlement.Deal memory d) {
        d.dealId = dealId;
        d.buyer = buyer;
        d.seller = seller;
        d.stockToken = address(stock);
        d.rawAmount = RAW;
        d.multiplier = MULT;
        d.priceUsdg = PRICE;
        d.usdgAmount = computeUsdg(RAW, MULT, PRICE);
        d.feeBpsEach = 15;
        d.deadline = uint64(block.timestamp + 600);
    }

    function feeEach(TaojiaSettlement.Deal memory d) internal pure returns (uint256) {
        return (d.usdgAmount * d.feeBpsEach) / 10_000;
    }

    // ------------------------------------------------------------------
    // EIP-712 / signing helpers
    // ------------------------------------------------------------------

    function domainSeparator() internal view returns (bytes32) {
        (, string memory name, string memory version, uint256 chainId, , , ) = settlement.eip712Domain();
        return
            keccak256(
                abi.encode(
                    DOMAIN_TYPEHASH,
                    keccak256(bytes(name)),
                    keccak256(bytes(version)),
                    chainId,
                    address(settlement)
                )
            );
    }

    function digestOf(TaojiaSettlement.Deal memory d) internal view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                DEAL_TYPEHASH,
                d.dealId,
                d.buyer,
                d.seller,
                d.stockToken,
                d.rawAmount,
                d.multiplier,
                d.priceUsdg,
                d.usdgAmount,
                d.feeBpsEach,
                d.deadline
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
    }

    function sign(uint256 pk, bytes32 digest) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function signDeal(uint256 pk, TaojiaSettlement.Deal memory d) internal view returns (bytes memory) {
        return sign(pk, digestOf(d));
    }

    function buildAuth(uint256 pk, address from, uint256 value, bytes32 nonce)
        internal
        view
        returns (TaojiaSettlement.Auth3009 memory a)
    {
        a.validAfter = 0;
        a.validBefore = block.timestamp + 600;
        a.nonce = nonce;
        bytes32 structHash = keccak256(
            abi.encode(
                usdg.RECEIVE_WITH_AUTHORIZATION_TYPEHASH(),
                from,
                address(settlement),
                value,
                a.validAfter,
                a.validBefore,
                nonce
            )
        );
        bytes32 dig = keccak256(abi.encodePacked("\x19\x01", usdg.DOMAIN_SEPARATOR(), structHash));
        (a.v, a.r, a.s) = vm.sign(pk, dig);
    }

    function buildPermit(uint256 pk, address owner, uint256 value)
        internal
        view
        returns (TaojiaSettlement.PermitData memory p)
    {
        p.deadline = block.timestamp + 600;
        uint256 nonce = stock.nonces(owner);
        bytes32 structHash = keccak256(
            abi.encode(PERMIT_TYPEHASH, owner, address(settlement), value, nonce, p.deadline)
        );
        bytes32 dig = keccak256(abi.encodePacked("\x19\x01", stock.DOMAIN_SEPARATOR(), structHash));
        (p.v, p.r, p.s) = vm.sign(pk, dig);
    }

    function emptyPermit() internal pure returns (TaojiaSettlement.PermitData memory p) {
        return TaojiaSettlement.PermitData({deadline: 0, v: 0, r: bytes32(0), s: bytes32(0)});
    }

    /// @notice Precomputes all settle() arguments for a default-signer deal, so tests can arm
    ///         `vm.expectRevert` immediately before the single external `settlement.settle(...)` call.
    function argsFor(TaojiaSettlement.Deal memory d, bytes32 authNonce)
        internal
        view
        returns (
            bytes memory sigBuyer_,
            bytes memory sigSeller_,
            TaojiaSettlement.PermitData memory permit_,
            TaojiaSettlement.Auth3009 memory auth_
        )
    {
        bytes32 dig = digestOf(d);
        sigBuyer_ = sign(BUYER_PK, dig);
        sigSeller_ = sign(SELLER_PK, dig);
        permit_ = buildPermit(SELLER_PK, d.seller, d.rawAmount);
        auth_ = buildAuth(BUYER_PK, d.buyer, d.usdgAmount + feeEach(d), authNonce);
    }

    function defaultNonce(TaojiaSettlement.Deal memory d) internal pure returns (bytes32) {
        return keccak256(abi.encode("auth", d.dealId));
    }

    // ------------------------------------------------------------------
    // Settle convenience
    // ------------------------------------------------------------------

    function settleDeal(TaojiaSettlement.Deal memory d) internal {
        _settle(d, signDeal(BUYER_PK, d), signDeal(SELLER_PK, d), buildPermit(SELLER_PK, d.seller, d.rawAmount), buildAuth(BUYER_PK, d.buyer, d.usdgAmount + feeEach(d), keccak256(abi.encode("auth", d.dealId))));
    }

    function settleDealWith(
        TaojiaSettlement.Deal memory d,
        bytes memory sigBuyer,
        bytes memory sigSeller,
        TaojiaSettlement.PermitData memory p,
        TaojiaSettlement.Auth3009 memory a
    ) internal {
        _settle(d, sigBuyer, sigSeller, p, a);
    }

    function _settle(
        TaojiaSettlement.Deal memory d,
        bytes memory sigBuyer,
        bytes memory sigSeller,
        TaojiaSettlement.PermitData memory p,
        TaojiaSettlement.Auth3009 memory a
    ) internal {
        settlement.settle(d, sigBuyer, sigSeller, p, a);
    }
}
