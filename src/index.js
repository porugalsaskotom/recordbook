import { COPY } from "./copy.js";

const WEBHOOK_PATH = "/webhook";
const OWNER_ID = "OWNER_TELEGRAM_ID";
const UPDATE_LEASE_SECONDS = 300;
const UPDATE_RETENTION_SECONDS = 30 * 24 * 60 * 60;
const MAX_NAME_LENGTH = 100;
const MAX_QUANTITY = Number.MAX_SAFE_INTEGER;

function response(status, body) {
  return new Response(body, { status });
}

function isStartCommand(text) {
  const command = text.trim().split(/\s+/, 1)[0];
  return command === "/start" || command === "/start@recordbook_bujhm_bot";
}

function isDiagnosticsCommand(text) {
  const command = text.trim().split(/\s+/, 1)[0];
  return command === "/diagnostics" || command === "/diagnostics@recordbook_bujhm_bot";
}

async function sendWebhookDiagnostics(token, chatId) {
  try {
    const info = (await telegram(token, "getWebhookInfo", {})).result;
    const webhookUrl = info.url
      ? (() => {
          try {
            const parsed = new URL(info.url);
            return parsed.origin + parsed.pathname;
          } catch {
            return "установлен (адрес не удалось разобрать)";
          }
        })()
      : "не установлен";
    const lines = [
      "<b>диагностика webhook</b>",
      "адрес: " + escapeHtml(webhookUrl),
      "ожидают обработки: " + Number(info.pending_update_count || 0),
      "последняя ошибка: " + (info.last_error_message ? escapeHtml(info.last_error_message) : "нет"),
      "время последней ошибки: " + (info.last_error_date ? new Date(info.last_error_date * 1000).toISOString() : "нет"),
      "ip: " + (info.ip_address ? escapeHtml(info.ip_address) : "не указан"),
      "максимум соединений: " + (info.max_connections ?? "не указано"),
      "типы обновлений: " + escapeHtml((info.allowed_updates || []).join(", ") || "по умолчанию")
    ];
    await telegram(token, "sendMessage", {
      chat_id: chatId,
      text: lines.join("\\n"),
      parse_mode: "HTML"
    });
  } catch (error) {
    await telegram(token, "sendMessage", {
      chat_id: chatId,
      text: "Не удалось получить статус webhook: " + escapeHtml(error instanceof Error ? error.message : String(error)),
      parse_mode: "HTML"
    });
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function telegram(token, method, payload) {
  const result = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });

  let body;
  try {
    body = await result.json();
  } catch {
    throw new Error("Telegram returned invalid JSON");
  }

  if (!result.ok || body.ok !== true) {
    if (body.description?.startsWith("Bad Request: message is not modified")) return body;
    throw new Error(body.description || "Telegram API request failed");
  }

  return body;
}

async function claimUpdate(db, updateId) {
  await db.prepare(
    "DELETE FROM telegram_updates WHERE state = 'processed' AND completed_at < unixepoch() - ?"
  ).bind(UPDATE_RETENTION_SECONDS).run();

  const claimed = await db.prepare(
    `INSERT INTO telegram_updates (update_id, state, lease_until, completed_at)
     VALUES (?, 'processing', unixepoch() + ?, NULL)
     ON CONFLICT (update_id) DO UPDATE SET
       state = 'processing',
       lease_until = excluded.lease_until,
       completed_at = NULL
     WHERE telegram_updates.state = 'processing'
       AND telegram_updates.lease_until <= unixepoch()
     RETURNING update_id`
  ).bind(updateId, UPDATE_LEASE_SECONDS).first();

  if (claimed) return "claimed";

  const existing = await db.prepare(
    "SELECT state FROM telegram_updates WHERE update_id = ?"
  ).bind(updateId).first();

  return existing?.state === "processed" ? "processed" : "busy";
}

async function completeUpdate(db, updateId) {
  const result = await db.prepare(
    `UPDATE telegram_updates
     SET state = 'processed', lease_until = 0, completed_at = unixepoch()
     WHERE update_id = ? AND state = 'processing'`
  ).bind(updateId).run();

  return result.meta.changes === 1;
}

async function releaseUpdate(db, updateId) {
  await db.prepare(
    "DELETE FROM telegram_updates WHERE update_id = ? AND state = 'processing'"
  ).bind(updateId).run();
}

