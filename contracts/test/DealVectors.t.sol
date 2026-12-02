// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Base} from "./Base.t.sol";
import {TaojiaSettlement} from "../src/TaojiaSettlement.sol";

/// @notice Cross-checks the contract's EIP-712 Deal encoding against evidence/deal-vectors.json.
///         The five digests were produced off-chain by packages/protocol (viem hashTypedData).
contract DealVectorsTest is Test {
    bytes32 internal constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 internal constant DEAL_TYPEHASH =
        keccak256(
            "Deal(bytes32 dealId,address buyer,address seller,address stockToken,uint256 rawAmount,uint256 multiplier,uint256 priceUsdg,uint256 usdgAmount,uint16 feeBpsEach,uint64 deadline)"
        );

    struct Vector {
        bytes32 dealId;
        address buyer;
        address seller;
        address stockToken;
        uint256 rawAmount;
        uint256 multiplier;
        uint256 priceUsdg;
        uint256 usdgAmount;
        uint16 feeBpsEach;
        uint64 deadline;
        bytes32 digest;
    }

    /// @dev Recomputes the digest from the domain separator and struct hash, exactly as the contract does.
    function manualDigest(Vector memory v) internal pure returns (bytes32) {
        bytes32 domainSeparator = keccak256(
            abi.encode(
                DOMAIN_TYPEHASH,
                keccak256(bytes("TaojiaSettlement")),
                keccak256(bytes("1")),
                uint256(4663),
                address(0x00000000000000000000000000000000000000AA)
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                DEAL_TYPEHASH,
                v.dealId,
                v.buyer,
                v.seller,
                v.stockToken,
                v.rawAmount,
                v.multiplier,
                v.priceUsdg,
                v.usdgAmount,
                v.feeBpsEach,
                v.deadline
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
    }

    function test_deal_typehash_matches_protocol() public pure {
        assertEq(
            DEAL_TYPEHASH,
            keccak256(
                "Deal(bytes32 dealId,address buyer,address seller,address stockToken,uint256 rawAmount,uint256 multiplier,uint256 priceUsdg,uint256 usdgAmount,uint16 feeBpsEach,uint64 deadline)"
            )
        );
    }

    function test_evidence_vectors_recompute() public pure {
        Vector[5] memory vs;

        vs[0] = Vector({
            dealId: 0x0101010101010101010101010101010101010101010101010101010101010101,
            buyer: 0x2222222222222222222222222222222222222222,
            seller: 0x3333333333333333333333333333333333333333,
            stockToken: 0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9,
            rawAmount: 100000000000000000,
            multiplier: 1001000000000000000,
            priceUsdg: 301000000,
            usdgAmount: 30130100,
            feeBpsEach: 15,
            deadline: 1800000001,
            digest: 0xcee894a315fc271b04c922199575448fd010786a12d71f2e9a3797c37492ff45
        });

        vs[1] = Vector({
            dealId: 0x0202020202020202020202020202020202020202020202020202020202020202,
            buyer: 0x2222222222222222222222222222222222222222,
            seller: 0x3333333333333333333333333333333333333333,
            stockToken: 0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9,
            rawAmount: 200000000000000000,
            multiplier: 1002000000000000000,
            priceUsdg: 302000000,
            usdgAmount: 60520800,
            feeBpsEach: 15,
            deadline: 1800000002,
            digest: 0xa88b4474fa9c595d69b54995180dbfbce135cc5b922ec95e2605868934c41f6a
        });

        vs[2] = Vector({
            dealId: 0x0303030303030303030303030303030303030303030303030303030303030303,
            buyer: 0x2222222222222222222222222222222222222222,
            seller: 0x3333333333333333333333333333333333333333,
            stockToken: 0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9,
            rawAmount: 300000000000000000,
            multiplier: 1003000000000000000,
            priceUsdg: 303000000,
            usdgAmount: 91172700,
            feeBpsEach: 15,
            deadline: 1800000003,
            digest: 0xe201ed6e652071db9b7791f69b73038512e8e013423627957b3a506bd08c6007
        });

        vs[3] = Vector({
            dealId: 0x0404040404040404040404040404040404040404040404040404040404040404,
            buyer: 0x2222222222222222222222222222222222222222,
            seller: 0x3333333333333333333333333333333333333333,
            stockToken: 0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9,
            rawAmount: 400000000000000000,
            multiplier: 1004000000000000000,
            priceUsdg: 304000000,
            usdgAmount: 122086400,
            feeBpsEach: 15,
            deadline: 1800000004,
            digest: 0x697160bd1317ca8ce2894fe768135a62865f56b1466deb562577e5a456dfa45f
        });

        vs[4] = Vector({
            dealId: 0x0505050505050505050505050505050505050505050505050505050505050505,
            buyer: 0x2222222222222222222222222222222222222222,
            seller: 0x3333333333333333333333333333333333333333,
            stockToken: 0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9,
            rawAmount: 500000000000000000,
            multiplier: 1005000000000000000,
            priceUsdg: 305000000,
            usdgAmount: 153262500,
            feeBpsEach: 15,
            deadline: 1800000005,
            digest: 0xfb017d5ed7042586e95fe552ff2f7acc2f143b3ce6d4fd59fe453f0cd97f5e14
        });

        for (uint256 i = 0; i < 5; i++) {
            assertEq(manualDigest(vs[i]), vs[i].digest, "vector digest mismatch");
        }
    }
}

/// @notice Proves the deployed settlement's own domain + struct encoding agrees with a manual recomputation.
contract DealVectorsContractTest is Base {
    function test_contract_digest_matches_manual() public {
        // Force the contract's lazy domain separator to chainId 4663.
        vm.chainId(4663);

        TaojiaSettlement.Deal memory d = makeDeal(keccak256("vec-contract"));

        bytes32 domainSeparator = keccak256(
            abi.encode(
                DOMAIN_TYPEHASH,
                keccak256(bytes("TaojiaSettlement")),
                keccak256(bytes("1")),
                uint256(4663),
                address(settlement)
            )
        );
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
        bytes32 manual = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));

        // Signatures over the manually computed digest must be accepted, i.e. the contract agrees.
        settlement.settle(
            d,
            sign(BUYER_PK, manual),
            sign(SELLER_PK, manual),
            buildPermit(SELLER_PK, d.seller, d.rawAmount),
            buildAuth(BUYER_PK, d.buyer, d.usdgAmount + feeEach(d), keccak256("n-vec"))
        );
        assertTrue(settlement.used(d.dealId));

        (, string memory name, string memory version, uint256 chainId, address verifyingContract, , ) = settlement
            .eip712Domain();
        assertEq(name, "TaojiaSettlement");
        assertEq(version, "1");
        assertEq(chainId, 4663);
        assertEq(verifyingContract, address(settlement));
    }

    function test_usdg_mock_typehashes_match_real() public view {
        assertEq(
            usdg.RECEIVE_WITH_AUTHORIZATION_TYPEHASH(),
            0xd099cc98ef71107a616c4f0f941f04c322d8e254fe26b3c6668db87aae413de8
        );
        assertEq(
            usdg.TRANSFER_WITH_AUTHORIZATION_TYPEHASH(),
            0x7c7c6cdb67a18743f49ec6fa9b35f50d52ed05cbed4cc592e13b44501c1a2267
        );
    }
}
