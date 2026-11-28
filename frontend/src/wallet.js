
import { ethers } from "ethers";
import {
    CONTRACT_ADDRESS,
    CONTRACT_ABI
} from "./contracts/contractConfig";

export async function connectWallet() {
    if (!window.ethereum) {
        throw new Error("MetaMask is not installed");
    }

    const accounts = await window.ethereum.request({
        method: "eth_requestAccounts"
    });

    const provider = new ethers.BrowserProvider(window.ethereum);

    const signer = await provider.getSigner();

    const network = await provider.getNetwork();

    if (Number(network.chainId) !== 31337) {
        throw new Error("Please switch MetaMask to Hardhat Local");
    }

    const contract = new ethers.Contract(
        CONTRACT_ADDRESS,
        CONTRACT_ABI,
        signer
    );

    return {
        account: accounts[0],
        provider,
        signer,
        contract
    };
}
