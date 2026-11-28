
const { ethers, artifacts } = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
    const signers = await ethers.getSigners();

    // Select Owner and Guardian
    const owner = signers[0];
    const guardian = signers[1];

    console.log("Deploying LegacyChain...");
    console.log("Owner:", owner.address);
    console.log("Guardian:", guardian.address);

    const checkInInterval = 120;
    const challengePeriod = 60;

    const LegacyChain = await ethers.getContractFactory(
        "LegacyChain",
        owner
    );

    const legacy = await LegacyChain.deploy(
        guardian.address,
        checkInInterval,
        challengePeriod
    );

    await legacy.waitForDeployment();

    const contractAddress = await legacy.getAddress();

    // Automatically copy ABI
    const artifact = await artifacts.readArtifact("LegacyChain");

    const abiPath = path.join(
        __dirname,
        "../frontend/src/contracts/LegacyChain.json"
    );

    fs.writeFileSync(
        abiPath,
        JSON.stringify(artifact, null, 2)
    );

    // Automatically update contract address
    const configPath = path.join(
        __dirname,
        "../frontend/src/contracts/contractConfig.js"
    );

    const configContent = `
import contractData from "./LegacyChain.json";

export const CONTRACT_ADDRESS = "${contractAddress}";
export const CONTRACT_ABI = contractData.abi;
`;

    fs.writeFileSync(configPath, configContent.trim() + "\n");

    console.log("--------------------------------");
    console.log("LegacyChain deployed successfully!");
    console.log("Contract address:", contractAddress);
    console.log("Owner:", await legacy.owner());
    console.log("Guardian:", await legacy.guardian());
    console.log("Check-in interval:", await legacy.checkInInterval());
    console.log("Challenge period:", await legacy.challengePeriod());
    console.log("--------------------------------");
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
