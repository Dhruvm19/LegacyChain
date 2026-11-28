
import { useState, useEffect, useCallback } from "react";
import { ethers } from "ethers";
import { connectWallet } from "./wallet";
import "./App.css";

function App() {
    const [account, setAccount] = useState("");
    const [contract, setContract] = useState(null);
    const [role, setRole] = useState("");

    const [balance, setBalance] = useState("0");
    const [shares, setShares] = useState("0");
    const [deadline, setDeadline] = useState("0");
    const [challengeTime, setChallengeTime] = useState("0");
    const [pending, setPending] = useState(false);
    const [executed, setExecuted] = useState(false);
    const [claimable, setClaimable] = useState("0");
    const [myShare, setMyShare] = useState("0");

    const [beneficiaries, setBeneficiaries] = useState([]);
    const [depositAmount, setDepositAmount] = useState("");
    const [beneficiaryAddress, setBeneficiaryAddress] = useState("");
    const [beneficiaryShare, setBeneficiaryShare] = useState("");

    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    const loadData = useCallback(async (c, wallet) => {
        const balanceWei = await c.getPlanBalance();
        const remaining = await c.getTimeUntilDeadline();
        const total = await c.totalShares();
        const count = await c.beneficiaryCount();
        const isPending = await c.successionPending();
        const isExecuted = await c.inheritanceExecuted();
        const challengeRemaining = await c.getChallengeTimeRemaining();
        const myAmount = await c.claimableAmount(wallet);
        const myBeneficiaryShare = await c.beneficiaryShares(wallet);

        setBalance(ethers.formatEther(balanceWei));
        setDeadline(remaining.toString());
        setShares((Number(total) / 100).toString());
        setPending(isPending);
        setExecuted(isExecuted);
        setChallengeTime(challengeRemaining.toString());
        setClaimable(ethers.formatEther(myAmount));
        setMyShare((Number(myBeneficiaryShare) / 100).toString());

        const list = [];

        for (let i = 0; i < Number(count); i++) {
            const address = await c.beneficiaries(i);
            const share = await c.beneficiaryShares(address);

            list.push({
                address,
                share: (Number(share) / 100).toString()
            });
        }

        setBeneficiaries(list);
    }, []);

    const refreshData = useCallback(async () => {
        if (!contract || !account) return;
        try {
            await loadData(contract, account);
        } catch (err) {
            setError(err.shortMessage || err.reason || err.message);
        }
    }, [contract, account, loadData]);

    useEffect(() => {
        if (!contract || !account) return undefined;

        let active = true;
        const refresh = async () => {
            if (!active) return;
            try {
                await loadData(contract, account);
            } catch (err) {
                if (active) setError(err.shortMessage || err.reason || err.message);
            }
        };

        let timer;
        const refreshLoop = async () => {
            await refresh();
            if (active) timer = window.setTimeout(refreshLoop, 1000);
        };
        refreshLoop();

        const handleAccountsChanged = () => window.location.reload();
        const handleChainChanged = () => window.location.reload();

        if (window.ethereum?.on) {
            window.ethereum.on("accountsChanged", handleAccountsChanged);
            window.ethereum.on("chainChanged", handleChainChanged);
        }

        return () => {
            active = false;
            window.clearTimeout(timer);
            if (window.ethereum?.removeListener) {
                window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
                window.ethereum.removeListener("chainChanged", handleChainChanged);
            }
        };
    }, [contract, account, loadData]);



    async function handleConnect() {
        try {
            setError("");
            setMessage("");

            const data = await connectWallet();
            const c = data.contract;

            const owner = await c.owner();
            const guardian = await c.guardian();

            setAccount(data.account);
            setContract(c);

            if (data.account.toLowerCase() === owner.toLowerCase()) {
                setRole("Owner");
            } else if (data.account.toLowerCase() === guardian.toLowerCase()) {
                setRole("Guardian");
            } else {
                const share = await c.beneficiaryShares(data.account);
                setRole(share > 0n ? "Beneficiary" : "Visitor");
            }

            await loadData(c, data.account);
        } catch (err) {
            setError(err.shortMessage || err.message);
        }
    }

    async function handleTransaction(action, successMessage) {
        try {
            setLoading(true);
            setError("");
            setMessage("");

            const tx = await action();
            await tx.wait();

            await loadData(contract, account);
            setMessage(successMessage);
        } catch (err) {
            setError(err.shortMessage || err.reason || err.message);
        } finally {
            setLoading(false);
        }
    }

    async function deposit() {
        if (!depositAmount || Number(depositAmount) <= 0) {
            setError("Enter a valid ETH amount.");
            return;
        }

        await handleTransaction(
            () => contract.deposit({
                value: ethers.parseEther(depositAmount)
            }),
            "ETH deposited successfully."
        );

        setDepositAmount("");
    }

    async function addBeneficiary() {
        if (!ethers.isAddress(beneficiaryAddress)) {
            setError("Enter a valid wallet address.");
            return;
        }

        const percentage = Number(beneficiaryShare);

        if (!Number.isInteger(percentage) || percentage <= 0 || percentage > 100) {
            setError("Enter a whole percentage between 1 and 100.");
            return;
        }

        await handleTransaction(
            () => contract.setBeneficiary(
                beneficiaryAddress,
                percentage * 100
            ),
            "Beneficiary added or updated successfully."
        );

        setBeneficiaryAddress("");
        setBeneficiaryShare("");
    }

    async function removeBeneficiary(address) {
        await handleTransaction(
            () => contract.removeBeneficiary(address),
            "Beneficiary removed successfully."
        );
    }

    async function checkIn() {
        await handleTransaction(
            () => contract.checkIn(),
            "Check-in completed successfully."
        );
    }

    async function confirmInactivity() {
        await handleTransaction(
            () => contract.confirmInactivity(),
            "Inactivity confirmed. Challenge period has started."
        );
    }

    async function executeInheritance() {
        await handleTransaction(
            () => contract.executeInheritance(),
            "Inheritance executed. Beneficiaries can now withdraw."
        );
    }

    async function withdraw() {
        await handleTransaction(
            () => contract.withdraw(),
            "Your inheritance has been withdrawn successfully."
        );
    }

    function formatTime(seconds) {
        const total = Math.max(0, Number(seconds) || 0);
        const days = Math.floor(total / 86400);
        const hours = Math.floor((total % 86400) / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const secs = total % 60;

        if (days > 0) {
            return `${days}d ${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
        }
        return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }

    return (
        <div className="app">
            <header>
                <div>
                    <h1>LegacyChain</h1>
                    <p>Decentralized Digital Inheritance Platform</p>
                </div>

                <button onClick={handleConnect} disabled={loading}>
                    {account ? "Connected" : "Connect MetaMask"}
                </button>
            </header>

            <main>
                {error && <div className="error">{error}</div>}
                {message && <div className="success">{message}</div>}

                {!account ? (
                    <section className="card">
                        <h2>Welcome to LegacyChain</h2>
                        <p>Connect your MetaMask wallet to continue.</p>
                    </section>
                ) : (
                    <>
                        <section className="card">
                            <h2>Account Overview</h2>
                            <p className="wallet">Wallet: {account}</p>
                            <p>Role: <strong>{role}</strong></p>

                            <div className="grid">
                                <div>
                                    <p>Contract Balance</p>
                                    <div className="stat">
                                        {Number(balance).toFixed(4)} ETH
                                    </div>
                                </div>

                                <div>
                                    <p>Allocated Shares</p>
                                    <div className="stat">{shares}%</div>
                                </div>
                            </div>

                            <p>
                                Succession Status:{" "}
                                <strong>
                                    {executed ? "Executed" : pending ? "Challenge Period" : "Active"}
                                </strong>
                            </p>

                            <button onClick={refreshData} disabled={loading}>
                                Refresh Data
                            </button>
                        </section>

                        {role === "Owner" && (
                            <>
                                <section className="card">
                                    <h2>Deposit ETH</h2>
                                    <label>Amount in ETH</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="any"
                                        value={depositAmount}
                                        onChange={(e) => setDepositAmount(e.target.value)}
                                        placeholder="Enter ETH amount"
                                    />
                                    <button onClick={deposit} disabled={loading}>
                                        Deposit ETH
                                    </button>
                                </section>

                                <section className="card">
                                    <h2>Manage Beneficiaries</h2>

                                    <label>Beneficiary Wallet Address</label>
                                    <input
                                        value={beneficiaryAddress}
                                        onChange={(e) => setBeneficiaryAddress(e.target.value)}
                                        placeholder="0x..."
                                    />

                                    <label>Share Percentage</label>
                                    <input
                                        type="number"
                                        min="1"
                                        max="100"
                                        step="1"
                                        value={beneficiaryShare}
                                        onChange={(e) => setBeneficiaryShare(e.target.value)}
                                        placeholder="Example: 50"
                                    />

                                    <button onClick={addBeneficiary} disabled={loading}>
                                        Add / Update Beneficiary
                                    </button>

                                    <h3>Registered Beneficiaries</h3>

                                    {beneficiaries.length === 0 ? (
                                        <p>No beneficiaries added yet.</p>
                                    ) : (
                                        beneficiaries.map((b) => (
                                            <div className="card" key={b.address}>
                                                <p className="wallet">{b.address}</p>
                                                <p>Share: {b.share}%</p>
                                                <button
                                                    onClick={() => removeBeneficiary(b.address)}
                                                    disabled={loading}
                                                >
                                                    Remove
                                                </button>
                                            </div>
                                        ))
                                    )}
                                </section>

                                <section className="card">
                                    <h2>Owner Check-in</h2>
                                    <p>Live time until check-in deadline:</p>
                                    <div className="stat">{formatTime(deadline)}</div>
                                    <button
                                        onClick={checkIn}
                                        disabled={loading || executed}
                                    >
                                        Complete Check-in
                                    </button>
                                    {pending && (
                                        <p>You can check in before the challenge period expires to cancel succession.</p>
                                    )}
                                </section>
                            </>
                        )}

                        {role === "Guardian" && (
                            <section className="card">
                                <h2>Guardian Dashboard</h2>

                                <p>Live check-in deadline remaining:</p>
                                <div className="stat">{formatTime(deadline)}</div>

                                {!pending && !executed && (
                                    <button
                                        onClick={confirmInactivity}
                                        disabled={loading || Number(deadline) > 0}
                                    >
                                        Confirm Inactivity
                                    </button>
                                )}

                                {pending && (
                                    <>
                                        <p>Live challenge period remaining:</p>
                                        <div className="stat">{formatTime(challengeTime)}</div>

                                        <button
                                            onClick={executeInheritance}
                                            disabled={loading || Number(challengeTime) > 0}
                                        >
                                            Execute Inheritance
                                        </button>
                                    </>
                                )}

                                {executed && <p>Inheritance has already been executed.</p>}
                            </section>
                        )}

                        {role === "Beneficiary" && (
                            <section className="card">
                                <h2>Beneficiary Dashboard</h2>
                                <p>Your registered share: <strong>{myShare}%</strong></p>
                                <p>Amount available to withdraw:</p>
                                <div className="stat">{Number(claimable).toFixed(6)} ETH</div>

                                <button
                                    onClick={withdraw}
                                    disabled={loading || !executed || Number(claimable) <= 0}
                                >
                                    Withdraw Inheritance
                                </button>

                                {!executed && (
                                    <p>Withdrawal will become available after inheritance execution.</p>
                                )}
                            </section>
                        )}

                        {role === "Visitor" && (
                            <section className="card">
                                <h2>Visitor</h2>
                                <p>This wallet is not registered as the owner, guardian or a beneficiary.</p>
                            </section>
                        )}
                    </>
                )}
            </main>

            {loading && (
                <p style={{ textAlign: "center" }}>
                    Waiting for transaction confirmation...
                </p>
            )}
        </div>
    );
}

export default App;
