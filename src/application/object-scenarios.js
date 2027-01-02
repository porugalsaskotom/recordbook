import { startText } from "./scenario-helpers.js";

export function createObjectScenarios({ scenarios, button, copy }) {
  async function handle(t, db, state, action, value) {
    if (action === "mixed_add") {
      await scenarios.start(t, db, state, { name: "mixed_item_creation", action, text: copy.promptMixedItemType,
        rows: [[button(copy.mixedItemCategory, "mixed_category")], [button(copy.mixedItemObject, "mixed_object")]] });
      return true;
    }
    if (action === "mixed_category") {
      await scenarios.step(t, db, state, { action: "category_type", text: copy.promptNestedCategoryType,
        rows: [[button(copy.categoryTypeCategories, "category_type:categories")], [button(copy.categoryTypeObjects, "category_type:objects")]] });
      return true;
    }
    if (action === "mixed_object" || action === "object_add") {
      await startText({ scenarios, state, t, db, action: "object_add", targetType: null, targetId: null, text: copy.promptAddObject });
      return true;
    }
    if (action === "quantity_add") {
      await startText({ scenarios, state, t, db, action, targetType: "object", targetId: state.current_object_id, text: copy.promptAddQuantity, messageKey: "actions" });
      return true;
    }
    if (action === "object_rename") {
      await startText({ scenarios, state, t, db, action, targetType: "object", targetId: state.current_object_id, text: copy.promptRename, messageKey: "actions" });
      return true;
    }
    if (action === "object_delete") {
      await scenarios.start(t, db, state, { name: "object_deletion", action, targetType: "object",
        targetId: state.current_object_id, text: copy.confirmDeleteObject, messageKey: "actions",
        rows: [[button(copy.confirmDelete, "object_delete_yes")]] });
      return true;
    }
    if (action === "object_delete_yes") {
      if (state.pending_action !== "object_delete" || state.pending_target_type !== "object" || !state.pending_target_id) return true;
      await db.prepare("DELETE FROM objects WHERE id=? AND project_id=?")
        .bind(state.pending_target_id, state.current_project_id).run();
      state.screen = "category";
      state.current_object_id = null;
      await scenarios.finish(t, db, state);
      return true;
    }
    return false;
  }
  return { handle };
}