async function getState(db) {
  return db.prepare("SELECT * FROM bot_state WHERE id = 1").first();
}

async function saveState(db, state) {
  await db.prepare(
    `INSERT INTO bot_state
       (id, chat_id, message_id, actions_message_id, current_category_id, pending_action, pending_target_id)
     VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       chat_id = excluded.chat_id,
       message_id = excluded.message_id,
       actions_message_id = excluded.actions_message_id,
       current_category_id = excluded.current_category_id,
       pending_action = excluded.pending_action,
       pending_target_id = excluded.pending_target_id`
  ).bind(
    String(state.chat_id),
    state.message_id,
    state.actions_message_id ?? null,
    state.current_category_id ?? null,
    state.pending_action ?? null,
    state.pending_target_id ?? null
  ).run();
}

async function editMessage(token, state, messageId, text, keyboard = []) {
  await telegram(token, "editMessageText", {
    chat_id: state.chat_id,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: keyboard }
  });
}

async function editScreen(token, state, text, keyboard = []) {
  return editMessage(token, state, state.message_id, text, keyboard);
}

async function ensureActionsMessage(token, state, db) {
  if (state.actions_message_id) return;
  const sent = await telegram(token, "sendMessage", {
    chat_id: state.chat_id,
    text: `<b>${COPY.actions}</b>`
  });
  state.actions_message_id = sent.result.message_id;
  await saveState(db, state);
}

async function editActions(token, state, keyboard = [], text = `<b>${COPY.actions}</b>`) {
  await editMessage(token, state, state.actions_message_id, text, keyboard);
}

async function showRoot(token, state, db) {
  state.current_category_id = null;
  state.pending_action = null;
  state.pending_target_id = null;
  await saveState(db, state);
  await renderCategory(token, state, db, null);
}

async function getNavigationTargets(db, categoryId, includeCurrent = false) {
  if (categoryId === null || categoryId === undefined) return [];

  const result = await db.prepare(
    `WITH RECURSIVE ancestors(id, name, parent_id, depth) AS (
       SELECT id, name, parent_id, 0 FROM categories WHERE id = ?
       UNION ALL
       SELECT parent.id, parent.name, parent.parent_id, ancestors.depth + 1
       FROM categories parent
       JOIN ancestors ON ancestors.parent_id = parent.id
     )
     SELECT id, name, depth FROM ancestors ORDER BY depth ASC`
  ).bind(categoryId).all();

  return (result.results || [])
    .filter(item => includeCurrent || item.depth > 0)
    .map(item => ({ id: item.id, name: item.name }));
}

