const { expect } = require("chai");
const { ethers, deployments } = require("hardhat");

describe("Liquidity Pool Test", function () {

    let memeToken, lpToken;
    let owner, addr1, addr2;
    let signers;

    const MEME_AMOUNT = ethers.utils.parseEther("1000");
    const ETH_AMOUNT = ethers.utils.parseEther("1");

    // 每个测试用例前运行，初始化环境，确保每个测试用例独立
    beforeEach(async function () {
        console.log("🌟 redeploy lp and meme contract.....")

        signers = await ethers.getSigners();
        owner = signers[0];
        addr1 = signers[1];
        addr2 = signers[2];
        console.log("🍋 owner:", owner.address);
        await deployments.fixture(["MemeToken", "LP"]);

        const memeTokenDeploy = await deployments.get("MemeToken");
        memeToken = await ethers.getContractAt("MemeToken", memeTokenDeploy.address, owner);

        const lpDeploy = await deployments.get("LP");
        lpToken = await ethers.getContractAt("LP", lpDeploy.address, owner);

        console.log("✅ MEME contract address:", memeToken.address);
        console.log("✅ LP contract address:", lpToken.address);

        await memeToken.addToWhitelist(owner.address);
        await memeToken.setTaxBeneficiary(lpToken.address);

        // 给addr1和addr2转一些meme
        await memeToken.transfer(addr1.address, ethers.utils.parseUnits("100", 18));
        await memeToken.transfer(addr2.address, ethers.utils.parseUnits("100", 18));
    })

    describe("Test-1: 合约初始化验证", function () {
        it("should deploy successfully", async function () {
            expect(memeToken.address).to.not.be.undefined;
            expect(lpToken.address).to.not.be.undefined;
        });

        it("should have correct name and symbol", async function () {
            expect(await lpToken.name()).to.equal("LiquidityPool");
            expect(await lpToken.symbol()).to.equal("LP");
        });

        it("Should set the correct MemeToken address", async function () {
            expect(await lpToken.getMemeTokenAddress()).to.equal(memeToken.address);
        });
    });

    describe("Test-2 铸币", function () {
        it("Should allow owner to mint new LP tokens", async function () {
            const mintAmount = ethers.utils.parseUnits("1000", 18);
            await lpToken.connect(owner).mint(addr1.address, mintAmount);

            expect(await lpToken.balanceOf(addr1.address)).to.equal(mintAmount);
        });

        it("Should prevent non-owners from minting", async function () {
            const mintAmount = ethers.utils.parseUnits("1000", 18);

            await expect(lpToken.connect(addr1).mint(addr2.address, mintAmount)).to.be.revertedWith("Ownable: caller is not the owner");
        });
    });

    describe("Test-3 增加流动性", function () {

        it("首次成功添加流动性，LP计算验证", async function () {
            const addr1MemeBalance = await memeToken.balanceOf(addr1.address);
            const addr1EthBalance = await ethers.provider.getBalance(addr1.address);
            console.log("addr1 Meme Balance:", ethers.utils.formatEther(addr1MemeBalance));
            console.log("addr1 Eth Balance:", ethers.utils.formatEther(addr1EthBalance));

            // 用户1授权MEME给LP合约
            await memeToken.connect(addr1).approve(lpToken.address, MEME_AMOUNT);

            // 用户1添加流动性
            await lpToken.connect(addr1).addLiquidity(MEME_AMOUNT, 0, { value: ETH_AMOUNT });

            const expectLp = ethers.utils.parseEther(Math.sqrt(parseFloat(ethers.utils.formatEther(MEME_AMOUNT)) * parseFloat(ethers.utils.formatEther(ETH_AMOUNT))));
            console.log("expect LP:", expectLp.toString());

            const addr1LpBalance = await lpToken.balanceOf(addr1.address)
            console.log("addr1 LP Balance:", ethers.utils.formatEther(addr1LpBalance));

            expect(addr1LpBalance).to.be.closeTo(expectLp, ethers.utils.parseEther("0.01"))
        });

        it("成功按比例添加流动性，LP计算验证", async function () {

            // addr1添加流动性
            await memeToken.connect(addr1).approve(lpToken.address, MEME_AMOUNT);
            await lpToken.connect(addr1).addLiquidity(MEME_AMOUNT, 0, { value: ETH_AMOUNT });

            // 检查addr2账户余额
            const addr2MemeBalance = await memeToken.balanceOf(addr2.address);
            console.log("addr2 Meme Balance:", ethers.utils.formatEther(addr2MemeBalance));
            const addr2EthBalance = await ethers.provider.getBalance(addr2.address);
            console.log("addr2 Eth Balance:", ethers.utils.formatEther(addr2EthBalance));

            // 获取当前池子中的MEME和ETH数量
            const memeInPool = await memeToken.balanceOf(lpToken.address);
            const ethInPool = await ethers.provider.getBalance(lpToken.address);
            console.log("MEME in pool:", ethers.utils.formatEther(memeInPool));
            console.log("ETH in pool:", ethers.utils.formatEther(ethInPool));

            // addr2授权MEME给LP合约
            await memeToken.connect(addr2).approve(lpToken.address, MEME_AMOUNT);

            const addr2LpBalanceBefore = await lpToken.balanceOf(addr2.address);

            const requiredMeme = memeInPool.mul(ETH_AMOUNT).div(ethInPool);
            console.log("Required MEME:", ethers.utils.formatEther(requiredMeme));
            // addr2添加流动性
            await lpToken.connect(addr2).addLiquidity(requiredMeme, 0, { value: ETH_AMOUNT });

            const addr2LpBalanceAfter = await lpToken.balanceOf(addr2.address);
            const expectLp = ethers.utils.parseEther(Math.sqrt(parseFloat(ethers.utils.formatEther(requiredMeme)) * parseFloat(ethers.utils.formatEther(ETH_AMOUNT))));
            console.log("expect LP:", expectLp.toString());

            const addr2LpBalance = addr2LpBalanceAfter.sub(addr2LpBalanceBefore);
            console.log("addr2 LP Balance:", ethers.utils.formatEther(addr2LpBalance));
            expect(addr2LpBalance).to.be.closeTo(expectLp, ethers.utils.parseEther("0.01"))
        });

        it("没有按比例添加流动性，退回多的ETH", async function () {
            await memeToken.connect(addr1).approve(lpToken.address, MEME_AMOUNT);

            await lpToken.connect(addr1).addLiquidity(MEME_AMOUNT, 0, { value: ETH_AMOUNT });

            // 检查addr2账户余额
            const addr2MemeBalance = await memeToken.balanceOf(addr2.address);
            console.log("addr2 Meme Balance:", ethers.utils.formatEther(addr2MemeBalance));
            const addr2EthBalance = await ethers.provider.getBalance(addr2.address);
            console.log("addr2 Eth Balance:", ethers.utils.formatEther(addr2EthBalance));

            // 获取当前池子中的MEME和ETH数量
            const memeInPool = await memeToken.balanceOf(lpToken.address);
            const ethInPool = await ethers.provider.getBalance(lpToken.address);
            console.log("MEME in pool:", ethers.utils.formatEther(memeInPool));
            console.log("ETH in pool:", ethers.utils.formatEther(ethInPool));

            // 计算用户2 需要提供的meme来匹配eth
            const requiredMeme = memeInPool.mul(ETH_AMOUNT).div(ethInPool);
            console.log("Required MEME:", ethers.utils.formatEther(requiredMeme));

            await memeToken.connect(addr2).approve(lpToken.address, requiredMeme);
            const beforeAddr2LpBalance = await lpToken.balanceOf(addr2.address);
            const beforeAddr2EthBalance = await ethers.provider.getBalance(addr2.address);
            console.log("Before addr2 LP Balance:", ethers.utils.formatEther(beforeAddr2LpBalance));
            console.log("Before addr2 Eth Balance:", ethers.utils.formatEther(beforeAddr2EthBalance));

            const extraEth = ETH_AMOUNT.add(ethers.utils.parseEther("0.1"));
            await lpToken.connect(addr2).addLiquidity(requiredMeme, 0, { value: extraEth });

            const afterAddr2LpBalance = await lpToken.balanceOf(addr2.address);
            const addr2LpBalance = afterAddr2LpBalance.sub(beforeAddr2LpBalance);
            console.log("After addr2 LP Balance:", ethers.utils.formatEther(addr2LpBalance));

            const afterAddr2EthBalance = await ethers.provider.getBalance(addr2.address);
            console.log("After addr2 Eth Balance:", ethers.utils.formatEther(afterAddr2EthBalance));
            const ethBack = beforeAddr2EthBalance.sub(afterAddr2EthBalance);
            console.log("ETH Back:", ethers.utils.formatEther(ethBack));

        });

        it("Should fail to add liquidity with zero Meme amount", async function () {
            await expect(
                lpToken.connect(addr1).addLiquidity(0, 0, { value: ETH_AMOUNT })
            ).to.be.revertedWith("Meme amount must be greater than zero");
        });

        it("Should fail to add liquidity with zero ETH amount", async function () {

            await memeToken.connect(addr1).approve(lpToken.address, MEME_AMOUNT);

            await expect(
                lpToken.connect(addr1).addLiquidity(MEME_AMOUNT, 0, { value: 0 })
            ).to.be.revertedWith("ETH amount must be greater than zero");
        });
    });

    describe("Test-4 移除流动性", function () {
        it("部分移除，meme、eth同步减少", async function () {
            await memeToken.connect(addr1).approve(lpToken.address, MEME_AMOUNT);
            await lpToken.connect(addr1).addLiquidity(MEME_AMOUNT, 0, { value: ETH_AMOUNT });

            // 用户LP余额
            const addr1LpBalanceBefore = await lpToken.balanceOf(addr1.address);
            console.log("LP Balance:", ethers.utils.formatEther(addr1LpBalanceBefore));

            // 用户meme、eth 余额
            const addr1MemeBalanceBefore = await memeToken.balanceOf(addr1.address);
            const addr1EthBalanceBefore = await ethers.provider.getBalance(addr1.address);
            console.log("Addr1 Meme Balance:", ethers.utils.formatEther(addr1MemeBalanceBefore));
            console.log("Addr1 ETH Balance:", ethers.utils.formatEther(addr1EthBalanceBefore));

            // meme 余额
            const memeInPool = await memeToken.balanceOf(lpToken.address);
            const ethInPool = await ethers.provider.getBalance(lpToken.address);
            const totalSupply = await memeToken.totalSupply();
            console.log("Meme Balance in pool:", ethers.utils.formatEther(memeInPool));
            console.log("ETH Balance in pool:", ethers.utils.formatEther(ethInPool));
            console.log("Total Supply:", ethers.utils.formatEther(totalSupply));

            // 计算移除一半应返还的meme和eth
            const lpToRemove = addr1LpBalanceBefore.div(2);
            const memeAmount = memeInPool.mul(lpToRemove).div(totalSupply);
            const ethAmount = ethInPool.mul(lpToRemove).div(totalSupply);
            console.log("Removing meme:", ethers.utils.formatEther(memeAmount));
            console.log("Removing eth:", ethers.utils.formatEther(ethAmount));

            await lpToken.connect(addr1).approve(lpToken.address, lpToRemove);

            await lpToken.connect(addr1).removeLiquidity(lpToRemove);
            console.log("✅ Removed liquidity");

            // 获取用户移除流动性后的余额
            const addr1LpBalanceAfter = await lpToken.balanceOf(addr1.address);
            const addr1MemeBalanceAfter = await memeToken.balanceOf(addr1.address);
            const addr1EthBalanceAfter = await ethers.provider.getBalance(addr1.address);

            // 计算实际返回的meme和eth
            const actualMemeReturned = addr1MemeBalanceAfter.sub(addr1MemeBalanceBefore);
            const actualEthReturned = addr1EthBalanceAfter.sub(addr1EthBalanceBefore);
            const actualLpBurned = addr1LpBalanceAfter.sub(addr1LpBalanceBefore);
            console.log("actualMemeReturned:", actualMemeReturned.toString());
            console.log("actualEthReturned:", actualEthReturned.toString());
            console.log("actualLpBurned:", actualLpBurned.toString());

            // 验证池中meme和eth减少
            const memeAmountAfter = await memeToken.balanceOf(lpToken.address);
            const ethAmountAfter = await ethers.provider.getBalance(lpToken.address);
            console.log("memeAmountAfter:", memeAmountAfter.toString());
            console.log("ethAmountAfter:", ethAmountAfter.toString());
        });
    });

    describe("Test-5 Swap ETH to Meme", function () {
        beforeEach(async function () {
            // 添加初始流动性以启用交换功能
            await memeToken.connect(owner).mint(addr1.address, MEME_AMOUNT);
            await memeToken.connect(addr1).approve(lpToken.address, MEME_AMOUNT);
            await lpToken.connect(addr1).addLiquidity(MEME_AMOUNT, 0, {
                value: ETH_AMOUNT
            });
        });
        it("Should allow swapping ETH to MemeToken", async function () {
            const ethToSwap = ethers.utils.parseUnits("0.1", 18);
            const initialMemeBalance = await memeToken.balanceOf(addr2.address);

            await expect(
                lpToken.connect(addr2).swapEthToMeme(0, { value: ethToSwap })
            ).to.emit(lpToken, "SwapExecuted");

            const finalMemeBalance = await memeToken.balanceOf(addr2.address);
            expect(finalMemeBalance).to.be.gt(initialMemeBalance);
        });

        it("Should fail to swap zero ETH", async function () {
            await expect(
                lpToken.connect(addr2).swapEthToMeme(0, { value: 0 })
            ).to.be.revertedWith("ETH amount must be greater than zero");
        });

        it("Should fail to swap too large amount of ETH", async function () {
            // 尝试交换超过池中 90% 的 ETH
            const ethToSwap = ethers.utils.parseUnits("4.6", 18); // 大于 5 * 0.9 = 4.5

            await expect(
                lpToken.connect(addr2).swapEthToMeme(0, { value: ethToSwap })
            ).to.be.revertedWith("Swap amount too large");
        });
    });

    describe("Swapping MemeToken to ETH", function () {
        beforeEach(async function () {
            // 添加初始流动性以启用交换功能

            await memeToken.connect(addr1).approve(lpToken.address, MEME_AMOUNT);
            await lpToken.connect(addr1).addLiquidity(MEME_AMOUNT, 0, {
                value: ETH_AMOUNT
            });
        });

        it("Should allow swapping MemeToken to ETH", async function () {
            const memeToSwap = ethers.utils.parseUnits("100", 18);
            const initialEthBalance = await addr2.getBalance();

            // 授权 LP 合约转移 MemeToken
            await memeToken.connect(addr2).approve(lpToken.address, memeToSwap);

            await expect(
                lpToken.connect(addr2).swapMemeToEth(memeToSwap, 0)
            ).to.emit(lpToken, "SwapExecuted");

            const finalEthBalance = await addr2.getBalance();
            expect(finalEthBalance).to.be.gt(initialEthBalance); // 考虑 gas 费用
        });

        it("Should fail to swap zero MemeToken", async function () {
            await expect(
                lpToken.connect(addr2).swapMemeToEth(0, 0)
            ).to.be.revertedWith("Meme amount must be greater than zero");
        });

        it("Should fail to swap when insufficient MemeToken balance", async function () {
            const memeToSwap = ethers.utils.parseUnits("100000", 18); // 超出余额

            await expect(
                lpToken.connect(addr2).swapMemeToEth(memeToSwap, 0)
            ).to.be.revertedWith("Insufficient Meme balance");
        });

        it("Should fail to swap too large amount of MemeToken", async function () {
            // 尝试交换超过池中 90% 的 MemeToken
            const memeToSwap = ethers.utils.parseUnits("4600", 18); // 大于 5000 * 0.9 = 4500

            await memeToken.connect(addr2).approve(lpToken.address, memeToSwap);

            await expect(
                lpToken.connect(addr2).swapMemeToEth(memeToSwap, 0)
            ).to.be.revertedWith("Swap amount too large");
        });
    });
});