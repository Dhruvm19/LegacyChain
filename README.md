# LegacyChain

A local educational prototype for digital inheritance using Solidity, Hardhat, React, Vite, ethers.js and MetaMask.

## Requirements
- Node.js (LTS)
- MetaMask
- Hardhat Local network in MetaMask: RPC `http://127.0.0.1:8545`, Chain ID `31337`, currency `ETH`

## First-time setup
From this project root:

```bash
npm install
cd frontend
npm install
cd ..
```

## Start the project (two terminals)

**Terminal 1 — local blockchain**

```bash
npm run node
```

Keep this terminal open. The local Hardhat chain mines blocks every second so block-time-based deadlines progress during local demos.

**Terminal 2 — deploy**

```bash
npm run compile
npm run deploy:local
```

Deployment automatically writes the new contract ABI and address into `frontend/src/contracts/`.

Then start the frontend in Terminal 2 (or a third terminal):

```bash
cd frontend
npm run dev
```

Open the URL Vite prints, normally `http://localhost:5173`.

## Testing

```bash
npm test
```

## Important local-chain behaviour
Every time `npm run node` starts a fresh in-memory blockchain, the previous deployment, deposits, beneficiaries and transactions are reset. Deploy again with `npm run deploy:local`, then configure the plan again in the app. Do not restart the node during a demo.

The frontend polls contract state once per second and displays the current on-chain deadline values. The contract remains authoritative: real execution and guardian confirmation are always checked against `block.timestamp`. A browser countdown cannot trigger a contract transaction by itself.

This is an educational prototype, not a legally enforceable will or a production-audited inheritance system.
