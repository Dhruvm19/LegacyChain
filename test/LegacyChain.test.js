
const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("LegacyChain", function () {

    let legacy;
    let owner;
    let guardian;
    let beneficiary1;
    let beneficiary2;
    let outsider;

    const ONE_ETH = ethers.parseEther("1");

    beforeEach(async function () {
        [owner, guardian, beneficiary1, beneficiary2, outsider] =
            await ethers.getSigners();

        const LegacyChain = await ethers.getContractFactory("LegacyChain");

        legacy = await LegacyChain.deploy(
            guardian.address,
            3600,
            600
        );

        await legacy.waitForDeployment();
    });

    describe("Deployment", function () {

        it("Should set the correct owner and guardian", async function () {
            expect(await legacy.owner()).to.equal(owner.address);
            expect(await legacy.guardian()).to.equal(guardian.address);
        });

        it("Should set the correct timing values", async function () {
            expect(await legacy.checkInInterval()).to.equal(3600);
            expect(await legacy.challengePeriod()).to.equal(600);
        });

    });

    describe("Deposits", function () {

        it("Owner should deposit ETH", async function () {
            await legacy.deposit({ value: ONE_ETH });

            expect(await legacy.getPlanBalance()).to.equal(ONE_ETH);
        });

        it("Other users cannot deposit", async function () {
            await expect(
                legacy.connect(outsider).deposit({ value: ONE_ETH })
            ).to.be.revertedWith("Only owner can call");
        });

    });

    describe("Beneficiaries", function () {

        it("Owner can add beneficiaries", async function () {
            await legacy.setBeneficiary(beneficiary1.address, 5000);
            await legacy.setBeneficiary(beneficiary2.address, 5000);

            expect(await legacy.totalShares()).to.equal(10000);
            expect(await legacy.beneficiaryCount()).to.equal(2);
        });

        it("Should reject shares exceeding 100 percent", async function () {
            await legacy.setBeneficiary(beneficiary1.address, 6000);

            await expect(
                legacy.setBeneficiary(beneficiary2.address, 5000)
            ).to.be.revertedWith("Total shares exceed 100 percent");
        });

        it("Owner can update beneficiary shares", async function () {
            await legacy.setBeneficiary(beneficiary1.address, 4000);
            await legacy.setBeneficiary(beneficiary1.address, 6000);

            expect(
                await legacy.getBeneficiaryShare(beneficiary1.address)
            ).to.equal(6000);
        });

        it("Owner can remove a beneficiary", async function () {
            await legacy.setBeneficiary(beneficiary1.address, 5000);
            await legacy.removeBeneficiary(beneficiary1.address);

            expect(await legacy.beneficiaryCount()).to.equal(0);
            expect(await legacy.totalShares()).to.equal(0);
        });

    });

    describe("Check-in and Guardian", function () {

        it("Owner can check in", async function () {
            await expect(legacy.checkIn()).to.emit(legacy, "CheckInCompleted");
        });

        it("Outsider cannot confirm inactivity", async function () {
            await expect(
                legacy.connect(outsider).confirmInactivity()
            ).to.be.revertedWith("Only guardian can call");
        });

        it("Guardian cannot confirm inactivity before deadline", async function () {
            await legacy.deposit({ value: ONE_ETH });
            await legacy.setBeneficiary(beneficiary1.address, 10000);

            await expect(
                legacy.connect(guardian).confirmInactivity()
            ).to.be.revertedWith("Check-in deadline not reached");
        });

    });

    describe("Succession workflow", function () {

        async function prepareSuccession() {
            await legacy.deposit({ value: ONE_ETH });

            await legacy.setBeneficiary(beneficiary1.address, 5000);
            await legacy.setBeneficiary(beneficiary2.address, 5000);

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.connect(guardian).confirmInactivity();
        }

        it("Guardian can initiate succession after deadline", async function () {
            await legacy.deposit({ value: ONE_ETH });

            await legacy.setBeneficiary(beneficiary1.address, 10000);

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await expect(
                legacy.connect(guardian).confirmInactivity()
            ).to.emit(legacy, "SuccessionInitiated");

            expect(await legacy.successionPending()).to.equal(true);
        });

        it("Owner can cancel succession during challenge period", async function () {
            await prepareSuccession();

            await legacy.checkIn();

            expect(await legacy.successionPending()).to.equal(false);
        });

        it("Owner cannot cancel after challenge period", async function () {
            await prepareSuccession();

            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            await expect(
                legacy.checkIn()
            ).to.be.revertedWith("Challenge period has expired");
        });

        it("Inheritance cannot execute before challenge period ends", async function () {
            await prepareSuccession();

            await expect(
                legacy.executeInheritance()
            ).to.be.revertedWith("Challenge period is not over");
        });

        it("Inheritance executes after challenge period", async function () {
            await prepareSuccession();

            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            await expect(
                legacy.executeInheritance()
            ).to.emit(legacy, "InheritanceExecuted");

            expect(await legacy.inheritanceExecuted()).to.equal(true);
        });

    });

    describe("Withdrawals", function () {

        it("Beneficiaries can withdraw their allocated ETH", async function () {
            await legacy.deposit({ value: ONE_ETH });

            await legacy.setBeneficiary(beneficiary1.address, 5000);
            await legacy.setBeneficiary(beneficiary2.address, 5000);

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.connect(guardian).confirmInactivity();

            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.executeInheritance();

            expect(
                await legacy.getClaimableAmount(beneficiary1.address)
            ).to.equal(ethers.parseEther("0.5"));

            await legacy.connect(beneficiary1).withdraw();

            expect(
                await legacy.getClaimableAmount(beneficiary1.address)
            ).to.equal(0);
        });

        it("Non-beneficiary cannot withdraw", async function () {
            await legacy.deposit({ value: ONE_ETH });
            await legacy.setBeneficiary(beneficiary1.address, 10000);

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.connect(guardian).confirmInactivity();

            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.executeInheritance();

            await expect(
                legacy.connect(outsider).withdraw()
            ).to.be.revertedWith("Nothing to withdraw");
        });

    });

    describe("Additional Edge Cases and Security", function () {

        it("Should reject zero ETH deposits", async function () {
            await expect(
                legacy.deposit({ value: 0 })
            ).to.be.revertedWith("Deposit must be greater than zero");
        });

        it("Should reject zero address as beneficiary", async function () {
            await expect(
                legacy.setBeneficiary(ethers.ZeroAddress, 5000)
            ).to.be.revertedWith("Invalid beneficiary");
        });

        it("Should reject owner as beneficiary", async function () {
            await expect(
                legacy.setBeneficiary(owner.address, 5000)
            ).to.be.revertedWith("Owner cannot be beneficiary");
        });

        it("Should reject guardian as beneficiary", async function () {
            await expect(
                legacy.setBeneficiary(guardian.address, 5000)
            ).to.be.revertedWith("Guardian cannot be beneficiary");
        });

        it("Should enforce maximum of 20 beneficiaries", async function () {
            for (let i = 0; i < 20; i++) {
                const address = ethers.Wallet.createRandom().address;
                await legacy.setBeneficiary(address, 500);
            }

            expect(await legacy.beneficiaryCount()).to.equal(20);

            const extraAddress = ethers.Wallet.createRandom().address;

            await expect(
                legacy.setBeneficiary(extraAddress, 1)
            ).to.be.revertedWith("Beneficiary limit reached");
        });

        it("Should prevent outsider from adding beneficiaries", async function () {
            await expect(
                legacy.connect(outsider).setBeneficiary(
                    beneficiary1.address,
                    5000
                )
            ).to.be.revertedWith("Only owner can call");
        });

        it("Should prevent outsider from removing beneficiaries", async function () {
            await legacy.setBeneficiary(beneficiary1.address, 5000);

            await expect(
                legacy.connect(outsider).removeBeneficiary(
                    beneficiary1.address
                )
            ).to.be.revertedWith("Only owner can call");
        });

        it("Should allow owner to replace guardian", async function () {
            await legacy.updateGuardian(outsider.address);

            expect(await legacy.guardian()).to.equal(outsider.address);
        });

        it("Should reject owner as replacement guardian", async function () {
            await expect(
                legacy.updateGuardian(owner.address)
            ).to.be.revertedWith("Guardian cannot be owner");
        });

        it("Should reject beneficiary as replacement guardian", async function () {
            await legacy.setBeneficiary(beneficiary1.address, 5000);

            await expect(
                legacy.updateGuardian(beneficiary1.address)
            ).to.be.revertedWith("Guardian cannot be beneficiary");
        });

        it("Should reject zero address as replacement guardian", async function () {
            await expect(
                legacy.updateGuardian(ethers.ZeroAddress)
            ).to.be.revertedWith("Invalid guardian");
        });

        it("Should allow only the new guardian to confirm inactivity", async function () {
            await legacy.deposit({ value: ONE_ETH });
            await legacy.setBeneficiary(beneficiary1.address, 10000);

            await legacy.updateGuardian(outsider.address);

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await expect(
                legacy.connect(guardian).confirmInactivity()
            ).to.be.revertedWith("Only guardian can call");

            await expect(
                legacy.connect(outsider).confirmInactivity()
            ).to.emit(legacy, "SuccessionInitiated");
        });

        it("Should reset check-in timestamp when timing is updated", async function () {
            const oldTime = await legacy.lastCheckIn();

            await expect(
                legacy.updateTiming(7200, 1200)
            ).to.emit(legacy, "TimingUpdated");

            expect(await legacy.checkInInterval()).to.equal(7200);
            expect(await legacy.challengePeriod()).to.equal(1200);
            expect(await legacy.lastCheckIn()).to.be.greaterThanOrEqual(oldTime);
        });

        it("Should reject zero check-in interval", async function () {
            await expect(
                legacy.updateTiming(0, 600)
            ).to.be.revertedWith("Invalid check-in interval");
        });

        it("Should reject zero challenge period", async function () {
            await expect(
                legacy.updateTiming(3600, 0)
            ).to.be.revertedWith("Invalid challenge period");
        });

        it("Should reject succession when shares do not total 100 percent", async function () {
            await legacy.deposit({ value: ONE_ETH });
            await legacy.setBeneficiary(beneficiary1.address, 5000);

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await expect(
                legacy.connect(guardian).confirmInactivity()
            ).to.be.revertedWith("Shares must total 100 percent");
        });

        it("Should reject succession when no funds are deposited", async function () {
            await legacy.setBeneficiary(beneficiary1.address, 10000);

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await expect(
                legacy.connect(guardian).confirmInactivity()
            ).to.be.revertedWith("No funds to inherit");
        });

        it("Should prevent withdrawal before inheritance execution", async function () {
            await expect(
                legacy.connect(beneficiary1).withdraw()
            ).to.be.revertedWith("Inheritance not executed");
        });

        it("Should prevent inheritance from executing twice", async function () {
            await legacy.deposit({ value: ONE_ETH });
            await legacy.setBeneficiary(beneficiary1.address, 10000);

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.connect(guardian).confirmInactivity();

            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.executeInheritance();

            await expect(
                legacy.executeInheritance()
            ).to.be.revertedWith("Inheritance already executed");
        });

        it("Should prevent beneficiary from withdrawing twice", async function () {
            await legacy.deposit({ value: ONE_ETH });
            await legacy.setBeneficiary(beneficiary1.address, 10000);

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.connect(guardian).confirmInactivity();

            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.executeInheritance();

            await legacy.connect(beneficiary1).withdraw();

            await expect(
                legacy.connect(beneficiary1).withdraw()
            ).to.be.revertedWith("Nothing to withdraw");
        });

        it("Should distribute rounding remainder without losing ETH", async function () {
            await legacy.deposit({ value: ONE_ETH });

            await legacy.setBeneficiary(beneficiary1.address, 3333);
            await legacy.setBeneficiary(beneficiary2.address, 3333);
            await legacy.setBeneficiary(outsider.address, 3334);

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.connect(guardian).confirmInactivity();

            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.executeInheritance();

            const amount1 = await legacy.getClaimableAmount(beneficiary1.address);
            const amount2 = await legacy.getClaimableAmount(beneficiary2.address);
            const amount3 = await legacy.getClaimableAmount(outsider.address);

            expect(amount1 + amount2 + amount3).to.equal(ONE_ETH);
        });

    });

    describe("Reentrancy Attack Protection", function () {

        it("Should block a malicious reentrant withdrawal", async function () {

            const LegacyChain = await ethers.getContractFactory("LegacyChain");

            const legacy = await LegacyChain.deploy(
                guardian.address,
                3600,
                600
            );

            await legacy.waitForDeployment();

            const AttackTest = await ethers.getContractFactory("AttackTest");

            const attack = await AttackTest.deploy(
                await legacy.getAddress()
            );

            await attack.waitForDeployment();

            const attackAddress = await attack.getAddress();

            // Give the attack contract 100% inheritance share.
            await legacy.setBeneficiary(attackAddress, 10000);

            // Deposit ETH into LegacyChain.
            await legacy.deposit({
                value: ethers.parseEther("1")
            });

            // Move time beyond the check-in deadline.
            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            // Guardian initiates succession.
            await legacy.connect(guardian).confirmInactivity();

            // Move time beyond the challenge period.
            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            // Execute inheritance.
            await legacy.executeInheritance();

            // Attack contract attempts withdrawal.
            await attack.attack();

            // Verify reentrant call was blocked.
            expect(await attack.attackAttempted()).to.equal(true);
            expect(await attack.attackBlocked()).to.equal(true);

            // Verify the original withdrawal completed exactly once.
            expect(
                await ethers.provider.getBalance(attackAddress)
            ).to.equal(ethers.parseEther("1"));

            expect(
                await legacy.getClaimableAmount(attackAddress)
            ).to.equal(0);

            expect(
                await legacy.getPlanBalance()
            ).to.equal(0);
        });

    });

    describe("Failed ETH Transfer Protection", function () {

        it("Should preserve beneficiary funds when ETH transfer fails", async function () {

            // Deploy LegacyChain
            const LegacyChain = await ethers.getContractFactory("LegacyChain");

            const legacy = await LegacyChain.deploy(
                guardian.address,
                3600,
                600
            );

            await legacy.waitForDeployment();

            // Deploy a beneficiary contract that rejects ETH
            const RejectEther = await ethers.getContractFactory("RejectEther");

            const rejectEther = await RejectEther.deploy(
                await legacy.getAddress()
            );

            await rejectEther.waitForDeployment();

            const rejectAddress = await rejectEther.getAddress();

            // Register rejecting contract as beneficiary
            await legacy.setBeneficiary(rejectAddress, 10000);

            // Deposit 1 ETH
            await legacy.deposit({
                value: ethers.parseEther("1")
            });

            // Pass check-in deadline
            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            // Guardian confirms inactivity
            await legacy.connect(guardian).confirmInactivity();

            // Pass challenge period
            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            // Execute inheritance
            await legacy.executeInheritance();

            // Confirm beneficiary has 1 ETH available
            expect(
                await legacy.getClaimableAmount(rejectAddress)
            ).to.equal(ethers.parseEther("1"));

            // Attempt withdrawal; receiving contract rejects ETH
            await expect(
                rejectEther.claim()
            ).to.be.revertedWith("Withdrawal failed");

            // Claimable amount must remain unchanged
            expect(
                await legacy.getClaimableAmount(rejectAddress)
            ).to.equal(ethers.parseEther("1"));

            // Funds must remain in LegacyChain
            expect(
                await legacy.getPlanBalance()
            ).to.equal(ethers.parseEther("1"));
        });

    });

    describe("Alternative Withdrawal", function () {

        it("Should allow beneficiary to redirect ETH to another wallet", async function () {

            const LegacyChain = await ethers.getContractFactory("LegacyChain");

            const legacy = await LegacyChain.deploy(
                guardian.address,
                3600,
                600
            );

            await legacy.waitForDeployment();

            const RejectEther = await ethers.getContractFactory("RejectEther");

            const rejectEther = await RejectEther.deploy(
                await legacy.getAddress()
            );

            await rejectEther.waitForDeployment();

            const rejectAddress = await rejectEther.getAddress();

            await legacy.setBeneficiary(rejectAddress, 10000);

            await legacy.deposit({
                value: ethers.parseEther("1")
            });

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.connect(guardian).confirmInactivity();

            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.executeInheritance();

            const balanceBefore = await ethers.provider.getBalance(
                beneficiary1.address
            );

            await expect(
                rejectEther.claimTo(beneficiary1.address)
            ).to.emit(legacy, "WithdrawalRedirected");

            const balanceAfter = await ethers.provider.getBalance(
                beneficiary1.address
            );

            expect(balanceAfter - balanceBefore).to.equal(
                ethers.parseEther("1")
            );

            expect(
                await legacy.getClaimableAmount(rejectAddress)
            ).to.equal(0);
        });

        it("Should reject zero address as withdrawal recipient", async function () {

            const LegacyChain = await ethers.getContractFactory("LegacyChain");

            const legacy = await LegacyChain.deploy(
                guardian.address,
                3600,
                600
            );

            await legacy.waitForDeployment();

            const RejectEther = await ethers.getContractFactory("RejectEther");

            const rejectEther = await RejectEther.deploy(
                await legacy.getAddress()
            );

            await rejectEther.waitForDeployment();

            const rejectAddress = await rejectEther.getAddress();

            await legacy.setBeneficiary(rejectAddress, 10000);

            await legacy.deposit({
                value: ethers.parseEther("1")
            });

            await ethers.provider.send("evm_increaseTime", [3601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.connect(guardian).confirmInactivity();

            await ethers.provider.send("evm_increaseTime", [601]);
            await ethers.provider.send("evm_mine", []);

            await legacy.executeInheritance();

            await expect(
                rejectEther.claimTo(ethers.ZeroAddress)
            ).to.be.revertedWith("Invalid recipient");

            expect(
                await legacy.getClaimableAmount(rejectAddress)
            ).to.equal(ethers.parseEther("1"));
        });

    });

});
