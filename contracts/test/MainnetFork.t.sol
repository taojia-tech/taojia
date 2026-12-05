// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {TaojiaSettlement} from "../src/TaojiaSettlement.sol";

interface IRealToken {
    function name() external view returns (string memory);
    function nonces(address) external view returns (uint256);
    function balanceOf(address) external view returns (uint256);
    function uiMultiplier() external view returns (uint256);
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}

/// @notice Settles against the REAL USDG and Stock Tokens on a fork of Robinhood Chain (4663):
///         real EIP-2612 permit and real EIP-3009 authorization. No gas, no keys.
/// @dev Skipped unless TAOJIA_FORK_RPC is set:
///      TAOJIA_FORK_RPC=https://robinhood.drpc.org forge test --match-contract MainnetFork -vv
///      Optional TAOJIA_FORK_BLOCK pins the block (needs an RPC that serves recent history).
contract MainnetForkTest is Test {
    address internal constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    bytes32 internal constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");
    bytes32 internal constant RECEIVE_TYPEHASH = keccak256(
        "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );
    uint256 internal constant BUYER_PK = uint256(keccak256("taojia.fork.buyer"));
    uint256 internal constant SELLER_PK = uint256(keccak256("taojia.fork.seller"));
    uint256 internal constant PRICE = 300e6;

    function test_fork_settles_every_launch_token() public {
        string memory rpc = vm.envOr("TAOJIA_FORK_RPC", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        // Pinning a block lets Foundry cache state, so retries on a flaky RPC make progress.
        uint256 pinned = vm.envOr("TAOJIA_FORK_BLOCK", uint256(0));
        if (pinned == 0) vm.createSelectFork(rpc);
        else vm.createSelectFork(rpc, pinned);
        assertEq(block.chainid, 4663);

        address[] memory tokens = _launchTokens();
        address treasury = makeAddr("taojia.fork.treasury");
        TaojiaSettlement s = TaojiaSettlement(
            address(
                new ERC1967Proxy(
                    address(new TaojiaSettlement()),
                    abi.encodeCall(TaojiaSettlement.initialize, (treasury, makeAddr("safe"), USDG, tokens))
                )
            )
        );

        deal(USDG, vm.addr(BUYER_PK), 100_000e6);

        for (uint256 i; i < tokens.length; i++) {
            _settleOne(s, IRealToken(tokens[i]), i, treasury);
        }
    }

    function _settleOne(TaojiaSettlement s, IRealToken token, uint256 i, address treasury) internal {
        TaojiaSettlement.Deal memory d = _deal(token, i);
        deal(address(token), d.seller, d.rawAmount);
        uint256 fee = (d.usdgAmount * 15) / 10_000;
        uint256 sellerBefore = IRealToken(USDG).balanceOf(d.seller);
        uint256 buyerStockBefore = token.balanceOf(d.buyer);
        uint256 treasuryBefore = IRealToken(USDG).balanceOf(treasury);

        _send(s, d, _permit(s, token, d), _auth(s, d, d.usdgAmount + fee), token.name());

        assertEq(token.balanceOf(d.buyer) - buyerStockBefore, d.rawAmount);
        assertEq(IRealToken(USDG).balanceOf(d.seller) - sellerBefore, d.usdgAmount - fee);
        assertEq(IRealToken(USDG).balanceOf(treasury) - treasuryBefore, fee * 2);
        assertEq(token.balanceOf(address(s)), 0);
        assertEq(IRealToken(USDG).balanceOf(address(s)), 0);
    }

    function _send(
        TaojiaSettlement s,
        TaojiaSettlement.Deal memory d,
        TaojiaSettlement.PermitData memory p,
        TaojiaSettlement.Auth3009 memory a,
        string memory label
    ) internal {
        bytes32 digest = _dealDigest(s, d);
        bytes memory sigBuyer = _sig(BUYER_PK, digest);
        bytes memory sigSeller = _sig(SELLER_PK, digest);
        uint256 gasBefore = gasleft();
        s.settle(d, sigBuyer, sigSeller, p, a);
        console2.log(label, "settle gas", gasBefore - gasleft());
    }

    function _deal(IRealToken token, uint256 i) internal view returns (TaojiaSettlement.Deal memory d) {
        d.dealId = keccak256(abi.encode("taojia.fork", i));
        d.buyer = vm.addr(BUYER_PK);
        d.seller = vm.addr(SELLER_PK);
        d.stockToken = address(token);
        d.rawAmount = 1e18;
        d.multiplier = token.uiMultiplier();
        d.priceUsdg = PRICE;
        d.usdgAmount = (d.multiplier * PRICE) / 1e18;
        d.feeBpsEach = 15;
        d.deadline = uint64(block.timestamp + 600);
    }

    function _permit(TaojiaSettlement s, IRealToken token, TaojiaSettlement.Deal memory d)
        internal
        view
        returns (TaojiaSettlement.PermitData memory p)
    {
        p.deadline = d.deadline;
        bytes32 structHash = keccak256(
            abi.encode(PERMIT_TYPEHASH, d.seller, address(s), d.rawAmount, token.nonces(d.seller), p.deadline)
        );
        (p.v, p.r, p.s) = vm.sign(SELLER_PK, _typed(token.DOMAIN_SEPARATOR(), structHash));
    }

    function _auth(TaojiaSettlement s, TaojiaSettlement.Deal memory d, uint256 total)
        internal
        view
        returns (TaojiaSettlement.Auth3009 memory a)
    {
        a.validBefore = d.deadline;
        a.nonce = d.dealId;
        bytes32 structHash =
            keccak256(abi.encode(RECEIVE_TYPEHASH, d.buyer, address(s), total, uint256(0), a.validBefore, a.nonce));
        (a.v, a.r, a.s) = vm.sign(BUYER_PK, _typed(IRealToken(USDG).DOMAIN_SEPARATOR(), structHash));
    }

    function _dealDigest(TaojiaSettlement s, TaojiaSettlement.Deal memory d) internal view returns (bytes32) {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("TaojiaSettlement"),
                keccak256("1"),
                block.chainid,
                address(s)
            )
        );
        return _typed(domain, keccak256(abi.encode(s.DEAL_TYPEHASH(), d)));
    }

    function _typed(bytes32 domain, bytes32 structHash) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domain, structHash));
    }

    function _sig(uint256 pk, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _launchTokens() internal pure returns (address[] memory t) {
        t = new address[](11);
        t[0] = 0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9; // AAPL
        t[1] = 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC; // NVDA
        t[2] = 0x322F0929c4625eD5bAd873c95208D54E1c003b2d; // TSLA
        t[3] = 0x117cc2133c37B721F49dE2A7a74833232B3B4C0C; // SPY
        t[4] = 0xD5f3879160bc7c32ebb4dC785F8a4F505888de68; // QQQ
        t[5] = 0xe93237C50D904957Cf27E7B1133b510C669c2e74; // MSFT
        t[6] = 0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3; // GOOGL
        t[7] = 0x12f190a9F9d7D37a250758b26824B97CE941bF54; // AMZN
        t[8] = 0xc0D6457C16Cc70d6790Dd43521C899C87ce02f35; // META
        t[9] = 0x4a0E65A3EcceC6dBe60AE065F2e7bb85Fae35eEa; // SPCX
        t[10] = 0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373; // ANT
    }
}
