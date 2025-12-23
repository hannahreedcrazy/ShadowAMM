import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const cusdc = await deploy("ERC7984USDC", {
    from: deployer,
    log: true,
  });

  const amm = await deploy("ShadowAMM", {
    from: deployer,
    log: true,
    args: [cusdc.address],
  });

  console.log(`ERC7984USDC: ${cusdc.address}`);
  console.log(`ShadowAMM: ${amm.address}`);
};

export default func;
func.id = "deploy_shadow_amm"; // id required to prevent reexecution
func.tags = ["ShadowAMM"];
