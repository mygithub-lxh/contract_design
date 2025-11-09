const { expect } = require("chai");
const { ethers, deployments } = require("hardhat");

describe("MemeToken Test", function () {

    let memeToken;
    let deployer, taxBeneficiary;
    let signers;

    // 每个测试用例前运行，初始化环境，确保每个测试用例独立
    beforeEach(async function () {
        console.log("🌟 redeploy meme contract.....")

        signers = await ethers.getSigners();
        deployer = signers[0];
        taxBeneficiary = deployer;
        console.log("🍋 deployer:", deployer.address);

        await deployments.fixture(["MemeToken"]);
        const memeTokenDeploy = await deployments.get("MemeToken");
        memeToken = await ethers.getContractAt("MemeToken", memeTokenDeploy.address, deployer);

        console.log("✅ MEME contract address:", memeToken.address);

        await memeToken.addToWhitelist(deployer.address);
    });

    describe("Test-1: 合约初始化验证", function () {
        it("should deploy successfully", async function () {
            expect(memeToken.address).to.not.be.undefined;
        });

        it("should have correct name and symbol", async function () {
            expect(await memeToken.name()).to.equal("MemeToken");
            expect(await memeToken.symbol()).to.equal("MEME");
        });

        it("should have correct initial supply", async function () {
            const totalSupply = await memeToken.totalSupply();
            const ownerBalance = await memeToken.balanceOf(deployer.address);
            expect(ownerBalance).to.equal(totalSupply);
        });

        it("should have correct initial whitelist address", async function () {
            const isDeployerWhitelisted = await memeToken.isExcludedFromTaxAddress(deployer.address);
            const isTaxBeneficiaryWhitelisted = await memeToken.isExcludedFromTaxAddress(taxBeneficiary.address);
            const isContractWhitelisted = await memeToken.isExcludedFromTaxAddress(memeToken.address);
            expect(isDeployerWhitelisted).to.be.true;
            expect(isTaxBeneficiaryWhitelisted).to.be.true;
            expect(isContractWhitelisted).to.be.true;
        });

        it("should fail if non-owner calls mint", async function () {
            const nonOwner = signers[1];
            await expect(
                memeToken.connect(nonOwner).mint(nonOwner.address, ethers.utils.parseEther("1000"))
            ).to.be.revertedWith("Ownable: caller is not the owner");
        });

        it("should fail if non-owner calls setTaxRate", async function () {
            const nonOwner = signers[1];
            await expect(
                memeToken.connect(nonOwner).setTaxRate(5)
            ).to.be.revertedWith("Ownable: caller is not the owner");
        });

        it("should fail if non-owner calls setMaxDailyTxCount", async function () {
            const nonOwner = signers[1];
            await expect(
                memeToken.connect(nonOwner).setMaxDailyTxCount(10)
            ).to.be.revertedWith("Ownable: caller is not the owner");
        });

        it("should fail if non-owner calls addToWhitelist", async function () {
            const nonOwner = signers[1];
            await expect(
                memeToken.connect(nonOwner).addToWhitelist(nonOwner.address)
            ).to.be.revertedWith("Ownable: caller is not the owner");
        });

        it("should fail if non-owner calls removeFromWhitelist", async function () {
            const nonOwner = signers[1];
            await expect(
                memeToken.connect(nonOwner).removeFromWhitelist(nonOwner.address)
            ).to.be.revertedWith("Ownable: caller is not the owner");
        });
    });

    describe("Test-2: 转账税收", function () {
        it("should transfer tokens without tax between whitelist address", async function () {
            const recipient = signers[1];

            const deployerInitialBalance = await memeToken.balanceOf(deployer.address);
            const requiredAmount = ethers.utils.parseUnits("100", 18);
            if (deployerInitialBalance.lt(requiredAmount)) {
                const mintTx = await memeToken.connect(deployer).mint(deployer.address, requiredAmount);
            }

            // 白名单向普通地址转账
            await memeToken.connect(deployer).transfer(recipient.address, ethers.utils.parseUnits("50", 18));
            const recipientBalance = await memeToken.balanceOf(recipient.address);
            expect(recipientBalance).to.equal(ethers.utils.parseUnits("50", 18));

            // 普通地址向白名单转账
            await memeToken.connect(recipient).transfer(deployer.address, ethers.utils.parseUnits("20", 18));
            const recipientBalanceAfter = await memeToken.balanceOf(recipient.address);
            expect(recipientBalanceAfter).to.equal(ethers.utils.parseUnits("30", 18));
        });

        it("should apply tax on transfers between non-whitelist addresses", async function () {
            const sender = signers[1];
            const recipient = signers[2];

            // 给 sender 铸币
            const mintAmount = ethers.utils.parseUnits("100", 18);
            await memeToken.connect(deployer).mint(sender.address, mintAmount);

            // 检查初始余额
            const senderInitialBalance = await memeToken.balanceOf(sender.address);
            expect(senderInitialBalance).to.equal(mintAmount);

            // 执行转账
            const transferAmount = ethers.utils.parseUnits("50", 18);
            const taxRate = await memeToken.getTaxRate(); // 假设税率为 5%
            const expectedTax = transferAmount.mul(taxRate).div(100);
            const expectedRecipientAmount = transferAmount.sub(expectedTax);

            await memeToken.connect(sender).transfer(recipient.address, transferAmount);

            // 检查余额变化
            const senderFinalBalance = await memeToken.balanceOf(sender.address);
            const recipientFinalBalance = await memeToken.balanceOf(recipient.address);
            const taxBeneficiaryBalance = await memeToken.balanceOf(taxBeneficiary.address);

            expect(senderFinalBalance).to.equal(senderInitialBalance.sub(transferAmount));
            expect(recipientFinalBalance).to.equal(expectedRecipientAmount);
            expect(taxBeneficiaryBalance).to.equal(expectedTax);
        });

    });

    describe("Test-3: 交易限制", function () {
        it("should enforce max transactions count per day", async function () {
            const user = signers[1];
            const recipient = signers[2];

            // 给 user 铸币
            const mintAmount = ethers.utils.parseUnits("1000", 18);
            await memeToken.connect(deployer).mint(user.address, mintAmount);

            // 设置每日最大交易次数为 3
            await memeToken.connect(deployer).setMaxDailyTxCount(3);
            const maxDailyTxCount = await memeToken.getMaxDailyTxCount();
            expect(maxDailyTxCount).to.equal(3);

            // user 执行 3 次转账，均应成功
            for (let i = 0; i < 3; i++) {
                await memeToken.connect(user).transfer(recipient.address, ethers.utils.parseUnits("10", 18));
            }

            // 第 4 次转账应失败
            await expect(
                memeToken.connect(user).transfer(recipient.address, ethers.utils.parseUnits("10", 18))
            ).to.be.revertedWith("Max daily transactions reached");

            // 检查每日交易计数
            const dailyTxCount = await memeToken.getDailyTxCountLimit(user.address);
            expect(dailyTxCount).to.equal(3);
        });

        // 最大交易金额测试用例
        it("should enforce max transaction amount", async function () {
            const user = signers[1];
            const recipient = signers[2];

            // 给 user 铸币
            const mintAmount = ethers.utils.parseUnits("1000", 18);
            await memeToken.connect(deployer).mint(user.address, mintAmount);

            // 设置最大交易金额为 100 MEME
            const maxTxAmount = ethers.utils.parseUnits("100", 18);
            await memeToken.connect(deployer).setMaxTxAmount(maxTxAmount);
            const contractMaxTxAmount = await memeToken.getMaxTxAmount();
            expect(contractMaxTxAmount).to.equal(maxTxAmount);

            // 尝试转账 150 MEME，应失败
            await expect(
                memeToken.connect(user).transfer(recipient.address, ethers.utils.parseUnits("150", 18))
            ).to.be.revertedWith("Exceeds maximum transaction amount");

            // 转账 80 MEME，应成功
            await memeToken.connect(user).transfer(recipient.address, ethers.utils.parseUnits("80", 18));
            const recipientBalance = await memeToken.balanceOf(recipient.address);
            expect(recipientBalance).to.equal(ethers.utils.parseUnits("80", 18));
        });
    });
});