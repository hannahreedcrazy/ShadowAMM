// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";

import {ERC7984USDC} from "./ERC7984USDC.sol";

contract ShadowAMM is ZamaEthereumConfig, ReentrancyGuard {
    ERC7984USDC public immutable cusdc;

    uint256 public ethReserve;
    uint256 public cusdcReserve;
    uint256 public totalLiquidity;

    mapping(address => uint256) private lpBalances;
    mapping(address => uint256) private ethProvided;
    mapping(address => uint256) private cusdcProvided;

    mapping(address => euint64) private encryptedLpBalances;
    mapping(address => euint64) private encryptedEthProvided;
    mapping(address => euint64) private encryptedCusdcProvided;

    uint256 public constant FEE_BPS = 30; // 0.3% fee
    uint256 private constant BPS_DENOMINATOR = 10_000;
    uint256 private constant INITIAL_PRICE = 2000; // 2000 cUSDC for 1 ETH

    event LiquidityAdded(address indexed provider, uint256 ethAmount, uint256 cusdcAmount, uint256 liquidityMinted);
    event LiquidityRemoved(address indexed provider, uint256 ethAmount, uint256 cusdcAmount, uint256 liquidityBurned);
    event Swap(address indexed user, bool ethToCusdc, uint256 amountIn, uint256 amountOut, address indexed recipient);

    constructor(address cusdcToken) {
        cusdc = ERC7984USDC(cusdcToken);
    }

    function getPoolState() external view returns (uint256 ethAmount, uint256 cusdcAmount, uint256 liquiditySupply) {
        return (ethReserve, cusdcReserve, totalLiquidity);
    }

    function getEncryptedBalances(
        address user
    ) external view returns (euint64 cusdcBalance, euint64 lpBalance, euint64 ethInput, euint64 cusdcInput) {
        cusdcBalance = cusdc.confidentialBalanceOf(user);
        lpBalance = encryptedLpBalances[user];
        ethInput = encryptedEthProvided[user];
        cusdcInput = encryptedCusdcProvided[user];
    }

    function previewSwap(bool fromEth, uint256 amountIn) external view returns (uint256 amountOut) {
        if (fromEth) {
            amountOut = _calculateAmountOut(amountIn, ethReserve, cusdcReserve);
        } else {
            amountOut = _calculateAmountOut(amountIn, cusdcReserve, ethReserve);
        }
    }

    function previewAddLiquidity(uint256 ethAmount, uint256 cusdcAmount) external view returns (uint256 liquidityMinted) {
        if (totalLiquidity == 0) {
            if (ethAmount == 0 || cusdcAmount == 0) return 0;
            if (cusdcAmount * 1 ether != ethAmount * INITIAL_PRICE * 1_000_000) return 0;
            return Math.sqrt(ethAmount * cusdcAmount);
        }

        uint256 liquidityFromEth = (ethAmount * totalLiquidity) / ethReserve;
        uint256 liquidityFromCusdc = (cusdcAmount * totalLiquidity) / cusdcReserve;
        liquidityMinted = Math.min(liquidityFromEth, liquidityFromCusdc);
    }

    function addLiquidity(uint256 cusdcAmount) external payable nonReentrant returns (uint256 liquidityMinted) {
        require(msg.value > 0, "ETH required");
        require(cusdcAmount > 0, "cUSDC required");

        _assertWithinLimit(msg.value);
        _assertWithinLimit(cusdcAmount);

        require(cusdc.isOperator(msg.sender, address(this)), "Approve AMM as operator first");

        // Move cUSDC from the provider to the pool. Provider must set operator on the token beforehand.
        euint64 encryptedAmount = _encryptForThis(cusdcAmount);
        cusdc.confidentialTransferFrom(msg.sender, address(this), encryptedAmount);

        if (totalLiquidity == 0) {
            // Enforce the initial price 2000 cUSDC = 1 ETH
            require(
                cusdcAmount * 1 ether == msg.value * INITIAL_PRICE * 1_000_000,
                "Initial price must be 2000 cUSDC per ETH"
            );
            liquidityMinted = Math.sqrt(msg.value * cusdcAmount);
        } else {
            require(ethReserve > 0 && cusdcReserve > 0, "Pool not initialized");
            uint256 requiredCusdc = (msg.value * cusdcReserve) / ethReserve;
            // Small tolerance for integer rounding
            require(cusdcAmount >= requiredCusdc, "Not enough cUSDC for ratio");
            require(cusdcAmount - requiredCusdc <= 1, "Too much cUSDC for ratio");

            uint256 liquidityFromEth = (msg.value * totalLiquidity) / ethReserve;
            uint256 liquidityFromCusdc = (cusdcAmount * totalLiquidity) / cusdcReserve;
            liquidityMinted = Math.min(liquidityFromEth, liquidityFromCusdc);
        }

        require(liquidityMinted > 0, "Liquidity too small");

        _assertWithinLimit(ethReserve + msg.value);
        _assertWithinLimit(cusdcReserve + cusdcAmount);
        _assertWithinLimit(totalLiquidity + liquidityMinted);
        _assertWithinLimit(lpBalances[msg.sender] + liquidityMinted);
        _assertWithinLimit(ethProvided[msg.sender] + msg.value);
        _assertWithinLimit(cusdcProvided[msg.sender] + cusdcAmount);

        ethReserve += msg.value;
        cusdcReserve += cusdcAmount;
        totalLiquidity += liquidityMinted;

        lpBalances[msg.sender] += liquidityMinted;
        ethProvided[msg.sender] += msg.value;
        cusdcProvided[msg.sender] += cusdcAmount;

        _writeEncrypted(encryptedLpBalances, msg.sender, lpBalances[msg.sender]);
        _writeEncrypted(encryptedEthProvided, msg.sender, ethProvided[msg.sender]);
        _writeEncrypted(encryptedCusdcProvided, msg.sender, cusdcProvided[msg.sender]);

        emit LiquidityAdded(msg.sender, msg.value, cusdcAmount, liquidityMinted);
    }

    function removeLiquidity(
        uint256 liquidityAmount,
        uint256 minEthAmount,
        uint256 minCusdcAmount
    ) external nonReentrant returns (uint256 ethAmount, uint256 cusdcAmount) {
        require(liquidityAmount > 0, "Liquidity amount required");
        require(liquidityAmount <= lpBalances[msg.sender], "Insufficient liquidity");
        require(totalLiquidity > 0, "Pool empty");

        ethAmount = (liquidityAmount * ethReserve) / totalLiquidity;
        cusdcAmount = (liquidityAmount * cusdcReserve) / totalLiquidity;

        require(ethAmount >= minEthAmount, "Slippage on ETH");
        require(cusdcAmount >= minCusdcAmount, "Slippage on cUSDC");

        lpBalances[msg.sender] -= liquidityAmount;
        totalLiquidity -= liquidityAmount;
        ethReserve -= ethAmount;
        cusdcReserve -= cusdcAmount;

        _writeEncrypted(encryptedLpBalances, msg.sender, lpBalances[msg.sender]);

        if (ethProvided[msg.sender] >= ethAmount) {
            ethProvided[msg.sender] -= ethAmount;
            _writeEncrypted(encryptedEthProvided, msg.sender, ethProvided[msg.sender]);
        }
        if (cusdcProvided[msg.sender] >= cusdcAmount) {
            cusdcProvided[msg.sender] -= cusdcAmount;
            _writeEncrypted(encryptedCusdcProvided, msg.sender, cusdcProvided[msg.sender]);
        }

        (bool success, ) = payable(msg.sender).call{value: ethAmount}("");
        require(success, "ETH transfer failed");

        _assertWithinLimit(cusdcAmount);
        euint64 encryptedAmount = _encryptForThis(cusdcAmount);
        cusdc.confidentialTransfer(msg.sender, encryptedAmount);

        emit LiquidityRemoved(msg.sender, ethAmount, cusdcAmount, liquidityAmount);
    }

    function swapEthForCusdc(
        uint256 minCusdcOut,
        address recipient
    ) external payable nonReentrant returns (uint256 amountOut) {
        require(msg.value > 0, "ETH required");
        require(recipient != address(0), "Invalid recipient");
        require(cusdcReserve > 0 && ethReserve > 0, "Pool empty");

        amountOut = _calculateAmountOut(msg.value, ethReserve, cusdcReserve);
        require(amountOut >= minCusdcOut, "Slippage exceeded");
        require(amountOut < cusdcReserve, "Not enough cUSDC liquidity");

        ethReserve += msg.value;
        cusdcReserve -= amountOut;

        _assertWithinLimit(amountOut);
        euint64 encryptedAmount = _encryptForThis(amountOut);
        cusdc.confidentialTransfer(recipient, encryptedAmount);

        emit Swap(msg.sender, true, msg.value, amountOut, recipient);
    }

    function swapCusdcForEth(
        uint256 cusdcAmount,
        uint256 minEthOut,
        address recipient
    ) external nonReentrant returns (uint256 amountOut) {
        require(cusdcAmount > 0, "cUSDC required");
        require(recipient != address(0), "Invalid recipient");
        require(cusdcReserve > 0 && ethReserve > 0, "Pool empty");

        require(cusdc.isOperator(msg.sender, address(this)), "Approve AMM as operator first");
        _assertWithinLimit(cusdcAmount);
        euint64 encryptedAmount = _encryptForThis(cusdcAmount);
        cusdc.confidentialTransferFrom(msg.sender, address(this), encryptedAmount);

        amountOut = _calculateAmountOut(cusdcAmount, cusdcReserve, ethReserve);
        require(amountOut >= minEthOut, "Slippage exceeded");
        require(amountOut < ethReserve, "Not enough ETH liquidity");

        cusdcReserve += cusdcAmount;
        ethReserve -= amountOut;

        (bool success, ) = payable(recipient).call{value: amountOut}("");
        require(success, "ETH transfer failed");

        emit Swap(msg.sender, false, cusdcAmount, amountOut, recipient);
    }

    function _calculateAmountOut(
        uint256 amountIn,
        uint256 reserveIn,
        uint256 reserveOut
    ) internal pure returns (uint256 amountOut) {
        require(reserveIn > 0 && reserveOut > 0, "No reserves");
        uint256 amountInWithFee = amountIn * (BPS_DENOMINATOR - FEE_BPS);
        uint256 numerator = amountInWithFee * reserveOut;
        uint256 denominator = reserveIn * BPS_DENOMINATOR + amountInWithFee;
        amountOut = numerator / denominator;
    }

    function _encryptForThis(uint256 value) internal returns (euint64) {
        _assertWithinLimit(value);
        euint64 encryptedValue = FHE.asEuint64(uint64(value));
        FHE.allowThis(encryptedValue);
        FHE.allow(encryptedValue, address(cusdc));
        return encryptedValue;
    }

    function _writeEncrypted(
        mapping(address => euint64) storage store,
        address user,
        uint256 clearValue
    ) internal {
        _assertWithinLimit(clearValue);
        euint64 encryptedValue = FHE.asEuint64(uint64(clearValue));
        FHE.allowThis(encryptedValue);
        FHE.allow(encryptedValue, user);
        store[user] = encryptedValue;
    }

    function _assertWithinLimit(uint256 value) internal pure {
        require(value <= type(uint64).max, "Value exceeds 64 bits");
    }
}
