import { startText } from "./scenario-helpers.js";

export function createProjectScenarios({ scenarios, button, copy }) {
  async function handle(t, db, state, action, value) {
    if (action === "project_add") {
      await scenarios.start(t, db, state, { name: "project_creation", action: "project_type", text: copy.promptProjectType,
        rows: [[button(copy.projectTypeCollection, "project_type:collection")], [button(copy.projectTypeDatabase, "project_type:database")]] });
      return true;
    }
    if (action === "project_type") {
      if (!["collection", "database"].includes(value)) return true;
      await startText({ scenarios, state, t, db, action: "project_add", targetType: value, targetId: "new", text: copy.promptProjectName });
      return true;
    }
    if (action === "project_delete") {
      await scenarios.start(t, db, state, { name: "project_deletion", action: "project_delete",
        targetType: "project", targetId: state.current_project_id, text: copy.confirmDeleteProject, messageKey: "actions",
        rows: [[button(copy.confirmDelete, "project_delete_yes")]] });
      return true;
    }
    if (action === "project_delete_yes") {
      if (state.pending_action !== "project_delete" || state.pending_target_type !== "project" ||
          Number(state.pending_target_id) !== Number(state.current_project_id)) return true;
      const projectId = state.current_project_id;
      await db.batch([
        db.prepare("DELETE FROM navigation_history WHERE chat_id=? AND project_id=?").bind(state.chat_id, projectId),
        db.prepare("DELETE FROM projects WHERE id=?").bind(projectId),
        db.prepare("UPDATE user_state SET current_project_id=NULL,current_category_id=NULL,current_object_id=NULL,selected_characteristic_id=NULL,selected_value_id=NULL,pending_action=NULL,pending_target_type=NULL,pending_target_id=NULL,flow_name=NULL,flow_origin_json=NULL,flow_message_key=NULL WHERE chat_id=?").bind(state.chat_id)
      ]);
      Object.assign(state, { screen: "projects", current_project_id: null, current_category_id: null,
        current_object_id: null, selected_characteristic_id: null, selected_value_id: null });
      scenarios.clear(state);
      await scenarios.finish(t, db, state);
      return true;
    }
    return false;
  }
  return { handle };
}
