import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

import type { ERC7984USDC, ShadowAMM } from "../types";

describe("ShadowAMM", function () {
  let cusdc: ERC7984USDC;
  let amm: ShadowAMM;
  let deployer: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;

  beforeEach(async function () {
    if (!fhevm.isMock) {
      this.skip();
    }

    [deployer, alice, bob] = await ethers.getSigners();

    const cusdcFactory = await ethers.getContractFactory("ERC7984USDC");
    cusdc = (await cusdcFactory.deploy()) as unknown as ERC7984USDC;

    const ammFactory = await ethers.getContractFactory("ShadowAMM");
    amm = (await ammFactory.deploy(await cusdc.getAddress())) as unknown as ShadowAMM;
  });

  async function seedInitialLiquidity() {
    const cusdcAmount = 2_000_000_000n; // 2000 cUSDC with 6 decimals
    await cusdc.connect(alice).mint(alice.address, cusdcAmount);
    const expiry = BigInt(Math.floor(Date.now() / 1000) + 3600);
    await cusdc.connect(alice).setOperator(await amm.getAddress(), expiry);

    const preview = await amm.previewAddLiquidity(ethers.parseEther("1"), cusdcAmount);
    expect(preview).to.be.gt(0n);

    await amm.connect(alice).addLiquidity(cusdcAmount, { value: ethers.parseEther("1") });
  }

  it("enforces the initial 2000 cUSDC per ETH price", async function () {
    await cusdc.connect(alice).mint(alice.address, 1_000_000_000n);
    const expiry = BigInt(Math.floor(Date.now() / 1000) + 3600);
    await cusdc.connect(alice).setOperator(await amm.getAddress(), expiry);

    await expect(amm.connect(alice).addLiquidity(1_000_000_000n, { value: ethers.parseEther("1") })).to.be.revertedWith(
      "Initial price must be 2000 cUSDC per ETH",
    );
  });

  it("adds liquidity and tracks encrypted LP positions", async function () {
    await seedInitialLiquidity();

    const [ethRes, cusdcRes, totalLiquidity] = await amm.getPoolState();
    expect(ethRes).to.eq(ethers.parseEther("1"));
    expect(cusdcRes).to.eq(2_000_000_000n);
    expect(totalLiquidity).to.be.gt(0n);

    const [, lpBalanceEncrypted] = await amm.getEncryptedBalances(alice.address);
    expect(lpBalanceEncrypted).to.not.eq(ethers.ZeroHash);

    const lpClear = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      lpBalanceEncrypted,
      await amm.getAddress(),
      alice,
    );
    expect(lpClear).to.eq(totalLiquidity);
  });

  it("swaps cUSDC for ETH using constant product pricing", async function () {
    await seedInitialLiquidity();

    const swapInput = 400_000_000n; // 400 cUSDC
    await cusdc.connect(bob).mint(bob.address, swapInput);
    const expiry = BigInt(Math.floor(Date.now() / 1000) + 3600);
    await cusdc.connect(bob).setOperator(await amm.getAddress(), expiry);

    const expectedEth = await amm
      .connect(bob)
      .getFunction("swapCusdcForEth")
      .staticCall(swapInput, 0, bob.address);
    const bobEthBefore = await ethers.provider.getBalance(bob.address);
    const tx = await amm.connect(bob).swapCusdcForEth(swapInput, 0, bob.address);
    const receipt = await tx.wait();
    const txCost = receipt.gasUsed * (receipt.effectiveGasPrice ?? 0n);
    const bobEthAfter = await ethers.provider.getBalance(bob.address);

    expect(bobEthAfter + txCost).to.be.gt(bobEthBefore);

    const [ethResAfter, cusdcResAfter] = await amm.getPoolState();
    expect(ethResAfter).to.eq(ethers.parseEther("1") - expectedEth);
    const actualOut = ethers.parseEther("1") - ethResAfter;
    expect(actualOut).to.eq(expectedEth);
    expect(cusdcResAfter).to.eq(2_000_000_000n + swapInput);
  });

  it("swaps ETH for cUSDC", async function () {
    await seedInitialLiquidity();

    const swapEth = ethers.parseEther("0.25");
    const expectedCusdc = await amm
      .connect(bob)
      .getFunction("swapEthForCusdc")
      .staticCall(0, bob.address, { value: swapEth });

    const beforeHandle = await cusdc.confidentialBalanceOf(bob.address);
    const cusdcBalanceBefore =
      beforeHandle === ethers.ZeroHash
        ? 0n
        : await fhevm.userDecryptEuint(FhevmType.euint64, beforeHandle, await cusdc.getAddress(), bob);

    await amm.connect(bob).swapEthForCusdc(0, bob.address, { value: swapEth });

    const afterHandle = await cusdc.confidentialBalanceOf(bob.address);
    expect(afterHandle).to.not.eq(ethers.ZeroHash);

    const cusdcBalanceAfter = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      afterHandle,
      await cusdc.getAddress(),
      bob,
    );

    expect(cusdcBalanceAfter - cusdcBalanceBefore).to.eq(expectedCusdc);

    const [ethResAfter, cusdcResAfter] = await amm.getPoolState();
    expect(ethResAfter).to.eq(ethers.parseEther("1") + swapEth);
    expect(cusdcResAfter).to.eq(2_000_000_000n - expectedCusdc);
  });

  it("allows liquidity removal", async function () {
    await seedInitialLiquidity();

    const [ethResBefore, cusdcResBefore, totalLiquidity] = await amm.getPoolState();
    const [, lpBalanceEncrypted] = await amm.getEncryptedBalances(alice.address);
    const lpClear = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      lpBalanceEncrypted,
      await amm.getAddress(),
      alice,
    );

    const burnAmount = lpClear / 2n;
    await amm.connect(alice).removeLiquidity(burnAmount, 0, 0);

    const [ethResAfter, cusdcResAfter, totalLiquidityAfter] = await amm.getPoolState();

    expect(totalLiquidityAfter).to.eq(totalLiquidity - burnAmount);
    expect(ethResAfter).to.eq(ethResBefore - (ethResBefore * burnAmount) / totalLiquidity);
    expect(cusdcResAfter).to.eq(cusdcResBefore - (cusdcResBefore * burnAmount) / totalLiquidity);
  });
});