async function renderCategory(token, state, db, categoryId) {
  let title = COPY.title;
  let categoryType = "mixed";
  const isRoot = categoryId === null || categoryId === undefined;

  if (!isRoot) {
    const category = await db.prepare(
      "SELECT id, name, parent_id, category_type FROM categories WHERE id = ?"
    ).bind(categoryId).first();
    if (!category) {
      await showRoot(token, state, db);
      return;
    }
    state.current_category_id = category.id;
    categoryType = category.category_type || "mixed";
    const total = await db.prepare(
      "WITH RECURSIVE tree(id) AS (SELECT id FROM categories WHERE id = ? UNION ALL SELECT child.id FROM categories child JOIN tree ON child.parent_id = tree.id) SELECT COALESCE(SUM(objects.quantity), 0) AS quantity FROM tree LEFT JOIN objects ON objects.category_id = tree.id"
    ).bind(category.id).first();
    title = category.name + (total.quantity > 0 ? " · " + total.quantity : "");
  } else {
    state.current_category_id = null;
  }

  state.pending_action = null;
  state.pending_target_id = null;

  const [categories, objects] = await Promise.all([
    db.prepare(
      "WITH RECURSIVE tree(root_id, id) AS (SELECT id, id FROM categories UNION ALL SELECT tree.root_id, child.id FROM categories child JOIN tree ON child.parent_id = tree.id), totals AS (SELECT tree.root_id, COALESCE(SUM(objects.quantity), 0) AS quantity FROM tree LEFT JOIN objects ON objects.category_id = tree.id GROUP BY tree.root_id) SELECT categories.id, categories.name, COALESCE(totals.quantity, 0) AS quantity FROM categories LEFT JOIN totals ON totals.root_id = categories.id WHERE categories.parent_id IS ? ORDER BY categories.name COLLATE NOCASE, categories.id"
    ).bind(categoryId ?? null).all(),
    db.prepare(
      "SELECT id, name, quantity FROM objects WHERE category_id IS ? ORDER BY name COLLATE NOCASE, id"
    ).bind(categoryId ?? null).all()
  ]);

  const entries = [
    ...(categories.results || []).map(item => ({ id: item.id, name: item.name, quantity: item.quantity, type: "category" })),
    ...(objects.results || []).map(item => ({ id: item.id, name: item.name, quantity: item.quantity, type: "object" }))
  ];
  entries.sort((a, b) =>
    b.quantity - a.quantity ||
    a.name.localeCompare(b.name, "ru") ||
    a.type.localeCompare(b.type)
  );

  const contentKeyboard = entries.map(item => [{
    text: `${item.type === "category" ? "📁 " : ""}${item.name.length > 48 ? item.name.slice(0, 47) + "…" : item.name}${item.quantity > 0 ? " · " + item.quantity : ""}`,
    callback_data: `${item.type === "category" ? "open_c" : "open_o"}:${item.id}`
  }]);

  if (isRoot) {
    contentKeyboard.push([{ text: COPY.add, callback_data: "add_c" }]);
    if (state.actions_message_id) {
      try {
        await telegram(token, "deleteMessage", {
          chat_id: state.chat_id,
          message_id: state.actions_message_id
        });
      } catch {
        // Telegram cannot delete messages older than 48 hours. Remove their
        // controls and visible text so an obsolete actions panel is inert.
        try {
          await editMessage(token, state, state.actions_message_id, "\u200b", []);
        } catch {
          // A stale actions message must not block the root screen.
        }
      }
      state.actions_message_id = null;
    }
    await saveState(db, state);
    await editScreen(token, state, `<b>${escapeHtml(title)}</b>`, contentKeyboard);
    return;
  }

  const screenText = `<b>${escapeHtml(title)}</b>`;
  if (categoryType === "categories") {
    contentKeyboard.push([{ text: COPY.add, callback_data: "add_c" }]);
  } else if (categoryType === "objects") {
    contentKeyboard.push([{ text: COPY.add, callback_data: "add_o" }]);
  } else if (categoryType === "mixed") {
    contentKeyboard.push([{ text: COPY.addCategory, callback_data: "add_c" }]);
    contentKeyboard.push([{ text: COPY.addObject, callback_data: "add_o" }]);
  }

  const navigation = await getNavigationTargets(db, categoryId);
  const navigationKeyboard = navigation.map(target => [{
    text: `← ${target.name}`,
    callback_data: `nav:${target.id}`
  }]);
  navigationKeyboard.push([{ text: COPY.back, callback_data: "nav:root" }]);

  const actionsKeyboard = [
    [{ text: COPY.renameCategory, callback_data: `rename_c:${categoryId}` }],
    [{ text: COPY.delete, callback_data: `delete_c:${categoryId}` }],
    ...navigationKeyboard
  ];

  await ensureActionsMessage(token, state, db);
  await saveState(db, state);
  await editScreen(token, state, screenText, contentKeyboard);
  await editActions(token, state, actionsKeyboard);
}

async function renderObject(token, state, db, objectId) {
  const object = await db.prepare(
    "SELECT id, name, quantity, category_id FROM objects WHERE id = ?"
  ).bind(objectId).first();
  if (!object) {
    await renderCategory(token, state, db, state.current_category_id);
    return;
  }

  await ensureActionsMessage(token, state, db);
  state.current_category_id = object.category_id;
  const screenText = `<b>${escapeHtml(object.name)}${object.quantity > 0 ? " · " + object.quantity : ""}</b>`;
  const navigation = await getNavigationTargets(db, object.category_id, true);
  const navigationKeyboard = navigation.map(target => [{
    text: `← ${target.name}`,
    callback_data: `nav:${target.id}`
  }]);
  navigationKeyboard.push([{ text: COPY.back, callback_data: "nav:root" }]);
  await editScreen(token, state, screenText);
  await editActions(token, state, [
    [{ text: COPY.renameObject, callback_data: `rename_o:${object.id}` }],
    [{ text: COPY.addQuantity, callback_data: `add_q:${object.id}` }],
    [{ text: COPY.delete, callback_data: `delete_o:${object.id}` }],
    ...navigationKeyboard
  ]);
}

