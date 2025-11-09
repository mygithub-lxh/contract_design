module.exports = async ({ getNamedAccounts, deployments }) => {
    const { deploy } = deployments;
    const { deployer } = await getNamedAccounts();

    const deployerBalance = await ethers.provider.getBalance(deployer);
    console.log("meme deploy account balance:", deployerBalance.toString());

    await deploy("MemeToken", {
        from: deployer,
        args: [deployer, deployer],
        log: true,
    });
};
module.exports.tags = ["MemeToken"];