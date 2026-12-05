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

/// @notice Taojia TESTNET deployment (chain 46630).
/// Testnet has no Stock Tokens or USDG, so this deploys:
///   - MockUSDG (6 decimals)
///   - one MockStockToken per v1 ticker (11 tickers)
///   - the TaojiaSettlement implementation + ERC1967 proxy (admin = deployer)
/// and allow-lists every mock, then mints test balances (USDG + all stocks) to the
/// deployer AND to the testnet house wallet (TAOJIA_TESTNET_HOUSE) so both sides can trade.
contract DeployTaojiaTestnet {
    VmTestnet private constant vm = VmTestnet(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 internal constant TESTNET_CHAIN_ID = 46630;
    uint256 internal constant ELYSIUM_CHAIN_ID = 99801;

    uint256 internal constant USDG_MINT = 100_000 * 1e6;
    uint256 internal constant STOCK_MINT = 1_000 * 1e18;

    function run() external {
        require(block.chainid == TESTNET_CHAIN_ID || block.chainid == ELYSIUM_CHAIN_ID, "testnet 46630 or elysium 99801 only");
        uint256 pk = vm.envOr("RH_TESTNET_DEPLOYER_PRIVATE_KEY", vm.envOr("DEPLOYER_PRIVATE_KEY", uint256(0)));
        require(pk != 0, "missing testnet deployer key");
        address deployer = vm.addr(pk);
        address treasury = vm.envOr("TAOJIA_TESTNET_TREASURY", deployer);
        address house = vm.envOr("TAOJIA_TESTNET_HOUSE", address(0));

        string[] memory tickers = _tickers();

        vm.startBroadcast(pk);
        MockUSDG usdg = new MockUSDG();
        TaojiaSettlement impl = new TaojiaSettlement();
        ERC1967Proxy proxy = new ERC1967Proxy(address(impl), abi.encodeCall(TaojiaSettlement.initialize, (treasury, deployer, address(usdg), new address[](0))));
        TaojiaSettlement settlement = TaojiaSettlement(address(proxy));

        address[] memory tokens = _deployStocks(settlement, tickers, deployer, house);

        usdg.mint(deployer, USDG_MINT);
        if (house != address(0)) usdg.mint(house, USDG_MINT);
        vm.stopBroadcast();

        _writeManifest(deployer, treasury, address(usdg), address(impl), address(proxy), tickers, tokens);
    }

    function _deployStocks(
        TaojiaSettlement settlement,
        string[] memory tickers,
        address deployer,
        address house
    ) internal returns (address[] memory tokens) {
        tokens = new address[](tickers.length);
        for (uint256 i; i < tickers.length; i++) {
            MockStockToken token = new MockStockToken(
                string.concat(tickers[i], " (Taojia test)"),
                string.concat("t", tickers[i]),
                1e18
            );
            settlement.setTokenAllowed(address(token), true);
            token.mint(deployer, STOCK_MINT);
            if (house != address(0)) token.mint(house, STOCK_MINT);
            tokens[i] = address(token);
        }
    }

    function _tickers() internal pure returns (string[] memory t) {
        t = new string[](11);
        t[0] = "AAPL";
        t[1] = "NVDA";
        t[2] = "TSLA";
        t[3] = "SPY";
        t[4] = "QQQ";
        t[5] = "MSFT";
        t[6] = "GOOGL";
        t[7] = "AMZN";
        t[8] = "META";
        t[9] = "SPCX";
        t[10] = "ANT";
    }

    function _writeManifest(
        address deployer,
        address treasury,
        address usdg,
        address impl,
        address proxy,
        string[] memory tickers,
        address[] memory tokens
    ) internal {
        string memory stocks = "";
        for (uint256 i; i < tokens.length; i++) {
            stocks = string.concat(stocks, i == 0 ? "" : ",", '"', tickers[i], '":"', _hex(tokens[i]), '"');
        }
        string memory manifest = string.concat(
            '{"chainId":',
            vm.toString(block.chainid),
            ',"kind":"testnet-mock","deployer":"',
            _hex(deployer),
            '","admin":"',
            _hex(deployer),
            '","treasury":"',
            _hex(treasury),
            '","usdgMock":"',
            _hex(usdg),
            '","implementation":"',
            _hex(impl),
            '","proxy":"',
            _hex(proxy),
            '","stockMocks":{',
            stocks,
            "}}"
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