async function beginCategoryType(token, state, db) {
  if (state.current_category_id !== null && state.current_category_id !== undefined) {
    const parent = await db.prepare(
      "SELECT category_type FROM categories WHERE id = ?"
    ).bind(state.current_category_id).first();
    if (!parent || (parent.category_type !== "categories" && parent.category_type !== "mixed")) {
      return renderCategory(token, state, db, state.current_category_id);
    }
  }

  state.pending_action = "choose_category_type";
  state.pending_target_id = null;
  await saveState(db, state);
  await ensureActionsMessage(token, state, db);
  await editActions(token, state, [
    [{ text: COPY.categoryTypeCategories, callback_data: "cat_type:categories" }],
    [{ text: COPY.categoryTypeObjects, callback_data: "cat_type:objects" }],
    [{ text: COPY.categoryTypeMixed, callback_data: "cat_type:mixed" }],
    [{ text: COPY.back, callback_data: "cancel" }]
  ], COPY.promptCategoryType);
}

async function beginInput(token, state, db, action, targetId = null) {
  state.pending_action = action;
  state.pending_target_id = targetId;
  await saveState(db, state);
  const prompt = action === "rename_category" || action === "rename_object"
    ? COPY.promptRename
    : action === "add_category"
      ? COPY.promptAddCategory
      : action === "add_quantity"
        ? COPY.promptAddQuantity
        : COPY.promptAddObject;

  await ensureActionsMessage(token, state, db);
  await editActions(token, state, [[{ text: COPY.back, callback_data: "cancel" }]], prompt);
}

async function beginDelete(token, state, db, type, targetId) {
  state.pending_action = type === "category" ? "delete_category" : "delete_object";
  state.pending_target_id = targetId;
  await saveState(db, state);

  await editScreen(
    token,
    state,
    type === "category" ? COPY.confirmDeleteCategory : COPY.confirmDeleteObject
  );
  await editActions(token, state, [
    [{ text: COPY.confirmDelete, callback_data: "delete_yes" }],
    [{ text: COPY.back, callback_data: "delete_cancel" }]
  ]);
}

