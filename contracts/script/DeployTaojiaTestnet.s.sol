// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TaojiaSettlement} from "../src/TaojiaSettlement.sol";
import {MockUSDG} from "../src/mocks/MockUSDG.sol";
import {MockStockToken} from "../src/mocks/MockStockToken.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

interface VmTestnet {
    function startBroadcast(uint256 privateKey) external;
    function stopBroadcast() external;
    function envUint(string calldata name) external view returns (uint256);
    function envOr(string calldata name, uint256 defaultValue) external view returns (uint256);
    function envOr(string calldata name, address defaultValue) external view returns (address);
    function envOr(string calldata name, string calldata defaultValue) external view returns (string memory);
    function addr(uint256 privateKey) external view returns (address);
    function writeFile(string calldata path, string calldata data) external;
    function toString(uint256 value) external pure returns (string memory);
}

/// @notice Taojia TESTNET deployment (chain 46630). There are no Stock Tokens or USDG on
/// testnet, so this deploys MockUSDG + MockStockToken, then the TaojiaSettlement proxy with
/// the deployer as admin (so it can allow-list in the same broadcast) and mints test funds.
contract DeployTaojiaTestnet {
    VmTestnet private constant vm = VmTestnet(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 internal constant TESTNET_CHAIN_ID = 46630;

    function run() external {
        require(block.chainid == TESTNET_CHAIN_ID, "testnet 46630 only");
        uint256 pk = vm.envOr("RH_TESTNET_DEPLOYER_PRIVATE_KEY", vm.envOr("DEPLOYER_PRIVATE_KEY", uint256(0)));
        require(pk != 0, "missing testnet deployer key");
        address deployer = vm.addr(pk);
        address treasury = vm.envOr("TAOJIA_TESTNET_TREASURY", deployer);

        vm.startBroadcast(pk);
        MockUSDG usdg = new MockUSDG();
        MockStockToken stock = new MockStockToken("Apple (Taojia test)", "tAAPL", 1e18);
        TaojiaSettlement impl = new TaojiaSettlement();
        ERC1967Proxy proxy = new ERC1967Proxy(address(impl), abi.encodeCall(TaojiaSettlement.initialize, (treasury, deployer, address(usdg))));
        TaojiaSettlement settlement = TaojiaSettlement(address(proxy));
        settlement.setTokenAllowed(address(stock), true);
        usdg.mint(deployer, 100_000 * 1e6);
        stock.mint(deployer, 1_000 * 1e18);
        vm.stopBroadcast();

        _writeManifest(deployer, treasury, address(usdg), address(stock), address(impl), address(proxy));
    }

    function _writeManifest(
        address deployer,
        address treasury,
        address usdg,
        address stock,
        address impl,
        address proxy
    ) internal {
        string memory manifest = string.concat(
            '{"chainId":',
            vm.toString(block.chainid),
            ',"kind":"testnet-mock",',
            '"deployer":"',
            _hex(deployer),
            '","admin":"',
            _hex(deployer),
            '","treasury":"',
            _hex(treasury),
            '","usdgMock":"',
            _hex(usdg),
            '","stockMock":"',
            _hex(stock),
            '","implementation":"',
            _hex(impl),
            '","proxy":"',
            _hex(proxy),
            '"}'
        );
        string memory path = vm.envOr("TAOJIA_MANIFEST_PATH", string("evidence/deploy/settlement.json"));
        vm.writeFile(path, manifest);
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