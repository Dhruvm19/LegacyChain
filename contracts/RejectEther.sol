
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface ILegacyWithdraw {
    function withdraw() external;
    function withdrawTo(address payable recipient) external;
}

contract RejectEther {
    ILegacyWithdraw public target;

    constructor(address _target) {
        target = ILegacyWithdraw(_target);
    }

    function claim() external {
        target.withdraw();
    }

    function claimTo(address payable recipient) external {
        target.withdrawTo(recipient);
    }

    receive() external payable {
        revert("Ether rejected");
    }
}
