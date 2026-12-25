# Putting PharmaChain online

This runs the whole project on free services:

| Part | Where | Cost |
| --- | --- | --- |
| Website (React) | GitHub Pages: `https://jenshitakota.github.io/Minor_Project/` | free |
| Backend + audit-service | Render, two web services | free |
| PostgreSQL | Neon | free |
| AnchorRegistry contract | Ethereum **Sepolia** test network | free (test ETH) |

Nothing here uses real money. Sepolia ETH is test currency from a faucet.

> Free Render services fall asleep after 15 minutes without visitors. The first request after that takes about a minute while they wake up, then everything is fast again.

You only need to go through these steps once. After that, pushing to `main` updates the website automatically, and Render redeploys the servers on every push.

---

## 1. Make three test wallets

The contract needs three separate wallets: a **deployer** (owner), a **QA attestor** (used by the backend) and an **Auditor attestor** (used by audit-service). They must be different, so that no single server can anchor a record on its own.

1. Install the MetaMask browser extension and create three accounts in it ("Add account").
2. In MetaMask's network list, turn on test networks and pick **Sepolia**.
3. For each account, note down its **address** (`0x…`, safe to share) and export its **private key** (Account details → Show private key).

**Never paste a private key into code, a commit, an issue, or a chat.** Private keys only go into the secret boxes on GitHub and Render described below. This repo is public, and so are its Actions logs.

## 2. Get Sepolia test ETH

Each wallet pays a small gas fee per transaction. Get test ETH from a faucet such as Google Cloud's Web3 faucet (sign in with Google, choose Ethereum Sepolia):

- deployer: about 0.05 ETH, used once to deploy
- QA attestor and Auditor attestor: about 0.05 ETH each, used every time a record is anchored

## 3. Deploy the contract

1. In this repo, go to **Settings → Secrets and variables → Actions**.
2. Under **Secrets**, add `DEPLOYER_PRIVATE_KEY` (the deployer's private key).
3. Under **Variables**, add `QA_ATTESTOR_ADDRESS` and `AUDITOR_ATTESTOR_ADDRESS` (their **addresses**, not their keys).
4. Go to **Actions → Deploy AnchorRegistry to Sepolia → Run workflow**.
5. When it finishes, open the run and copy the line `AnchorRegistry deployed to: 0x…`. That is your **CONTRACT_ADDRESS**.

## 4. Create the database (Neon)

1. Sign up at neon.tech and create a project. It comes with a database called `neondb`.
2. Copy its connection string (`postgresql://…?sslmode=require`). That is your **DATABASE_URL**.
3. The audit-service is meant to read the database through a **read-only** user (see `audit-service/scripts/create-audit-role.sql`). After step 5 has run once, so the tables exist, open Neon's **SQL Editor** and run this, with a password of your own:

   ```sql
   CREATE ROLE audit_readonly LOGIN PASSWORD 'pick-a-long-password';
   GRANT CONNECT ON DATABASE neondb TO audit_readonly;
   GRANT USAGE ON SCHEMA public TO audit_readonly;
   GRANT SELECT ON "User", "ManufacturingRecord", "EquipmentCalibration", "RecordEvent" TO audit_readonly;
   ```

   Your **AUDIT_DATABASE_URL** is the same connection string with `audit_readonly` and that password swapped in for the user and password.

## 5. Start the servers (Render)

1. Sign up at render.com with your GitHub account and allow it to see `Minor_Project`.
2. Click **New → Blueprint**, pick this repo, and Render reads `render.yaml`.
3. It asks for the values marked secret:
   - backend: `DATABASE_URL`, `CONTRACT_ADDRESS`, `QA_ATTESTOR_PRIVATE_KEY`
   - audit-service: `AUDIT_DATABASE_URL`, `CONTRACT_ADDRESS`, `AUDITOR_ATTESTOR_PRIVATE_KEY`

   If you haven't made the read-only role yet, temporarily put the normal `DATABASE_URL` in `AUDIT_DATABASE_URL`, then swap it after step 4.3.
4. Click **Apply**. When both services are live, note their addresses, for example `https://pharmachain-backend.onrender.com` and `https://pharmachain-audit-service.onrender.com`. Opening `…/health` on each should show `"status":"ok"`.

The backend runs the database migrations and creates the four demo users on every start.

## 6. Publish the website

1. Go to **Settings → Secrets and variables → Actions → Variables** and add:
   - `VITE_API_URL`: the backend's Render address
   - `VITE_AUDIT_API_URL`: the audit-service's Render address
2. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Go to **Actions → Deploy frontend to GitHub Pages → Run workflow**.

Your site is then at **https://jenshitakota.github.io/Minor_Project/**

## Logging in

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@pharmachain.demo | demo1234 |
| Operator | operator@pharmachain.demo | demo1234 |
| QA Manager | qa@pharmachain.demo | demo1234 |
| Auditor | auditor@pharmachain.demo | demo1234 |

These passwords are public in this repo, so change them in the Admin page if the site will be shared widely.

## If something doesn't work

- **Login does nothing in Safari or on iPhone.** The website (github.io) and the servers (onrender.com) are different sites, and Safari blocks cross-site cookies by default. Chrome, Edge and Firefox work. The full fix is to put the website and the servers under one custom domain.
- **"Independent audit service unavailable".** The audit-service is still waking up. Wait a minute and log in again.
- **Anchoring fails.** Check the QA and Auditor wallets still have Sepolia ETH, and that `CONTRACT_ADDRESS` is the same on both services.
- **The site loads but shows errors.** Check that `VITE_API_URL` and `VITE_AUDIT_API_URL` have no trailing `/`, then re-run the Pages workflow.
