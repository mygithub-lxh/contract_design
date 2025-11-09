module.exports = async ({ getNamedAccounts, deployments }) => {

    const { deploy } = deployments;
    const { deployer } = await getNamedAccounts();

    console.log("LP deployer address:", deployer);

    const deployerBalance = await ethers.provider.getBalance(deployer);
    console.log("LP deploy account balance:", deployerBalance.toString());

    const memeToken = await deployments.get("MemeToken");
    console.log("memeToken address:", memeToken.address);

    await deploy("LP", {
        from: deployer,
        args: [deployer, memeToken.address],
        log: true,
    });
}
module.exports.tags = ["LP"];
module.exports.dependencies = ["MemeToken"];