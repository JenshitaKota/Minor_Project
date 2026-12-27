# PharmaChain Integrity

Batch records for medicine manufacturing that can't be quietly changed after approval.

**[Try the live demo](https://jenshitakota.github.io/pharmachain/)**. It runs in your browser with sample data and a simulated blockchain, so there is nothing to install.

Every approved record gets a fingerprint stored on a blockchain. If anyone edits the record later, even directly in the database, the fingerprints stop matching and the app says so.

![A record whose net weight was changed in the database after approval, shown as tampered](docs/images/tamper-check.png)

*Running locally with sample data. The net weight was changed directly in the database after approval.*

## What it does

- **Follows a record from draft to anchored.** An Operator writes it, a QA Manager approves it, and an Auditor confirms it.
- **Needs two people to lock a record.** QA proposes and the Auditor co-signs from a separate service with its own key. The smart contract rejects one person doing both.
- **Checks the review, not just the data.** Approvals that are unusually fast for that reviewer, or outside working hours, are flagged, and the flag goes on-chain too.
- **Tracks equipment calibration** with the same two-person rule.
- **Has a public page** where anyone can check a record.

## How it fits together

| Folder | What it is | Built with |
| --- | --- | --- |
| `contracts/` | `AnchorRegistry`, which stores the fingerprints and enforces co-signing | Solidity, Hardhat, Foundry |
| `backend/` | Main API: users, batches, records, reviews | Node.js, Express, Prisma, PostgreSQL |
| `audit-service/` | Separate API that holds the Auditor's key, with read-only database access | Node.js, Express, Prisma |
| `frontend/` | Dashboard and public verification page | React, TypeScript, Vite |

## Run it locally

You need Node.js 22. PostgreSQL is included through an npm package.

1. Run `npm install` in `contracts/`, `backend/`, `audit-service/` and `frontend/`.
2. Copy `.env.example` to `.env` in `backend/` and `audit-service/`, and fill in the blanks. For the attestor keys, use two different test accounts printed by the local Hardhat node.
   On a fresh local chain, `CONTRACT_ADDRESS` is always `0x5FbDB2315678afecb367f032d93F642f64180aa3`.
3. On Windows, start everything with:

   ```powershell
   .\start-project.ps1
   ```

   On other systems, run the same steps from that script by hand.
4. The first time, create the demo users with `npx prisma db seed` in `backend/`, and the audit service's read-only database user with `audit-service/scripts/create-audit-role.sql`.
5. Open http://localhost:5173

To add sample batches, run `npm run seed:demo` in `backend/`.

To put it online for free, follow [DEPLOY.md](DEPLOY.md).

## Tests

The contract, backend, audit-service and frontend tests all run on every push through GitHub Actions. To run them yourself:

```bash
cd contracts && forge test
cd backend && npm test          # needs the local Hardhat node and a deployed contract
cd audit-service && npm test    # same
cd frontend && npm test
```
