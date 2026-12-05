import { ethers } from "hardhat";

// The contract itself now supports configurable M-of-N attestor confirmation
// (see AnchorRegistry.proposeAnchor/coSignAnchor and the requiredConfirmations
// constructor argument) - this deployment intentionally keeps the reference
// configuration at M=2, matching the two real, independently-keyed services
// that actually exist today (the main backend's QA key, audit-service's Auditor
// key). Standing up a third independently-keyed service to run with M<N in
// production is a documented, not-yet-built extension - see
// docs/technical-disclosure.md §4.10.
const REQUIRED_CONFIRMATIONS = 2;

async function main() {
  // Locally, accounts #1 and #2 are Hardhat's well-known default dev accounts (same
  // public, no-real-value test keys already used for account #0 as deployer/owner).
  // On a public network (e.g. `--network sepolia`) only the deployer's key is loaded, so
  // the two attestors' ADDRESSES must be given explicitly - their private keys stay with
  // the backend and audit-service respectively and never touch this script.
  const signers = await ethers.getSigners();
  const deployer = signers[0];
  const qaAttestor = process.env.QA_ATTESTOR_ADDRESS ?? signers[1]?.address;
  const auditorAttestor = process.env.AUDITOR_ATTESTOR_ADDRESS ?? signers[2]?.address;
  if (!qaAttestor || !auditorAttestor) {
    throw new Error(
      "Set QA_ATTESTOR_ADDRESS and AUDITOR_ATTESTOR_ADDRESS when deploying to a network with only one configured account"
    );
  }
  console.log("Deploying AnchorRegistry with owner:", deployer.address);
  console.log("  QA attestor:", qaAttestor);
  console.log("  Auditor attestor:", auditorAttestor);
  console.log("  requiredConfirmations:", REQUIRED_CONFIRMATIONS);

  const AnchorRegistry = await ethers.getContractFactory("AnchorRegistry");
  const registry = await AnchorRegistry.deploy(
    deployer.address,
    [qaAttestor, auditorAttestor],
    REQUIRED_CONFIRMATIONS
  );
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  console.log("AnchorRegistry deployed to:", address);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
