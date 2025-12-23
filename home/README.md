# Shadow AMM Frontend

React + Vite dashboard for the confidential ETH/cUSDC AMM.

- Reads use viem (Wagmi); writes use ethers.
- Wallets connect through RainbowKit, targeting Sepolia only.
- ABI/addresses come from `deployments/sepolia`.
- No environment variables are used on the client.

## Commands

```bash
npm install
npm run dev   # start locally
npm run build # production build
```
