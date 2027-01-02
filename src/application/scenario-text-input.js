export function createScenarioTextInput({ scenarios, copy, nameOk, maxQuantity, api }) {
  async function startText(t, db, state, action, targetType, targetId, text) {
    return scenarios.start(t, db, state, {
      name: state.flow_name || action, action, targetType, targetId, text,
      messageKey: state.flow_message_key || "main"
    });
  }

  async function handle(t, db, message) {
    const state = await db.prepare("SELECT * FROM user_state WHERE chat_id=?").bind(String(message.chat.id)).first();
    if (!state?.pending_action || !scenarios.isActive(state)) return false;
    const action = state.pending_action, value = message.text.trim(), id = state.pending_target_id;
    const target = state.pending_target_type === "category" ? "categories"
      : state.pending_target_type === "object" ? "objects" : null;
    if (target) {
      const row = await db.prepare(`SELECT id FROM ${target} WHERE id=? AND project_id=?`)
        .bind(id, state.current_project_id).first();
      if (!row) { await scenarios.cancel(t, db, state); return true; }
    }
    if (action === "quantity_add") {
      const quantity = Number(value);
      if (!/^\\d+$/.test(value) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > maxQuantity) {
        await startText(t, db, state, action, "object", id, copy.invalidQuantity); return true;
      }
      await db.prepare("UPDATE objects SET quantity=quantity+? WHERE id=? AND project_id=? AND quantity<=?")
        .bind(quantity, id, state.current_project_id, maxQuantity - quantity).run();
    } else {
      if (!nameOk(value)) { await startText(t, db, state, action, state.pending_target_type, id, copy.invalidName); return true; }
      if (action === "project_add") {
        await db.prepare("INSERT INTO projects(name,project_type) VALUES(?,?)").bind(value, state.pending_target_type).run();
      } else if (action === "category_add") {
        if (state.current_category_id !== null) {
          const parent = await db.prepare("SELECT category_type FROM categories WHERE id=? AND project_id=?").bind(state.current_category_id, state.current_project_id).first();
          if (!parent || parent.category_type !== "categories") throw Error("category does not accept child categories");
        }
        await db.prepare("INSERT INTO categories(project_id,parent_id,name,category_type) VALUES(?,?,?,?)")
          .bind(state.current_project_id, state.current_category_id, value, state.pending_target_type).run();
      } else if (action === "object_add") {
        const project = await db.prepare("SELECT project_type FROM projects WHERE id=?").bind(state.current_project_id).first();
        if (!project) throw Error("project no longer exists");
        if (state.current_category_id !== null) {
          const parent = await db.prepare("SELECT category_type FROM categories WHERE id=? AND project_id=?").bind(state.current_category_id, state.current_project_id).first();
          if (!parent || parent.category_type !== "objects") throw Error("category does not accept objects");
        }
        await db.prepare("INSERT INTO objects(project_id,category_id,name,quantity) VALUES(?,?,?,?)")
          .bind(state.current_project_id, state.current_category_id, value, project.project_type === "collection" ? 1 : null).run();
      } else if (action === "category_rename") {
        await db.prepare("UPDATE categories SET name=? WHERE id=? AND project_id=?").bind(value, id, state.current_project_id).run();
      } else if (action === "object_rename") {
        await db.prepare("UPDATE objects SET name=? WHERE id=? AND project_id=?").bind(value, id, state.current_project_id).run();
      } else if (action === "characteristic_add") {
        await db.prepare("INSERT INTO characteristics(project_id,name,selection_type) VALUES(?,?,?)")
          .bind(state.current_project_id, value, state.pending_target_type).run();
      } else if (action === "value_add") {
        await db.prepare("INSERT INTO characteristic_values(project_id,characteristic_id,name) VALUES(?,?,?)")
          .bind(state.current_project_id, state.selected_characteristic_id, value).run();
      } else throw Error("unknown text scenario action: " + action);
    }
    await scenarios.finish(t, db, state);
    try { await api(t, "deleteMessage", { chat_id: message.chat.id, message_id: message.message_id }); } catch {}
    return true;
  }
  return { handle };
}
