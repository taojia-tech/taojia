// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {EIP712Upgradeable} from "@openzeppelin/contracts-upgradeable/utils/cryptography/EIP712Upgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {IERC8056} from "./interfaces/IERC8056.sol";
import {IUSDG3009} from "./interfaces/IUSDG3009.sol";
import {IERC20Permit} from "./interfaces/IERC20Permit.sol";

/// @title TaojiaSettlement
/// @notice Atomic, non-custodial USDG <-> Robinhood Chain Stock Token settlement for Taojia OTC deals.
/// @dev UUPS upgradeable (ERC-1967). The contract never holds funds between transactions: every settle()
///      must leave its USDG balance at 0 and its Stock Token balance unchanged, otherwise it reverts.
///      Addresses and numbers mirror config/chain.json and config/policy.json.
contract TaojiaSettlement is Initializable, UUPSUpgradeable, EIP712Upgradeable, ReentrancyGuardUpgradeable {
    using SafeERC20 for IERC20;

    // ---------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------

    /// @notice The agreed deal, signed EIP-712 by both parties. Field order matches the typehash.
    struct Deal {
        bytes32 dealId; // unique 32-byte nonce, also the replay guard key
        address buyer; // pays USDG, receives Stock Token
        address seller; // pays Stock Token, receives USDG
        address stockToken; // must be allowlisted
        uint256 rawAmount; // raw token units (18 decimals)
        uint256 multiplier; // agreed uiMultiplier (1e18 scale)
        uint256 priceUsdg; // USDG per base share (6 decimals)
        uint256 usdgAmount; // total USDG consideration (6 decimals)
        uint16 feeBpsEach; // per-side fee in bps (15 = 0.15%)
        uint64 deadline; // unix seconds; at most 15 minutes ahead
    }

    /// @notice Seller's EIP-2612 permit arguments for the Stock Token allowance.
    struct PermitData {
        uint256 deadline;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    /// @notice Buyer's EIP-3009 receiveWithAuthorization arguments for USDG.
    struct Auth3009 {
        uint256 validAfter;
        uint256 validBefore;
        bytes32 nonce;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    // ---------------------------------------------------------------------
    // Constants
    // ---------------------------------------------------------------------

    /// @dev Must match packages/protocol/src/deal.mjs DEAL_TYPEHASH_STRING exactly.
    bytes32 public constant DEAL_TYPEHASH =
        keccak256(
            "Deal(bytes32 dealId,address buyer,address seller,address stockToken,uint256 rawAmount,uint256 multiplier,uint256 priceUsdg,uint256 usdgAmount,uint16 feeBpsEach,uint64 deadline)"
        );

    /// @notice Beta per-deal cap, 1,000 USDG (6 decimals).
    uint256 public constant maxDealUsdg = 1_000_000_000;

    /// @notice Initial implementation fee cap, 0.50% per side. An upgrade may change it.
    uint16 public constant MAX_FEE_BPS = 50;

    /// @notice Maximum time a deal deadline may be ahead of the current block, in seconds.
    uint64 public constant DEADLINE = 900;

    /// @dev WAD * WAD, for raw(1e18) * multiplier(1e18) * price(1e6) -> usdg(1e6) flooring.
    uint256 private constant WAD_SQUARED = 1e36;

    // ---------------------------------------------------------------------
    // Storage
    // ---------------------------------------------------------------------

    /// @notice dealId -> consumed (settled or cancelled). Set before any external call.
    mapping(bytes32 => bool) public used;

    /// @notice Address whitelist for Stock Tokens (never by symbol).
    mapping(address => bool) public allowedToken;

    /// @notice Fee recipient.
    address public treasury;

    /// @notice Admin (Safe 2-of-3): pause, allowlist, treasury, upgrades.
    address public admin;

    /// @notice USDG token address (6 decimals, EIP-3009).
    address public usdg;

    /// @notice When true, new settlements are rejected; cancel still works.
    bool public paused;

    // ---------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------

    event Settled(
        bytes32 indexed dealId,
        address indexed buyer,
        address indexed seller,
        address stockToken,
        uint256 rawAmount,
        uint256 usdgAmount,
        uint256 feeTotal
    );
    event Cancelled(bytes32 indexed dealId, address indexed by);
    event Paused(bool p);
    event TokenAllowed(address indexed token, bool ok);
    event TreasuryChanged(address indexed treasury);

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error Expired();
    error DeadlineTooFar();
    error DealUsed();
    error BadSignature();
    error TokenNotAllowed();
    error TokenPaused();
    error MultiplierChanged();
    error AmountMismatch();
    error OverCap();
    error FeeTooHigh();
    error NonZeroResidual();
    error NotAuthorized();
    error IsPaused();
    error ZeroAddress();

    // ---------------------------------------------------------------------
    // Modifiers
    // ---------------------------------------------------------------------

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAuthorized();
        _;
    }

    // ---------------------------------------------------------------------
    // Init / upgrade
    // ---------------------------------------------------------------------

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /// @notice Initialize the proxy and allow-list the launch tokens in the same transaction, so a Safe admin
    ///         needs no follow-up action before the first settlement.
    /// @dev Domain: name "TaojiaSettlement", version "1", current chainId, verifyingContract = proxy.
    function initialize(address treasury_, address admin_, address usdg_, address[] calldata tokens_)
        external
        initializer
    {
        if (treasury_ == address(0) || admin_ == address(0) || usdg_ == address(0)) revert ZeroAddress();
        __EIP712_init("TaojiaSettlement", "1");
        __ReentrancyGuard_init();
        __UUPSUpgradeable_init();
        treasury = treasury_;
        admin = admin_;
        usdg = usdg_;
        for (uint256 i; i < tokens_.length; ++i) {
            _setTokenAllowed(tokens_[i], true);
        }
    }

    /// @inheritdoc UUPSUpgradeable
    function _authorizeUpgrade(address) internal override onlyAdmin {}

    // ---------------------------------------------------------------------
    // Public getters required by the protocol ABI
    // ---------------------------------------------------------------------

    /// @notice Initial per-side fee cap. Kept as a named getter for the protocol ABI.
    function maxFeeBps() external pure returns (uint16) {
        return MAX_FEE_BPS;
    }

    // ---------------------------------------------------------------------
    // Settlement
    // ---------------------------------------------------------------------

    /// @notice Settle a signed deal. Callable by anyone (in practice the human party sends it and pays gas).
    /// @param d The deal, signed by both parties.
    /// @param sigBuyer EIP-712 signature (EOA or ERC-1271) of `d` by d.buyer.
    /// @param sigSeller EIP-712 signature (EOA or ERC-1271) of `d` by d.seller.
    /// @param p Seller's EIP-2612 permit for the Stock Token; skipped when allowance is already sufficient.
    /// @param a Buyer's EIP-3009 authorization for USDG; payee must be this contract.
    function settle(
        Deal calldata d,
        bytes calldata sigBuyer,
        bytes calldata sigSeller,
        PermitData calldata p,
        Auth3009 calldata a
    ) external nonReentrant {
        _validateAndConsume(d, sigBuyer, sigSeller);
        _executeTransfers(d, p, a);
    }

    /// @dev Checks 1-8 in the specified order; consumes the dealId before any external call.
    function _validateAndConsume(Deal calldata d, bytes calldata sigBuyer, bytes calldata sigSeller) internal {
        // 1. Global pause and replay guard.
        if (paused) revert IsPaused();
        if (used[d.dealId]) revert DealUsed();

        // 2. Deadline window: not expired and not more than 15 minutes ahead.
        if (block.timestamp > d.deadline) revert Expired();
        if (d.deadline > block.timestamp + DEADLINE) revert DeadlineTooFar();

        // 3. Both EIP-712 signatures (EOA + ERC-1271).
        bytes32 digest = _hashTypedDataV4(_hashDeal(d));
        if (!SignatureChecker.isValidSignatureNow(d.buyer, digest, sigBuyer)) revert BadSignature();
        if (!SignatureChecker.isValidSignatureNow(d.seller, digest, sigSeller)) revert BadSignature();

        // 4. Stock Token allowlist.
        if (!allowedToken[d.stockToken]) revert TokenNotAllowed();

        // 5. Token health: not paused, agreed multiplier live, no pending multiplier change.
        IERC8056 stock = IERC8056(d.stockToken);
        if (stock.tokenPaused()) revert TokenPaused();
        uint256 liveMultiplier = stock.uiMultiplier();
        if (liveMultiplier != d.multiplier) revert MultiplierChanged();
        if (stock.newUIMultiplier() != liveMultiplier) revert MultiplierChanged();

        // 6. Amount must match raw * multiplier * priceUsdg / 1e36 within 1 unit (6 decimals).
        uint256 expected = (d.rawAmount * d.multiplier * d.priceUsdg) / WAD_SQUARED;
        uint256 diff = expected > d.usdgAmount ? expected - d.usdgAmount : d.usdgAmount - expected;
        if (diff > 1) revert AmountMismatch();

        // 7. Beta per-deal cap.
        if (d.usdgAmount > maxDealUsdg) revert OverCap();

        // 8. Per-side fee cap.
        if (d.feeBpsEach > MAX_FEE_BPS) revert FeeTooHigh();

        // 9. Mark consumed BEFORE any external call.
        used[d.dealId] = true;
    }

    /// @dev Fund flow and residual check. Assumes _validateAndConsume already ran.
    function _executeTransfers(Deal calldata d, PermitData calldata p, Auth3009 calldata a) internal {
        uint256 feeEach = (d.usdgAmount * d.feeBpsEach) / 10_000;
        address usdgToken = usdg;

        // Both balances must be untouched by the whole call (defends against forced-send griefing).
        uint256 stockBefore = IERC20(d.stockToken).balanceOf(address(this));
        uint256 usdgBefore = IERC20(usdgToken).balanceOf(address(this));

        // Seller approves the Stock Token: best-effort permit, allowance enforced by transferFrom below.
        try IERC20Permit(d.stockToken).permit(d.seller, address(this), d.rawAmount, p.deadline, p.v, p.r, p.s) {
            // solhint-disable-next-line no-empty-blocks
        } catch {
            // Permit may already be used elsewhere; transferFrom checks the allowance.
        }

        // Pull USDG from the buyer (contract is the payee), covering principal + buyer's fee.
        IUSDG3009(usdgToken).receiveWithAuthorization(
            d.buyer,
            address(this),
            d.usdgAmount + feeEach,
            a.validAfter,
            a.validBefore,
            a.nonce,
            a.v,
            a.r,
            a.s
        );

        // Move Stock Token directly seller -> buyer.
        IERC20(d.stockToken).safeTransferFrom(d.seller, d.buyer, d.rawAmount);

        // Payouts: seller gets principal minus its fee, treasury gets both fees.
        IERC20(usdgToken).safeTransfer(d.seller, d.usdgAmount - feeEach);
        IERC20(usdgToken).safeTransfer(treasury, feeEach + feeEach);

        // No residual may remain.
        if (IERC20(usdgToken).balanceOf(address(this)) != usdgBefore) revert NonZeroResidual();
        if (IERC20(d.stockToken).balanceOf(address(this)) != stockBefore) revert NonZeroResidual();

        emit Settled(d.dealId, d.buyer, d.seller, d.stockToken, d.rawAmount, d.usdgAmount, feeEach + feeEach);
    }

    /// @notice Invalidate a deal without moving funds. Only a party to the deal may cancel.
    function cancel(Deal calldata d) external {
        if (msg.sender != d.buyer && msg.sender != d.seller) revert NotAuthorized();
        if (used[d.dealId]) revert DealUsed();
        used[d.dealId] = true;
        emit Cancelled(d.dealId, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Admin
    // ---------------------------------------------------------------------

    function setPaused(bool p) external onlyAdmin {
        paused = p;
        emit Paused(p);
    }

    function setTokenAllowed(address t, bool ok) external onlyAdmin {
        _setTokenAllowed(t, ok);
    }

    function setTreasury(address t) external onlyAdmin {
        if (t == address(0)) revert ZeroAddress();
        treasury = t;
        emit TreasuryChanged(t);
    }

    // ---------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------

    function _setTokenAllowed(address t, bool ok) internal {
        if (t == address(0)) revert ZeroAddress();
        allowedToken[t] = ok;
        emit TokenAllowed(t, ok);
    }

    function _hashDeal(Deal calldata d) internal pure returns (bytes32) {
        return
            keccak256(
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
    }
}
