// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TaojiaSettlement} from "../src/TaojiaSettlement.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

/// @dev Minimal cheatcode surface (same approach as the BELL repo: no forge-std dependency).
interface VmDeploy {
    function startBroadcast(uint256 privateKey) external;
    function stopBroadcast() external;
    function envUint(string calldata name) external view returns (uint256);
    function envAddress(string calldata name) external view returns (address);
    function envOr(string calldata name, uint256 defaultValue) external view returns (uint256);
    function envOr(string calldata name, address defaultValue) external view returns (address);
    function envOr(string calldata name, string calldata defaultValue) external view returns (string memory);
    function envString(string calldata name) external view returns (string memory);
    function addr(uint256 privateKey) external view returns (address);
    function writeFile(string calldata path, string calldata data) external;
    function toString(uint256 value) external pure returns (string memory);
}

/// @notice Taojia deployment for Robinhood Chain: testnet (46630) and mainnet (4663).
/// @dev Env-driven and fail-closed. Deploys the TaojiaSettlement implementation plus an
/// ERC1967 proxy, calls initialize(treasury, admin, usdg), and (only when the admin is the
/// deployer, i.e. testnet) allow-lists the Stock Tokens in the same broadcast. Writes a
/// manifest to TAOJIA_MANIFEST_PATH (default evidence/deploy/settlement.json).
///
/// Simulate testnet:  forge script contracts/script/DeployTaojiaSettlement.s.sol --rpc-url $RH_TESTNET_RPC_PRIMARY -vvv
/// Broadcast mainnet: forge script contracts/script/DeployTaojiaSettlement.s.sol --rpc-url $RH_MAINNET_RPC_PRIMARY --broadcast
contract DeployTaojiaSettlement {
    VmDeploy private constant vm = VmDeploy(address(uint160(uint256(keccak256("hevm cheat code")))));

    uint256 internal constant MAINNET_CHAIN_ID = 4663;
    uint256 internal constant TESTNET_CHAIN_ID = 46630;

    function run() external {
        require(block.chainid == MAINNET_CHAIN_ID || block.chainid == TESTNET_CHAIN_ID, "wrong chain: expected 4663 or 46630");
        bool isMainnet = block.chainid == MAINNET_CHAIN_ID;

        uint256 pk = _deployerKey(isMainnet);
        address deployer = vm.addr(pk);

        address treasury = vm.envAddress("TAOJIA_TREASURY");
        address usdg = vm.envAddress("TAOJIA_USDG");
        address admin = vm.envOr("TAOJIA_ADMIN_SAFE", deployer);

        require(treasury != address(0), "TAOJIA_TREASURY required");
        require(usdg != address(0), "TAOJIA_USDG required");
        require(admin != address(0), "admin required");
        require(admin != treasury, "admin and treasury must differ");
        if (isMainnet) {
            require(admin != deployer, "mainnet admin must be the Safe (set TAOJIA_ADMIN_SAFE)");
        }

        uint256 allowedCount = 0;

        vm.startBroadcast(pk);
        TaojiaSettlement impl = new TaojiaSettlement();
        ERC1967Proxy proxy = new ERC1967Proxy(address(impl), abi.encodeCall(TaojiaSettlement.initialize, (treasury, admin, usdg)));
        TaojiaSettlement settlement = TaojiaSettlement(address(proxy));

        // Only the admin can allow-list. When the deployer is the admin (testnet), do it now.
        if (admin == deployer) {
            address[] memory tokens = _parseAddresses(vm.envOr("TAOJIA_ALLOWED_TOKENS", string("")));
            for (uint256 i = 0; i < tokens.length; i++) {
                settlement.setTokenAllowed(tokens[i], true);
            }
            allowedCount = tokens.length;
        }
        vm.stopBroadcast();

        _writeManifest(deployer, admin, treasury, usdg, address(impl), address(proxy), allowedCount);
    }

    function _writeManifest(
        address deployer,
        address admin,
        address treasury,
        address usdg,
        address impl,
        address proxy,
        uint256 allowedCount
    ) internal {
        string memory manifest = string.concat(
            '{"chainId":',
            vm.toString(block.chainid),
            ',"deployer":"',
            _hex(deployer),
            '","admin":"',
            _hex(admin),
            '","treasury":"',
            _hex(treasury),
            '","usdg":"',
            _hex(usdg),
            '","implementation":"',
            _hex(impl),
            '","proxy":"',
            _hex(proxy),
            '","allowedTokens":',
            vm.toString(allowedCount),
            ',"adminIsDeployer":',
            admin == deployer ? "true" : "false",
            "}"
        );
        string memory path = vm.envOr("TAOJIA_MANIFEST_PATH", string("evidence/deploy/settlement.json"));
        vm.writeFile(path, manifest);
    }

    function _deployerKey(bool isMainnet) internal view returns (uint256 pk) {
        pk = isMainnet
            ? vm.envOr("RH_MAINNET_DEPLOYER_PRIVATE_KEY", vm.envOr("DEPLOYER_PRIVATE_KEY", uint256(0)))
            : vm.envOr("RH_TESTNET_DEPLOYER_PRIVATE_KEY", vm.envOr("DEPLOYER_PRIVATE_KEY", uint256(0)));
        require(pk != 0, "missing deployer key (DEPLOYER_PRIVATE_KEY / RH_*_DEPLOYER_PRIVATE_KEY)");
    }

    function _parseAddresses(string memory csv) internal pure returns (address[] memory out) {
        bytes memory b = bytes(csv);
        address[] memory tmp = new address[](b.length);
        uint256 n;
        uint256 start;
        for (uint256 i = 0; i <= b.length; i++) {
            if (i == b.length || b[i] == 0x2c) {
                if (i > start) {
                    tmp[n++] = _parseAddress(b, start, i);
                }
                start = i + 1;
            }
        }
        out = new address[](n);
        for (uint256 j; j < n; j++) out[j] = tmp[j];
    }

    function _parseAddress(bytes memory b, uint256 start, uint256 end) internal pure returns (address a) {
        require(end - start == 42, "bad address length");
        require(b[start] == 0x30 && (b[start + 1] == 0x78 || b[start + 1] == 0x58), "missing 0x prefix");
        uint256 val;
        for (uint256 i = start + 2; i < end; i++) {
            val = (val << 4) | _hexVal(uint8(b[i]));
        }
        a = address(uint160(val));
    }

    function _hexVal(uint8 c) internal pure returns (uint256) {
        if (c >= 48 && c <= 57) return c - 48;
        if (c >= 97 && c <= 102) return c - 87;
        if (c >= 65 && c <= 70) return c - 55;
        revert("bad hex digit");
    }

    function _hex(address a) internal pure returns (string memory) {
        bytes memory alphabet = "0123456789abcdef";
        bytes20 data = bytes20(a);
        bytes memory out = new bytes(42);
        out[0] = 0x30;
        out[1] = 0x78;
        for (uint256 i; i < 20; i++) {
            out[2 + i * 2] = alphabet[uint8(data[i] >> 4)];
            out[3 + i * 2] = alphabet[uint8(data[i] & 0x0f)];
        }
        return string(out);
    }
}