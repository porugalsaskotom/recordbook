import { startText } from "./scenario-helpers.js";

export function createCharacteristicScenarios({ scenarios, button, copy }) {
  async function handle(t, db, state, action, value) {
    if (action === "characteristic_add") {
      await scenarios.start(t, db, state, { name: "characteristic_creation", action: "characteristic_type",
        text: copy.promptCharacteristicType,
        rows: [[button(copy.characteristicTypeSingle, "characteristic_type:single")], [button(copy.characteristicTypeMultiple, "characteristic_type:multiple")]],
        messageKey: "characteristics" });
      return true;
    }
    if (action === "characteristic_type") {
      if (!["single", "multiple"].includes(value)) return true;
      await startText({ scenarios, state, t, db, action: "characteristic_add", targetType: value, targetId: null, text: copy.promptCharacteristicName });
      return true;
    }
    if (action === "value_add") {
      await startText({ scenarios, state, t, db, action, targetType: null, targetId: null, text: copy.promptValueName });
      return true;
    }
    if (action === "characteristic_delete") {
      await db.prepare("DELETE FROM characteristics WHERE id=? AND project_id=?")
        .bind(state.selected_characteristic_id, state.current_project_id).run();
      state.screen = "characteristics";
      state.selected_characteristic_id = null;
      await scenarios.clear(state);
      await scenarios.finish(t, db, state);
      return true;
    }
    return false;
  }
  return { handle };
}