async function handleCallback(token, db, callback) {
  const data = callback.data || "";

  // A callback acknowledgement must be sent quickly. If Telegram has already
  // expired the query, continue processing the button action anyway.
  try {
    await telegram(token, "answerCallbackQuery", { callback_query_id: callback.id });
  } catch (error) {
    console.warn("telegram.callback.acknowledgement_failed", {
      event: "telegram.callback.acknowledgement_failed",
      error: error instanceof Error ? error.message : String(error)
    });
  }

  const state = await getState(db);

  if (!state || String(callback.message?.chat?.id) !== String(state.chat_id) ||
      ![state.message_id, state.actions_message_id].includes(callback.message?.message_id)) {
    return;
  }

  if (data === "list") return renderCategory(token, state, db, state.current_category_id);
  if (data === "nav:root") return renderCategory(token, state, db, null);
  if (data.startsWith("nav:")) {
    const targetId = Number(data.slice(4));
    if (!Number.isSafeInteger(targetId) || targetId <= 0) return;
    return renderCategory(token, state, db, targetId);
  }
  if (data === "up") {
    const current = state.current_category_id === null
      ? null
      : await db.prepare("SELECT parent_id FROM categories WHERE id = ?").bind(state.current_category_id).first();
    return renderCategory(token, state, db, current?.parent_id ?? null);
  }
  if (data === "cancel") {
    const action = state.pending_action;
    const targetId = state.pending_target_id;
    state.pending_action = null;
    state.pending_target_id = null;
    if (action === "set_initial_quantity" && targetId !== null) {
      await db.prepare("DELETE FROM objects WHERE id = ?").bind(targetId).run();
    }
    await saveState(db, state);
    if (action === "add_quantity" || action === "rename_object") {
      return renderObject(token, state, db, targetId);
    }
    return renderCategory(token, state, db, state.current_category_id);
  }

  if (data === "add_c") return beginCategoryType(token, state, db);
  if (data.startsWith("cat_type:")) {
    const categoryType = data.slice("cat_type:".length);
    if (!["categories", "objects", "mixed"].includes(categoryType)) return;
    state.pending_action = `add_category:${categoryType}`;
    state.pending_target_id = null;
    await saveState(db, state);
    await editActions(token, state, [[{ text: COPY.back, callback_data: "cancel" }]], COPY.promptAddCategory);
    return;
  }
  if (data === "add_o") {
    if (state.current_category_id === null || state.current_category_id === undefined) return renderCategory(token, state, db, null);
    const parent = await db.prepare(
      "SELECT category_type FROM categories WHERE id = ?"
    ).bind(state.current_category_id).first();
    if (!parent || (parent.category_type !== "objects" && parent.category_type !== "mixed")) {
      return renderCategory(token, state, db, state.current_category_id);
    }
    return beginInput(token, state, db, "add_object");
  }

  if (data === "delete_cancel") {
    const action = state.pending_action;
    const targetId = state.pending_target_id;
    if (action === "delete_object") return renderObject(token, state, db, targetId);
    return renderCategory(token, state, db, state.current_category_id);
  }

  if (data === "delete_yes") {
    const action = state.pending_action;
    const targetId = state.pending_target_id;
    if (action === "delete_category") {
      const category = await db.prepare(
        "SELECT parent_id FROM categories WHERE id = ?"
      ).bind(targetId).first();
      if (!category) return renderCategory(token, state, db, state.current_category_id);
      await db.prepare("DELETE FROM categories WHERE id = ?").bind(targetId).run();
      return renderCategory(token, state, db, category.parent_id ?? null);
    }
    if (action === "delete_object") {
      const object = await db.prepare(
        "SELECT category_id FROM objects WHERE id = ?"
      ).bind(targetId).first();
      if (!object) return renderCategory(token, state, db, state.current_category_id);
      await db.prepare("DELETE FROM objects WHERE id = ?").bind(targetId).run();
      return renderCategory(token, state, db, object.category_id ?? null);
    }
    return renderCategory(token, state, db, state.current_category_id);
  }

  const [action, rawId] = data.split(":");
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return;

  if (action === "open_c") return renderCategory(token, state, db, id);
  if (action === "open_o") return renderObject(token, state, db, id);
  if (action === "rename_c") return beginInput(token, state, db, "rename_category", id);
  if (action === "rename_o") return beginInput(token, state, db, "rename_object", id);
  if (action === "add_q") return beginInput(token, state, db, "add_quantity", id);
  if (action === "delete_c") return beginDelete(token, state, db, "category", id);
  if (action === "delete_o") return beginDelete(token, state, db, "object", id);
}

async function startBot(token, db, chatId) {
  const state = await getState(db);
  if (state) {
    state.chat_id = String(chatId);
    state.current_category_id = null;
    state.pending_action = null;
    state.pending_target_id = null;
    await saveState(db, state);
    await renderCategory(token, state, db, null);
    return;
  }

  const sent = await telegram(token, "sendMessage", {
    chat_id: chatId,
    text: `<b>${COPY.title}</b>`,
    parse_mode: "HTML"
  });
  const newState = {
    chat_id: String(chatId),
    message_id: sent.result.message_id,
    actions_message_id: null,
    current_category_id: null,
    pending_action: null,
    pending_target_id: null
  };
  await saveState(db, newState);
  await renderCategory(token, newState, db, null);
}

