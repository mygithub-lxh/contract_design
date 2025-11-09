// SPDX-License-Identifier: SEE LICENSE IN LICENSE
pragma solidity ^0.8.0;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract MemeToken is ERC20, ERC20Burnable, Ownable {
    uint256 private taxRate = 5; // 5% tax on transfers
    address private taxBeneficiary; //  税费受益人地址

    mapping(address => bool) private isExcludedFromTax; // 免税地址映射

    uint256 public maxTxAmount = 1000 * 10 ** decimals(); // 最大交易量限制(1000 MEME per transaction)

    uint256 public maxDailyTxCount = 5; // 每日最大交易次数限制
    mapping(address => uint256) private dailyTxCount; // 每日交易次数映射
    mapping(address => uint256) private lastTxDay; // 上次交易日期映射

    // 事件定义
    event TaxRateUpdated(uint256 oldTaxRate, uint256 newTaxRate);
    event TaxBeneficiaryUpdated(
        address oldTaxBeneficiary,
        address newTaxBeneficiary
    );
    event TaxCollected(address indexed from, address to, uint256 amount);
    event WhitelistUpdated(address indexed account, bool isWhitelisted);

    constructor(
        address initialOwner,
        address _taxBeneficiary
    ) ERC20("MemeToken", "MEME") Ownable(initialOwner) {
        require(
            initialOwner != address(0),
            "Initial owner cannot be zero address"
        );
        require(
            _taxBeneficiary != address(0),
            "Tax beneficiary cannot be zero address"
        );

        _mint(initialOwner, 1000000 * 10 ** decimals()); // Mint initial supply to the owner

        taxBeneficiary = _taxBeneficiary;

        // 白名单设置
        isExcludedFromTax[initialOwner] = true; // Owner is excluded from tax
        isExcludedFromTax[address(this)] = true; // Contract itself is excluded from tax
        isExcludedFromTax[_taxBeneficiary] = true; // Tax beneficiary is excluded from tax

        // event 提交
        emit WhitelistUpdated(initialOwner, true);
        emit WhitelistUpdated(address(this), true);
        emit WhitelistUpdated(_taxBeneficiary, true);
    }

    function mint(address to, uint256 amount) public onlyOwner {
        _mint(to, amount);
    }

    function transfer(
        address to,
        uint256 amount
    ) public override returns (bool) {
        return transferWithTax(msg.sender, to, amount);
    }

    function transferFrom(
        address from,
        address to,
        uint256 amount
    ) public override returns (bool) {
        return transferWithTax(from, to, amount);
    }

    function transferWithTax(
        address from,
        address to,
        uint256 amount
    ) internal returns (bool) {
        require(to != address(0), "Transfer to the zero address");
        require(to != address(this), "Transfer to the contract address");

        // 检查余额
        require(balanceOf(from) >= amount, "Insufficient balance"); // 检查余额
        require(amount <= maxTxAmount, "Exceeds maximum transaction amount"); // 检查最大交易量

        updateDailyTxCount(from); // 更新每日交易次数

        require(dailyTxCount[from] <= maxDailyTxCount, "Exceeds maximum daily transaction count"); // 检查每日交易次数限制

        if (isExcludedFromTax[from] || isExcludedFromTax[to]) {
            _transfer(from, to, amount); // 免税地址直接转账
        } else {
            require(taxBeneficiary != address(0), "Tax beneficiary not set");
            uint256 taxAmount = (amount * taxRate) / 100;
            uint256 netAmount = amount - taxAmount;

            if (taxAmount > 0) {
                _transfer(from, taxBeneficiary, taxAmount); // 转账税费到受益人
                emit TaxCollected(from, taxBeneficiary, taxAmount);
            }
            _transfer(from, to, netAmount); // 转账净额到目标地址
        }

        return true;
    }

    function updateDailyTxCount(address account) internal {
        if (isExcludedFromTax[account]) {
            return; // 免税地址不计入交易次数
        }

        if (block.timestamp - lastTxDay[account] >= 1 days) {
            dailyTxCount[account] = 1; // 新的一天，重置交易次数
        } else {
            dailyTxCount[account]++;
        }
        lastTxDay[account] = block.timestamp; // 更新最后交易日期
    }

    function setTaxRate(uint256 newTaxRate) public onlyOwner {
        require(newTaxRate <= 10, "Tax rate cannot exceed 10%");
        require(newTaxRate >= 0, "Tax rate cannot be negative");
        uint256 oldTaxRate = taxRate;
        taxRate = newTaxRate;
        emit TaxRateUpdated(oldTaxRate, newTaxRate);
    }

    function addToWhitelist(address account) public onlyOwner {
        require(account != address(0), "Cannot whitelist zero address");
        isExcludedFromTax[account] = true;
        emit WhitelistUpdated(account, true);
    }

    function removeFromWhitelist(address account) public onlyOwner {
        require(
            account != address(0),
            "Cannot remove zero address from whitelist"
        );
        isExcludedFromTax[account] = false;
        emit WhitelistUpdated(account, false);
    }

    function setMaxTxAmount(uint256 newMaxTxAmount) public onlyOwner {
        require(
            newMaxTxAmount >= 100 * 10 ** decimals(),
            "Max transaction amount must be at least 100 MEME"
        );
        maxTxAmount = newMaxTxAmount;
    }

    function setMaxDailyTxCount(uint256 newMaxDailyTxCount) public onlyOwner {
        require(
            newMaxDailyTxCount >= 1,
            "Max daily transaction count must be at least 1"
        );
        maxDailyTxCount = newMaxDailyTxCount;
    }

    function setTaxBeneficiary(address newTaxBeneficiary) public onlyOwner {
        require(
            newTaxBeneficiary != address(0),
            "Tax beneficiary cannot be zero address"
        );
        address oldTaxBeneficiary = taxBeneficiary;
        taxBeneficiary = newTaxBeneficiary;
        emit TaxBeneficiaryUpdated(oldTaxBeneficiary, newTaxBeneficiary);

        isExcludedFromTax[newTaxBeneficiary] = true; // 新受益人加入白名单
        emit WhitelistUpdated(newTaxBeneficiary, true);
    }

    function isExcludedFromTaxAddress(
        address account
    ) public view returns (bool) {
        return isExcludedFromTax[account];
    }

    function getDailyTxCount(address account) public view returns (uint256) {
        return dailyTxCount[account];
    }

    function getLastTxDay(address account) public view returns (uint256) {
        return lastTxDay[account];
    }

    function getTaxRate() public view returns (uint256) {
        return taxRate;
    }

    function getDailyTxCountLimit(
        address account
    ) public view returns (uint256) {
        return dailyTxCount[account];
    }
}
