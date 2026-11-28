
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract LegacyChain is ReentrancyGuard {

    // -------------------- STATE VARIABLES --------------------

    address public owner;
    address public guardian;

    uint256 public checkInInterval;
    uint256 public challengePeriod;
    uint256 public lastCheckIn;
    uint256 public challengeEndsAt;

    uint256 public constant TOTAL_SHARES = 10000;
    uint256 public constant MAX_BENEFICIARIES = 20;

    bool public successionPending;
    bool public inheritanceExecuted;

    address[] public beneficiaries;

    mapping(address => uint256) public beneficiaryShares;
    mapping(address => uint256) public claimableAmount;

    // -------------------- EVENTS --------------------

    event Deposited(address indexed owner, uint256 amount);

    event CheckInCompleted(uint256 timestamp);

    event BeneficiaryUpdated(
        address indexed beneficiary,
        uint256 share
    );

    event BeneficiaryRemoved(address indexed beneficiary);

    event GuardianUpdated(address indexed guardian);

    event TimingUpdated(
        uint256 checkInInterval,
        uint256 challengePeriod
    );

    event SuccessionInitiated(uint256 challengeEndsAt);

    event SuccessionCancelled();

    event InheritanceExecuted(uint256 totalAmount);

    event Withdrawal(
        address indexed beneficiary,
        uint256 amount
    );
    event WithdrawalRedirected(
    address indexed beneficiary,
    address indexed recipient,
    uint256 amount);

    // -------------------- MODIFIERS --------------------

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can call");
        _;
    }

    modifier onlyGuardian() {
        require(msg.sender == guardian, "Only guardian can call");
        _;
    }

    modifier planActive() {
        require(!successionPending, "Succession is pending");
        require(!inheritanceExecuted, "Inheritance already executed");
        _;
    }

    // -------------------- CONSTRUCTOR --------------------

    constructor(
        address _guardian,
        uint256 _checkInInterval,
        uint256 _challengePeriod
    ) {
        require(_guardian != address(0), "Invalid guardian");
        require(_guardian != msg.sender, "Guardian cannot be owner");
        require(_checkInInterval > 0, "Invalid check-in interval");
        require(_challengePeriod > 0, "Invalid challenge period");

        owner = msg.sender;
        guardian = _guardian;

        checkInInterval = _checkInInterval;
        challengePeriod = _challengePeriod;

        lastCheckIn = block.timestamp;
    }

    // -------------------- DEPOSIT --------------------

    function deposit() external payable onlyOwner planActive {
        require(msg.value > 0, "Deposit must be greater than zero");

        emit Deposited(msg.sender, msg.value);
    }

    // -------------------- BENEFICIARY MANAGEMENT --------------------

    function setBeneficiary(
        address _beneficiary,
        uint256 _share
    ) external onlyOwner planActive {

        require(_beneficiary != address(0), "Invalid beneficiary");
        require(_beneficiary != owner, "Owner cannot be beneficiary");
        require(_beneficiary != guardian, "Guardian cannot be beneficiary");

        require(
            _share > 0 && _share <= TOTAL_SHARES,
            "Invalid share"
        );

        uint256 oldShare = beneficiaryShares[_beneficiary];

        if (oldShare == 0) {
            require(
                beneficiaries.length < MAX_BENEFICIARIES,
                "Beneficiary limit reached"
            );

            beneficiaries.push(_beneficiary);
        }

        require(
            totalShares() - oldShare + _share <= TOTAL_SHARES,
            "Total shares exceed 100 percent"
        );

        beneficiaryShares[_beneficiary] = _share;

        emit BeneficiaryUpdated(_beneficiary, _share);
    }

    function removeBeneficiary(
        address _beneficiary
    ) external onlyOwner planActive {

        require(
            beneficiaryShares[_beneficiary] > 0,
            "Not a beneficiary"
        );

        delete beneficiaryShares[_beneficiary];

        for (uint256 i = 0; i < beneficiaries.length; i++) {
            if (beneficiaries[i] == _beneficiary) {

                beneficiaries[i] =
                    beneficiaries[beneficiaries.length - 1];

                beneficiaries.pop();

                break;
            }
        }

        emit BeneficiaryRemoved(_beneficiary);
    }

    function totalShares() public view returns (uint256 total) {

        for (uint256 i = 0; i < beneficiaries.length; i++) {
            total += beneficiaryShares[beneficiaries[i]];
        }
    }

    function beneficiaryCount() external view returns (uint256) {
        return beneficiaries.length;
    }

    function getBeneficiaries()
        external
        view
        returns (address[] memory)
    {
        return beneficiaries;
    }

    // -------------------- OWNER CHECK-IN --------------------

    function checkIn() external onlyOwner {

        require(
            !inheritanceExecuted,
            "Inheritance already executed"
        );

        if (successionPending) {

            require(
                block.timestamp < challengeEndsAt,
                "Challenge period has expired"
            );

            successionPending = false;
            challengeEndsAt = 0;

            emit SuccessionCancelled();
        }

        lastCheckIn = block.timestamp;

        emit CheckInCompleted(block.timestamp);
    }

    // -------------------- GUARDIAN MANAGEMENT --------------------

    function updateGuardian(
        address _newGuardian
    ) external onlyOwner planActive {

        require(_newGuardian != address(0), "Invalid guardian");

        require(
            _newGuardian != owner,
            "Guardian cannot be owner"
        );

        require(
            beneficiaryShares[_newGuardian] == 0,
            "Guardian cannot be beneficiary"
        );

        guardian = _newGuardian;

        emit GuardianUpdated(_newGuardian);
    }

    // -------------------- TIMING MANAGEMENT --------------------

    function updateTiming(
        uint256 _checkInInterval,
        uint256 _challengePeriod
    ) external onlyOwner planActive {

        require(
            _checkInInterval > 0,
            "Invalid check-in interval"
        );

        require(
            _challengePeriod > 0,
            "Invalid challenge period"
        );

        checkInInterval = _checkInInterval;
        challengePeriod = _challengePeriod;

        lastCheckIn = block.timestamp;

        emit TimingUpdated(
            _checkInInterval,
            _challengePeriod
        );
    }

    // -------------------- INACTIVITY CONFIRMATION --------------------

    function confirmInactivity()
        external
        onlyGuardian
        planActive
    {

        require(
            block.timestamp >= lastCheckIn + checkInInterval,
            "Check-in deadline not reached"
        );

        require(
            totalShares() == TOTAL_SHARES,
            "Shares must total 100 percent"
        );

        require(
            beneficiaries.length > 0,
            "No beneficiaries"
        );

        require(
            address(this).balance > 0,
            "No funds to inherit"
        );

        successionPending = true;

        challengeEndsAt = block.timestamp + challengePeriod;

        emit SuccessionInitiated(challengeEndsAt);
    }

    // -------------------- INHERITANCE EXECUTION --------------------

    function executeInheritance() external {

        require(
            !inheritanceExecuted,
            "Inheritance already executed"
        );

        require(
            successionPending,
            "No pending succession"
        );

        require(
            block.timestamp >= challengeEndsAt,
            "Challenge period is not over"
        );

        uint256 totalBalance = address(this).balance;
        uint256 remaining = totalBalance;

        inheritanceExecuted = true;
        successionPending = false;

        for (uint256 i = 0; i < beneficiaries.length; i++) {

            address beneficiary = beneficiaries[i];

            uint256 amount;

            if (i == beneficiaries.length - 1) {

                // Last beneficiary receives any rounding remainder.
                amount = remaining;

            } else {

                amount =
                    (totalBalance * beneficiaryShares[beneficiary])
                    / TOTAL_SHARES;

                remaining -= amount;
            }

            claimableAmount[beneficiary] = amount;
        }

        emit InheritanceExecuted(totalBalance);
    }

    // -------------------- BENEFICIARY WITHDRAWAL --------------------

    function withdraw() external nonReentrant {

        require(
            inheritanceExecuted,
            "Inheritance not executed"
        );

        uint256 amount = claimableAmount[msg.sender];

        require(
            amount > 0,
            "Nothing to withdraw"
        );

        // Effects before interaction.
        claimableAmount[msg.sender] = 0;

        (bool success, ) =
            payable(msg.sender).call{value: amount}("");

        require(success, "Withdrawal failed");

        emit Withdrawal(msg.sender, amount);
    }  
    
        function withdrawTo(address payable recipient) external nonReentrant {
        require(inheritanceExecuted, "Inheritance not executed");
        require(recipient != address(0), "Invalid recipient");

        uint256 amount = claimableAmount[msg.sender];

        require(amount > 0, "Nothing to withdraw");

        // Clear the claim before transferring ETH.
        claimableAmount[msg.sender] = 0;

        (bool success, ) = recipient.call{value: amount}("");

        require(success, "Withdrawal failed");

        emit WithdrawalRedirected(msg.sender, recipient, amount);
    }
    

    

    // -------------------- VIEW FUNCTIONS --------------------

    function getPlanBalance()
        external
        view
        returns (uint256)
    {
        return address(this).balance;
    }

    function getTimeUntilDeadline()
        external
        view
        returns (uint256)
    {
        uint256 deadline = lastCheckIn + checkInInterval;

        if (block.timestamp >= deadline) {
            return 0;
        }

        return deadline - block.timestamp;
    }

    function getChallengeTimeRemaining()
        external
        view
        returns (uint256)
    {
        if (
            !successionPending ||
            block.timestamp >= challengeEndsAt
        ) {
            return 0;
        }

        return challengeEndsAt - block.timestamp;
    }

    function getBeneficiaryShare(
        address _beneficiary
    ) external view returns (uint256) {

        return beneficiaryShares[_beneficiary];
    }

    function getClaimableAmount(
        address _beneficiary
    ) external view returns (uint256) {

        return claimableAmount[_beneficiary];
    }
}
