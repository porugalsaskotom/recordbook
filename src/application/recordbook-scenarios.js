import { createProjectScenarios } from "./project-scenarios.js";
import { createCategoryScenarios } from "./category-scenarios.js";
import { createObjectScenarios } from "./object-scenarios.js";
import { createCharacteristicScenarios } from "./characteristic-scenarios.js";
import { createScenarioTextInput } from "./scenario-text-input.js";

export function createRecordbookScenarios(dependencies) {
  const modules = [
    createProjectScenarios(dependencies),
    createCategoryScenarios(dependencies),
    createObjectScenarios(dependencies),
    createCharacteristicScenarios(dependencies)
  ];
  const textInput = createScenarioTextInput(dependencies);
  async function handleCallback(t, db, state, action, value) {
    for (const module of modules) if (await module.handle(t, db, state, action, value)) return true;
    return false;
  }
  return { textInput: textInput.handle, handleCallback };
}
