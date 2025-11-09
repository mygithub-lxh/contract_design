// SPDX-License-Identifier: SEE LICENSE IN LICENSE
pragma solidity ^0.8.0;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

import "./MemeToken.sol";

contract LiquidityPool is ERC20, ERC20Burnable, Ownable {
    address private immutable memeTokenAddress; // MemeToken 合约地址

    uint256 private memeAmount; // 池中 MemeToken 数量
    uint256 private ethAmount; // 池中 ETH 数量
    uint256 public swapFeeRate = 3; // 交换手续费率，默认 0.3%

    // 事件定义
    event LiquidityAdded(
        address indexed provider,
        uint256 memeAmount,
        uint256 ethAmount,
        uint256 lpTokens
    );
    event LiquidityRemoved(
        address indexed provider,
        uint256 memeAmount,
        uint256 ethAmount,
        uint256 lpTokens
    );
    event SwapExecuted(
        address indexed provider,
        uint256 fromAmount,
        uint256 toAmount,
        bool ethToMeme
    );

    constructor(
        address initialOwner,
        address _memeTokenAddress
    ) ERC20("LiquidityPool", "LP") Ownable(initialOwner) {
        require(
            initialOwner != address(0),
            "Initial owner cannot be zero address"
        );

        memeTokenAddress = _memeTokenAddress;
    }

    function mint(address to, uint256 amount) public onlyOwner {
        _mint(to, amount);
    }

    function addLiquidity(
        uint256 _memeAmount,
        uint256 minLpTokens
    ) public payable {
        require(_memeAmount > 0, "Meme amount must be greater than zero");
        require(msg.value > 0, "ETH amount must be greater than zero");

        uint256 lpToMint; // 待铸造的 LP 数量

        if (memeAmount == 0 && ethAmount == 0) {
            require(
                MemeToken(memeTokenAddress).transferFrom(
                    msg.sender,
                    address(this),
                    _memeAmount
                ),
                "Meme transfer failed"
            );
            memeAmount += _memeAmount;
            ethAmount += msg.value;
            lpToMint = sqrt(_memeAmount * msg.value);
        } else {
            uint256 requiredMeme = (memeAmount * msg.value) / ethAmount;
            if (_memeAmount >= requiredMeme) {
                require(
                    MemeToken(memeTokenAddress).transferFrom(
                        msg.sender,
                        address(this),
                        requiredMeme
                    ),
                    "Meme transfer failed"
                );
                memeAmount += requiredMeme;
                ethAmount += msg.value;
                lpToMint = sqrt(requiredMeme * msg.value); // 计算待铸造的 LP 数量
            } else {
                uint256 requiredEth = (ethAmount * _memeAmount) / memeAmount;
                require(msg.value >= requiredEth, "Insufficient ETH sent");
                require(
                    MemeToken(memeTokenAddress).transferFrom(
                        msg.sender,
                        address(this),
                        _memeAmount
                    ),
                    "Meme transfer failed"
                );
                memeAmount += _memeAmount;
                ethAmount += requiredEth;
                lpToMint = sqrt(_memeAmount * requiredEth); // 计算待铸造的 LP 数量
                // 退还多余的 ETH
                if (msg.value > requiredEth) {
                    payable(msg.sender).transfer(msg.value - requiredEth);
                }
            }
        }
        require(lpToMint >= minLpTokens, "Insufficient LP tokens minted");
        _mint(msg.sender, lpToMint);
        emit LiquidityAdded(msg.sender, _memeAmount, msg.value, lpToMint);
    }

    function removeLiquidity(uint256 lpTokens) public {
        require(lpTokens > 0, "LP tokens must be greater than zero");
        require(balanceOf(msg.sender) >= lpTokens, "Insufficient LP balance");
        require(
            allowance(msg.sender, address(this)) >= lpTokens,
            "Insufficient allowance for LP tokens"
        ); // 检查授权

        uint256 memeToReturn = (memeAmount * lpTokens) / totalSupply(); // 计算应返还的 MemeToken 数量
        uint256 ethToReturn = (ethAmount * lpTokens) / totalSupply(); // 计算应返还的 ETH 数量

        _burn(msg.sender, lpTokens); // 销毁 LP 代币
        memeAmount -= memeToReturn; // 减少池中 MemeToken 数量
        ethAmount -= ethToReturn; // 减少池中 ETH 数量

        // 转账 MemeToken 和 ETH 给用户
        require(
            MemeToken(memeTokenAddress).transfer(msg.sender, memeToReturn),
            "Meme transfer failed"
        );
        payable(msg.sender).transfer(ethToReturn);

        emit LiquidityRemoved(msg.sender, memeToReturn, ethToReturn, lpTokens);
    }

    function swapEthToMeme(uint256 minMemeOut) public payable {
        require(msg.value > 0, "ETH amount must be greater than zero");
        require(memeAmount > 0 && ethAmount > 0, "Insufficient liquidity");
        require(msg.value <= (ethAmount * 9) / 10, "Swap amount too large"); // 防止一次性交换过多的 ETH

        uint256 ethInWithFee = (msg.value * (1000 - swapFeeRate)) / 1000; // 扣除手续费后的 ETH 数量
        uint256 memeOut = (ethInWithFee * memeAmount) /
            (ethAmount + ethInWithFee); // 根据恒定乘积公式计算输出的 MemeToken 数量

        require(memeOut >= minMemeOut, "Insufficient output amount");

        ethAmount += ethInWithFee; // 增加池中 ETH 数量
        memeAmount -= memeOut; // 减少池中 MemeToken 数量

        // 转账 MemeToken 给用户
        require(
            MemeToken(memeTokenAddress).transfer(msg.sender, memeOut),
            "Meme transfer failed"
        );

        emit SwapExecuted(msg.sender, msg.value, memeOut, true);
    }

    function swapMemeToEth(uint256 memeIn, uint256 minEthOut) public {
        require(memeIn > 0, "Meme amount must be greater than zero"); // 输入的 MemeToken 数量必须大于零
        require(memeIn <= (memeAmount * 9) / 10, "Swap amount too large"); // 防止一次性交换过多的 MemeToken
        require(
            MemeToken(memeTokenAddress).balanceOf(msg.sender) >= memeIn,
            "Insufficient Meme balance"
        ); // 检查用户的 MemeToken 余额

        require(
            MemeToken(memeTokenAddress).allowance(msg.sender, address(this)) >=
                memeIn,
            "Insufficient allowance for Meme tokens"
        ); // 检查授权

        require(memeAmount > 0 && ethAmount > 0, "Insufficient liquidity");

        uint256 memeInWithFee = (memeIn * (1000 - swapFeeRate)) / 1000; // 扣除手续费后的 MemeToken 数量
        uint256 ethOut = (memeInWithFee * ethAmount) / (memeAmount + memeInWithFee); // 根据恒定乘积公式计算输出的 ETH 数量
        require(ethOut >= minEthOut, "Insufficient output amount");
        require(
            MemeToken(memeTokenAddress).transferFrom(
                msg.sender,
                address(this),
                memeInWithFee
            ),
            "Meme transfer failed"
        ); // 转账 MemeToken 到合约, 扣除手续费部分留在用户账户

        memeAmount += memeInWithFee; // 增加池中 MemeToken 数量
        ethAmount -= ethOut; // 减少池中 ETH 数量
        payable(msg.sender).transfer(ethOut); // 转账 ETH 给用户
        emit SwapExecuted(msg.sender, memeInWithFee, ethOut, false);
    }

    function getMemeTokenAddress() public view returns (address) {
        return memeTokenAddress;
    }

    function setSwapFeeRate(uint256 newRate) public onlyOwner {
        require(newRate <= 10, "Fee rate too high"); // 最大手续费率为 1%
        swapFeeRate = newRate;
    }

    function sqrt(uint y) internal pure returns (uint z) {
        if (y > 3) {
            z = y;
            uint x = y / 2 + 1;
            while (x < z) {
                z = x;
                x = (y / x + x) / 2;
            }
        } else if (y != 0) {
            z = 1;
        }
    }
}
