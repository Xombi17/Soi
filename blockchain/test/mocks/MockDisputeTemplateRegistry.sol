// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    IDisputeTemplateRegistry
} from "@kleros/kleros-v2-contracts/arbitration/interfaces/IDisputeTemplateRegistry.sol";

contract MockDisputeTemplateRegistry is IDisputeTemplateRegistry {
    uint256 public calls;
    string public lastTag;
    string public lastData;
    string public lastMappings;

    function setDisputeTemplate(
        string memory templateTag,
        string memory templateData,
        string memory templateDataMappings
    ) external override returns (uint256 templateId) {
        templateId = calls++;
        lastTag = templateTag;
        lastData = templateData;
        lastMappings = templateDataMappings;
        emit DisputeTemplate(templateId, templateTag, templateData, templateDataMappings);
    }
}
