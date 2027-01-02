import { startText } from "./scenario-helpers.js";

export function createCategoryScenarios({ scenarios, button, copy }) {
  async function handle(t, db, state, action, value) {
    if (action === "category_rename") {
      await startText({ scenarios, state, t, db, action, targetType: "category", targetId: state.current_category_id, text: copy.promptRename, messageKey: "actions" });
      return true;
    }
    if (action === "category_delete") {
      await scenarios.start(t, db, state, { name: "category_deletion", action, targetType: "category",
        targetId: state.current_category_id, text: copy.confirmDeleteCategory, messageKey: "actions",
        rows: [[button(copy.confirmDelete, "category_delete_yes")]] });
      return true;
    }
    if (action === "category_delete_yes") {
      if (state.pending_action !== "category_delete" || state.pending_target_type !== "category" || !state.pending_target_id) return true;
      const category = await db.prepare("SELECT parent_id FROM categories WHERE id=? AND project_id=?")
        .bind(state.pending_target_id, state.current_project_id).first();
      if (!category) { await scenarios.cancel(t, db, state); return true; }
      const categoryId = state.pending_target_id;
      await db.batch([
        db.prepare("WITH RECURSIVE tree(id) AS (SELECT id FROM categories WHERE id=? AND project_id=? UNION ALL SELECT c.id FROM categories c JOIN tree t ON c.parent_id=t.id WHERE c.project_id=?) DELETE FROM objects WHERE category_id IN (SELECT id FROM tree)").bind(categoryId, state.current_project_id, state.current_project_id),
        db.prepare("WITH RECURSIVE tree(id) AS (SELECT id FROM categories WHERE id=? AND project_id=? UNION ALL SELECT c.id FROM categories c JOIN tree t ON c.parent_id=t.id WHERE c.project_id=?) DELETE FROM categories WHERE id IN (SELECT id FROM tree)").bind(categoryId, state.current_project_id, state.current_project_id)
      ]);
      state.current_category_id = category.parent_id;
      state.current_object_id = null;
      state.screen = category.parent_id === null ? "project" : "category";
      await scenarios.finish(t, db, state);
      return true;
    }
    if (action === "category_add") {
      await scenarios.start(t, db, state, { name: "category_creation", action: "category_type", text: copy.promptNestedCategoryType,
        rows: [[button(copy.categoryTypeCategories, "category_type:categories")], [button(copy.categoryTypeObjects, "category_type:objects")]] });
      return true;
    }
    if (action === "category_type") {
      if (!["categories", "objects"].includes(value)) return true;
      await startText({ scenarios, state, t, db, action: "category_add", targetType: value, targetId: null, text: copy.promptAddCategory });
      return true;
    }
    return false;
  }
  return { handle };
}
