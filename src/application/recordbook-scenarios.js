export function createRecordbookScenarios({ scenarios, button, copy, nameOk, maxQuantity, api }) {
  async function startText(t, db, state, action, targetType, targetId, text, messageKey = state.flow_message_key || "main") {
    return scenarios.start(t, db, state, {
      name: state.flow_name || action,
      action,
      targetType,
      targetId,
      text,
      messageKey
    });
  }

  async function textInput(t, db, message) {
    const state = await db.prepare("SELECT * FROM user_state WHERE chat_id=?").bind(String(message.chat.id)).first();
    if (!state?.pending_action || !scenarios.isActive(state)) return false;

    const action = state.pending_action;
    const value = message.text.trim();
    const id = state.pending_target_id;
    const target = state.pending_target_type === "category" ? "categories"
      : state.pending_target_type === "object" ? "objects" : null;

    if (target) {
      const row = await db.prepare(`SELECT id FROM ${target} WHERE id=? AND project_id=?`)
        .bind(id, state.current_project_id).first();
      if (!row) {
        await scenarios.cancel(t, db, state);
        return true;
      }
    }

    if (action === "quantity_add") {
      const quantity = Number(value);
      if (!/^\\d+$/.test(value) || !Number.isSafeInteger(quantity) || quantity < 1) {
        await startText(t, db, state, action, "object", id, copy.invalidQuantity);
        return true;
      }
      await db.prepare("UPDATE objects SET quantity=quantity+? WHERE id=? AND project_id=? AND quantity<=?")
        .bind(quantity, id, state.current_project_id, maxQuantity - quantity).run();
    } else {
      if (!nameOk(value)) {
        await startText(t, db, state, action, state.pending_target_type, id, copy.invalidName);
        return true;
      }
      if (action === "project_add") {
        await db.prepare("INSERT INTO projects(name,project_type) VALUES(?,?)")
          .bind(value, state.pending_target_type).run();
      } else if (action === "category_add") {
        if (state.current_category_id !== null) {
          const parent = await db.prepare("SELECT category_type FROM categories WHERE id=? AND project_id=?")
            .bind(state.current_category_id, state.current_project_id).first();
          if (!parent || parent.category_type !== "categories") throw Error("category does not accept child categories");
        }
        await db.prepare("INSERT INTO categories(project_id,parent_id,name,category_type) VALUES(?,?,?,?)")
          .bind(state.current_project_id, state.current_category_id, value, state.pending_target_type).run();
      } else if (action === "object_add") {
        const project = await db.prepare("SELECT project_type FROM projects WHERE id=?")
          .bind(state.current_project_id).first();
        if (!project) throw Error("project no longer exists");
        if (state.current_category_id !== null) {
          const parent = await db.prepare("SELECT category_type FROM categories WHERE id=? AND project_id=?")
            .bind(state.current_category_id, state.current_project_id).first();
          if (!parent || parent.category_type !== "objects") throw Error("category does not accept objects");
        }
        await db.prepare("INSERT INTO objects(project_id,category_id,name,quantity) VALUES(?,?,?,?)")
          .bind(state.current_project_id, state.current_category_id, value, project.project_type === "collection" ? 1 : null).run();
      } else if (action === "category_rename") {
        await db.prepare("UPDATE categories SET name=? WHERE id=? AND project_id=?")
          .bind(value, id, state.current_project_id).run();
      } else if (action === "object_rename") {
        await db.prepare("UPDATE objects SET name=? WHERE id=? AND project_id=?")
          .bind(value, id, state.current_project_id).run();
      } else if (action === "characteristic_add") {
        await db.prepare("INSERT INTO characteristics(project_id,name,selection_type) VALUES(?,?,?)")
          .bind(state.current_project_id, value, state.pending_target_type).run();
      } else if (action === "value_add") {
        await db.prepare("INSERT INTO characteristic_values(project_id,characteristic_id,name) VALUES(?,?,?)")
          .bind(state.current_project_id, state.selected_characteristic_id, value).run();
      } else {
        throw Error("unknown text scenario action: " + action);
      }
    }

    await scenarios.finish(t, db, state);
    try { await api(t, "deleteMessage", { chat_id: message.chat.id, message_id: message.message_id }); } catch {}
    return true;
  }

  async function handleCallback(t, db, state, action, value) {
    const id = Number(value);
    if (action === "project_add") {
      await scenarios.start(t, db, state, { name: "project_creation", action: "project_type", text: copy.promptProjectType,
        rows: [[button(copy.projectTypeCollection, "project_type:collection")], [button(copy.projectTypeDatabase, "project_type:database")]] });
      return true;
    }
    if (action === "project_type") {
      if (!["collection", "database"].includes(value)) return true;
      await startText(t, db, state, "project_add", value, "new", "введи название проекта");
      return true;
    }
    if (action === "category_rename") {
      await startText(t, db, state, "category_rename", "category", state.current_category_id, copy.promptRename, "actions");
      return true;
    }
    if (action === "project_delete") {
      await scenarios.start(t, db, state, { name: "project_deletion", action: "project_delete",
        targetType: "project", targetId: state.current_project_id,
        text: copy.confirmDeleteProject, messageKey: "actions", rows: [[button(copy.confirmDelete, "project_delete_yes")]] });
      return true;
    }
    if (action === "project_delete_yes") {
      if (state.pending_action !== "project_delete" || state.pending_target_type !== "project" ||
          Number(state.pending_target_id) !== Number(state.current_project_id)) return true;
      const projectId = state.current_project_id;
      await db.batch([
        db.prepare("DELETE FROM navigation_history WHERE chat_id=? AND project_id=?").bind(state.chat_id, projectId),
        db.prepare("DELETE FROM projects WHERE id=?").bind(projectId),
        db.prepare("UPDATE user_state SET current_project_id=NULL,current_category_id=NULL,current_object_id=NULL,selected_characteristic_id=NULL,selected_value_id=NULL,pending_action=NULL,pending_target_type=NULL,pending_target_id=NULL,flow_name=NULL,flow_origin_json=NULL WHERE chat_id=?").bind(state.chat_id)
      ]);
      Object.assign(state, { screen: "projects", current_project_id: null, current_category_id: null,
        current_object_id: null, selected_characteristic_id: null, selected_value_id: null });
      scenarios.clear(state);
      await scenarios.finish(t, db, state);
      return true;
    }
    if (action === "category_delete") {
      await scenarios.start(t, db, state, { name: "category_deletion", action: "category_delete",
        targetType: "category", targetId: state.current_category_id, text: copy.confirmDeleteCategory, messageKey: "actions",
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
    if (action === "mixed_add") {
      await scenarios.start(t, db, state, { name: "mixed_item_creation", action: "mixed_add", text: copy.promptMixedItemType,
        rows: [[button(copy.mixedItemCategory, "mixed_category")], [button(copy.mixedItemObject, "mixed_object")]] });
      return true;
    }
    if (action === "mixed_category") {
      await scenarios.step(t, db, state, { action: "category_type", text: copy.promptNestedCategoryType,
        rows: [[button(copy.categoryTypeCategories, "category_type:categories")], [button(copy.categoryTypeObjects, "category_type:objects")]] });
      return true;
    }
    if (action === "mixed_object" || action === "object_add") {
      await startText(t, db, state, "object_add", null, null, copy.promptAddObject);
      return true;
    }
    if (action === "category_add") {
      await scenarios.start(t, db, state, { name: "category_creation", action: "category_type", text: copy.promptNestedCategoryType,
        rows: [[button(copy.categoryTypeCategories, "category_type:categories")], [button(copy.categoryTypeObjects, "category_type:objects")]] });
      return true;
    }
    if (action === "category_type") {
      if (!["categories", "objects"].includes(value)) return true;
      await startText(t, db, state, "category_add", value, null, copy.promptAddCategory);
      return true;
    }
    if (action === "quantity_add") {
      await startText(t, db, state, "quantity_add", "object", state.current_object_id, copy.promptAddQuantity, "actions");
      return true;
    }
    if (action === "object_rename") {
      await startText(t, db, state, "object_rename", "object", state.current_object_id, copy.promptRename, "actions");
      return true;
    }
    if (action === "object_delete") {
      await scenarios.start(t, db, state, { name: "object_deletion", action: "object_delete",
        targetType: "object", targetId: state.current_object_id, text: copy.confirmDeleteObject, messageKey: "actions",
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
    if (action === "characteristic_add") {
      await scenarios.start(t, db, state, { name: "characteristic_creation", action: "characteristic_type",
        text: copy.promptCharacteristicType,
        rows: [[button(copy.characteristicTypeSingle, "characteristic_type:single")], [button(copy.characteristicTypeMultiple, "characteristic_type:multiple")]], messageKey: "characteristics" });
      return true;
    }
    if (action === "characteristic_type") {
      if (!["single", "multiple"].includes(value)) return true;
      await startText(t, db, state, "characteristic_add", value, null, copy.promptCharacteristicName);
      return true;
    }
    if (action === "value_add") {
      await startText(t, db, state, "value_add", null, null, copy.promptValueName);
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

  return { textInput, handleCallback };
}
