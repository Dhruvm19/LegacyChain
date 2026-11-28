
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface ILegacyChain {
    function withdraw() external;
}

contract AttackTest {
    ILegacyChain public target;

    bool public attackAttempted;
    bool public attackBlocked;

    constructor(address _target) {
        target = ILegacyChain(_target);
    }

    function attack() external {
        target.withdraw();
    }

    receive() external payable {
        if (!attackAttempted) {
            attackAttempted = true;

            try target.withdraw() {
                attackBlocked = false;
            } catch {
                attackBlocked = true;
            }
        }
    }
}
