import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

const CUSDC_DECIMALS = 6;

task("amm:addresses", "Print deployed contract addresses").setAction(async (_, hre) => {
  const cusdc = await hre.deployments.get("ERC7984USDC");
  const amm = await hre.deployments.get("ShadowAMM");
  console.log(`ERC7984USDC: ${cusdc.address}`);
  console.log(`ShadowAMM  : ${amm.address}`);
});

task("amm:mint", "Mint test cUSDC to an address")
  .addParam("amount", "Amount of cUSDC to mint (human readable)")
  .addOptionalParam("to", "Recipient address. Defaults to the first signer.")
  .setAction(async (args: TaskArguments, hre) => {
    const [signer] = await hre.ethers.getSigners();
    const cusdc = await hre.ethers.getContractAt("ERC7984USDC", (await hre.deployments.get("ERC7984USDC")).address);
    const recipient = args.to ?? signer.address;
    const parsedAmount = hre.ethers.parseUnits(args.amount, CUSDC_DECIMALS);
    await (await cusdc.connect(signer).mint(recipient, parsedAmount)).wait();
    console.log(`Minted ${args.amount} cUSDC to ${recipient}`);
  });

task("amm:set-operator", "Authorize the AMM to move your cUSDC")
  .addOptionalParam("expiry", "Unix timestamp until the operator approval stays valid (defaults to now + 30 days)")
  .setAction(async (args: TaskArguments, hre) => {
    const [signer] = await hre.ethers.getSigners();
    const cusdc = await hre.ethers.getContractAt("ERC7984USDC", (await hre.deployments.get("ERC7984USDC")).address);
    const amm = await hre.deployments.get("ShadowAMM");
    const until = args.expiry ? BigInt(args.expiry) : BigInt(Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30);
    await (await cusdc.connect(signer).setOperator(amm.address, until)).wait();
    console.log(`AMM set as operator until ${until} for ${signer.address}`);
  });

task("amm:add-liquidity", "Add ETH and cUSDC liquidity to the pool")
  .addParam("cusdc", "Amount of cUSDC (human readable)")
  .addParam("eth", "Amount of ETH (human readable)")
  .setAction(async (args: TaskArguments, hre) => {
    const [signer] = await hre.ethers.getSigners();
    const amm = await hre.ethers.getContractAt("ShadowAMM", (await hre.deployments.get("ShadowAMM")).address);
    const cusdcAmount = hre.ethers.parseUnits(args.cusdc, CUSDC_DECIMALS);
    const ethAmount = hre.ethers.parseEther(args.eth);
    await (
      await amm.connect(signer).addLiquidity(cusdcAmount, {
        value: ethAmount,
      })
    ).wait();
    console.log(`Added liquidity: ${args.eth} ETH + ${args.cusdc} cUSDC`);
  });

task("amm:swap-eth", "Swap ETH for cUSDC")
  .addParam("eth", "Amount of ETH to swap (human readable)")
  .addOptionalParam("mincusdc", "Minimum cUSDC out (human readable)", "0")
  .addOptionalParam("to", "Recipient address")
  .setAction(async (args: TaskArguments, hre) => {
    const [signer] = await hre.ethers.getSigners();
    const amm = await hre.ethers.getContractAt("ShadowAMM", (await hre.deployments.get("ShadowAMM")).address);
    const to = args.to ?? signer.address;
    const minCusdc = hre.ethers.parseUnits(args.mincusdc, CUSDC_DECIMALS);
    await (
      await amm.connect(signer).swapEthForCusdc(minCusdc, to, {
        value: hre.ethers.parseEther(args.eth),
      })
    ).wait();
    console.log(`Swapped ${args.eth} ETH for cUSDC to ${to}`);
  });

task("amm:swap-cusdc", "Swap cUSDC for ETH")
  .addParam("cusdc", "Amount of cUSDC to swap (human readable)")
  .addOptionalParam("mineth", "Minimum ETH out (human readable)", "0")
  .addOptionalParam("to", "Recipient address")
  .setAction(async (args: TaskArguments, hre) => {
    const [signer] = await hre.ethers.getSigners();
    const amm = await hre.ethers.getContractAt("ShadowAMM", (await hre.deployments.get("ShadowAMM")).address);
    const to = args.to ?? signer.address;
    const cusdcAmount = hre.ethers.parseUnits(args.cusdc, CUSDC_DECIMALS);
    const minEth = hre.ethers.parseEther(args.mineth);
    await (await amm.connect(signer).swapCusdcForEth(cusdcAmount, minEth, to)).wait();
    console.log(`Swapped ${args.cusdc} cUSDC for ETH to ${to}`);
  });

task("amm:remove-liquidity", "Remove liquidity from the pool")
  .addParam("liquidity", "Amount of LP liquidity tokens to burn")
  .addOptionalParam("mineth", "Minimum ETH out (human readable)", "0")
  .addOptionalParam("mincusdc", "Minimum cUSDC out (human readable)", "0")
  .setAction(async (args: TaskArguments, hre) => {
    const [signer] = await hre.ethers.getSigners();
    const amm = await hre.ethers.getContractAt("ShadowAMM", (await hre.deployments.get("ShadowAMM")).address);
    const minEth = hre.ethers.parseEther(args.mineth);
    const minCusdc = hre.ethers.parseUnits(args.mincusdc, CUSDC_DECIMALS);
    await (await amm.connect(signer).removeLiquidity(BigInt(args.liquidity), minEth, minCusdc)).wait();
    console.log(`Removed ${args.liquidity} liquidity tokens`);
  });