async function handleText(token, db, message) {
  const state = await getState(db);
  if (!state || !state.pending_action || String(message.chat.id) !== String(state.chat_id)) {
    return;
  }

  const input = message.text.trim();
  const action = state.pending_action;
  const targetId = state.pending_target_id;

  if (action === "add_quantity" || action === "set_initial_quantity") {
    const amount = Number(input);
    if (!/^\d+$/.test(input) || !Number.isSafeInteger(amount) || amount < 1) {
      await editActions(token, state, [[{ text: COPY.back, callback_data: "cancel" }]], COPY.invalidQuantity);
      return;
    }

    if (action === "set_initial_quantity") {
      const result = await db.prepare("UPDATE objects SET quantity = ? WHERE id = ?")
        .bind(amount, targetId).run();
      if (result.meta.changes !== 1) {
        state.pending_action = null;
        state.pending_target_id = null;
        await saveState(db, state);
        return renderCategory(token, state, db, state.current_category_id);
      }
      state.pending_action = null;
      state.pending_target_id = null;
      await saveState(db, state);
      await renderCategory(token, state, db, state.current_category_id);
    } else {
      const object = await db.prepare("SELECT quantity FROM objects WHERE id = ?").bind(targetId).first();
      if (!object || object.quantity + amount > MAX_QUANTITY) {
        await editActions(token, state, [[{ text: COPY.back, callback_data: "cancel" }]], COPY.invalidQuantity);
        return;
      }
      await db.prepare("UPDATE objects SET quantity = quantity + ? WHERE id = ?").bind(amount, targetId).run();
      state.pending_action = null;
      state.pending_target_id = null;
      await saveState(db, state);
      await renderObject(token, state, db, targetId);
    }
    try { await telegram(token, "deleteMessage", { chat_id: message.chat.id, message_id: message.message_id }); } catch { /* ignore deletion failure */ }
    return;
  }

  const name = input;
  if (!name || name.length > MAX_NAME_LENGTH) {
    await editActions(token, state, [[{ text: COPY.back, callback_data: "cancel" }]], COPY.invalidName);
    return;
  }
  const parentId = state.current_category_id ?? null;

  if (action.startsWith("add_category:")) {
    const categoryType = action.slice("add_category:".length);
    if (!["categories", "objects", "mixed"].includes(categoryType)) {
      state.pending_action = null;
      state.pending_target_id = null;
      await saveState(db, state);
      return renderCategory(token, state, db, state.current_category_id);
    }
    if (parentId !== null) {
      const parent = await db.prepare(
        "SELECT category_type FROM categories WHERE id = ?"
      ).bind(parentId).first();
      if (!parent || (parent.category_type !== "categories" && parent.category_type !== "mixed")) {
        state.pending_action = null;
        state.pending_target_id = null;
        await saveState(db, state);
        return renderCategory(token, state, db, state.current_category_id);
      }
    }
    await db.prepare(
      "INSERT INTO categories (name, parent_id, category_type) VALUES (?, ?, ?)"
    ).bind(name, parentId, categoryType).run();
  } else if (action === "add_object") {
    if (parentId === null) return renderCategory(token, state, db, null);
    const parent = await db.prepare(
      "SELECT category_type FROM categories WHERE id = ?"
    ).bind(parentId).first();
    if (!parent || (parent.category_type !== "objects" && parent.category_type !== "mixed")) {
      return renderCategory(token, state, db, parentId);
    }
    const created = await db.prepare(
      "INSERT INTO objects (name, category_id) VALUES (?, ?) RETURNING id"
    ).bind(name, parentId).first();
    if (!created?.id) throw new Error("Could not create object");
    state.pending_action = "set_initial_quantity";
    state.pending_target_id = created.id;
    await saveState(db, state);
    await ensureActionsMessage(token, state, db);
    await editActions(token, state, [[{ text: COPY.back, callback_data: "cancel" }]], COPY.promptInitialQuantity);
    try {
      await telegram(token, "deleteMessage", {
        chat_id: message.chat.id,
        message_id: message.message_id
      });
    } catch {
      // The name input may remain if Telegram does not allow it to be deleted.
    }
    return;
  } else if (action === "rename_category") {
    await db.prepare("UPDATE categories SET name = ? WHERE id = ?")
      .bind(name, targetId).run();
  } else if (action === "rename_object") {
    await db.prepare("UPDATE objects SET name = ? WHERE id = ?")
      .bind(name, targetId).run();
  }

  state.pending_action = null;
  state.pending_target_id = null;
  await saveState(db, state);
  if (action === "rename_object") await renderObject(token, state, db, targetId);
  else await renderCategory(token, state, db, state.current_category_id);

  // In private chats, remove the user's successfully processed name input.
  // A deletion failure must not undo the saved change or block the bot UI.
  try {
    await telegram(token, "deleteMessage", {
      chat_id: message.chat.id,
      message_id: message.message_id
    });
  } catch {
    // The input may remain if Telegram does not allow it to be deleted.
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== WEBHOOK_PATH) return response(404, "not found");
    if (request.method !== "POST") return response(405, "method not allowed");

    if (!env.TELEGRAM_WEBHOOK_SECRET) return response(503, "not configured");
    if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.TELEGRAM_WEBHOOK_SECRET) {
      return response(403, "forbidden");
    }

    let update;
    try {
      update = await request.json();
    } catch {
      return response(400, "invalid JSON");
    }

    if (!Number.isSafeInteger(update?.update_id) || update.update_id < 0) {
      return response(400, "invalid Telegram update");
    }

    const message = update.message;
    const callback = update.callback_query;
    const actorId = callback?.from?.id ?? message?.from?.id;
    const chat = callback?.message?.chat ?? message?.chat;
    if (
      chat?.type !== "private" ||
      !Number.isSafeInteger(actorId) ||
      !env[OWNER_ID] ||
      String(actorId) !== String(env[OWNER_ID])
    ) {
      return response(200, "ok");
    }

    if (!env.TELEGRAM_BOT_TOKEN || !env.DB) return response(503, "not configured");

    const startedAt = Date.now();
    const updateType = callback ? "callback_query" : message ? "message" : "other";
    const action = callback
      ? String(callback.data || "").split(":", 1)[0] || "unknown"
      : typeof message?.text === "string"
        ? isStartCommand(message.text)
          ? "/start"
          : isDiagnosticsCommand(message.text)
            ? "/diagnostics"
            : "text_input"
        : "other";

    console.info("telegram.update.started", {
      event: "telegram.update.started",
      update_id: update.update_id,
      update_type: updateType,
      action
    });

    let claim;
    try {
      claim = await claimUpdate(env.DB, update.update_id);
    } catch (error) {
      console.error("telegram.update.failed", {
        event: "telegram.update.failed",
        update_id: update.update_id,
        update_type: updateType,
        action,
        stage: "claim",
        elapsed_ms: Date.now() - startedAt,
        error: error instanceof Error ? error.stack || error.message : String(error)
      });
      return response(503, "storage unavailable");
    }

    if (claim === "processed") {
      console.info("telegram.update.completed", {
        event: "telegram.update.completed",
        update_id: update.update_id,
        update_type: updateType,
        action,
        outcome: "duplicate",
        elapsed_ms: Date.now() - startedAt
      });
      return response(200, "ok");
    }
    if (claim !== "claimed") {
      console.warn("telegram.update.deferred", {
        event: "telegram.update.deferred",
        update_id: update.update_id,
        update_type: updateType,
        action,
        outcome: "already_processing",
        elapsed_ms: Date.now() - startedAt
      });
      return response(503, "update is processing");
    }

    try {
      if (callback) {
        await handleCallback(env.TELEGRAM_BOT_TOKEN, env.DB, callback);
      } else if (typeof message?.text === "string") {
        if (isStartCommand(message.text)) {
          await startBot(env.TELEGRAM_BOT_TOKEN, env.DB, message.chat.id);
          try {
            await telegram(env.TELEGRAM_BOT_TOKEN, "deleteMessage", {
              chat_id: message.chat.id,
              message_id: message.message_id
            });
          } catch {
            // Telegram may reject deletion of an old or otherwise non-deletable message.
          }
        } else if (isDiagnosticsCommand(message.text)) {
          await sendWebhookDiagnostics(env.TELEGRAM_BOT_TOKEN, message.chat.id);
        } else {
          await handleText(env.TELEGRAM_BOT_TOKEN, env.DB, message);
        }
      }

      if (!await completeUpdate(env.DB, update.update_id)) {
        console.error("telegram.update.completion_failed", {
          event: "telegram.update.completion_failed",
          update_id: update.update_id,
          update_type: updateType,
          action,
          elapsed_ms: Date.now() - startedAt
        });
        return response(503, "could not complete update");
      }

      console.info("telegram.update.completed", {
        event: "telegram.update.completed",
        update_id: update.update_id,
        update_type: updateType,
        action,
        outcome: "success",
        elapsed_ms: Date.now() - startedAt
      });
      return response(200, "ok");
    } catch (error) {
      const errorMessage = error instanceof Error ? error.stack || error.message : String(error);
      console.error("telegram.update.failed", {
        event: "telegram.update.failed",
        update_id: update.update_id,
        update_type: updateType,
        action,
        elapsed_ms: Date.now() - startedAt,
        error: errorMessage
      });
      try {
        await releaseUpdate(env.DB, update.update_id);
      } catch {
        // The expiring claim remains available for recovery.
      }
      return response(503, "temporary processing failure");
    }
  }
};
