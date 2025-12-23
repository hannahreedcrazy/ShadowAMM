# Shadow AMM

Shadow AMM is a confidential Uniswap v2 style pool for ETH and cUSDC built on the Zama FHEVM stack. It delivers privacy-preserving swaps and liquidity provisioning with a transparent user experience, while keeping balances and amounts encrypted end-to-end.

The repository includes production-ready contracts and a Vite + React frontend. Reads use viem, writes use ethers, and the UI can show encrypted balances with an explicit user-driven reveal.

## What This Project Does

- Implements a Uniswap v2 compatible AMM for ETH and cUSDC
- Initializes the pool with a 2000 cUSDC = 1 ETH reference price
- Supports adding/removing liquidity and swapping in both directions
- Protects user balances and amounts via FHE (fully homomorphic encryption)
- Provides a frontend that displays encrypted balances and reveals the real balance on user action

## Problems This Solves

- **On-chain privacy**: swap amounts and balances remain encrypted, reducing information leakage
- **DeFi front-running risk**: encrypted state reduces visibility into user intent
- **User trust**: a clear "decrypt to reveal" flow gives users control over what they see
- **Full-stack parity**: contracts, tasks, tests, and UI are aligned around the same AMM rules
- **Developer clarity**: a single repo with reproducible tasks, tests, and deployment scripts

## Advantages

- **Confidential state** via Zama FHEVM
- **Uniswap v2 behavior** with familiar x*y=k mechanics
- **Deterministic pool pricing** via initial 2000 cUSDC = 1 ETH seed
- **Strict tooling separation**: viem for reads, ethers for writes
- **No Tailwind**: custom styling without Tailwind or utility CSS
- **No localstorage and no frontend env vars**: the UI is deterministic and avoids hidden config

## Tech Stack

- **Smart contracts**: Solidity on Hardhat
- **Privacy layer**: Zama FHEVM + relayer flow (see `docs/`)
- **Frontend**: React + Vite + viem + ethers + RainbowKit
- **Testing**: Hardhat test suite
- **Task automation**: Hardhat tasks for minting, liquidity, and swaps
- **Package management**: npm

## Architecture Overview

1. **Contracts** implement the AMM core, cUSDC token, and confidential accounting.
2. **Tasks** wrap common flows such as minting, adding liquidity, and swapping.
3. **Deploy scripts** target local Hardhat and Sepolia, using only private keys.
4. **Frontend** reads state via viem, submits writes via ethers, and performs the decrypt flow.

## Repository Layout

```
.
├── contracts/           # AMM + cUSDC contracts
├── deploy/              # hardhat-deploy scripts
├── deployments/sepolia  # ABIs for frontend consumption
├── tasks/               # AMM tasks (mint, swap, liquidity)
├── test/                # Shadow AMM tests
└── home/                # Vite + React frontend
```

## Requirements

- Node.js 20+
- npm

## Setup and Usage

### 1) Install Dependencies

```bash
npm install
```

### 2) Configure `.env`

The deployment uses a private key only. Mnemonics are not used.

```
PRIVATE_KEY=<sepolia deployer private key>
INFURA_API_KEY=<infura project key>
ETHERSCAN_API_KEY=<optional for verification>
```

### 3) Compile and Test Locally

```bash
npm run compile
npx hardhat test
```

### 4) Deploy Locally

```bash
npx hardhat deploy --network hardhat
```

### 5) Deploy to Sepolia

```bash
npx hardhat deploy --network sepolia
```

ABIs are generated under `deployments/sepolia`. The frontend must use those ABIs and addresses.

### 6) Frontend (home/)

```bash
cd home
npm install
npm run dev   # or npm run build
```

Frontend rules:

- Connects to Sepolia only (no localhost network)
- Uses viem for reads and ethers for writes
- No localstorage usage
- No environment variables
- No JSON files in the frontend codebase

## Useful Commands

| Script                          | Description                           |
| ------------------------------- | ------------------------------------- |
| `npm run compile`               | Compile contracts                     |
| `npx hardhat test`              | Run contract tests                    |
| `npx hardhat deploy`            | Deploy to selected network            |
| `npx hardhat amm:mint`          | Mint cUSDC test funds                 |
| `npx hardhat amm:add-liquidity` | Provide ETH/cUSDC liquidity           |
| `cd home && npm run build`      | Build the frontend                    |

## Future Roadmap

- Add more confidential pools beyond ETH and cUSDC
- Expand UX for liquidity positions and fee breakdowns
- Add richer swap routing UI and slippage controls
- Add hardened security reviews and fuzz testing coverage
- Integrate richer analytics that preserve privacy
- Prepare for mainnet deployment once FHEVM support is available

## License

This project is licensed under the BSD-3-Clause-Clear License. See the [LICENSE](LICENSE) file for details.
