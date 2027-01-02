const FLOW_FIELDS = [
  "pending_action",
  "pending_target_type",
  "pending_target_id"
];

function originOf(state) {
  return {
    screen: state.screen,
    current_project_id: state.current_project_id ?? null,
    current_category_id: state.current_category_id ?? null,
    current_object_id: state.current_object_id ?? null,
    selected_characteristic_id: state.selected_characteristic_id ?? null,
    selected_value_id: state.selected_value_id ?? null
  };
}

function restoreOrigin(state) {
  if (!state.flow_origin_json) return;
  try {
    const origin = JSON.parse(state.flow_origin_json);
    Object.assign(state, origin);
  } catch {
    // Invalid or legacy flow state is safely discarded.
  }
}

export function createScenarioManager({ screen, render, save }) {
  function clear(state) {
    for (const field of FLOW_FIELDS) state[field] = null;
    state.flow_name = null;
    state.flow_origin_json = null;
    state.flow_message_key = null;
  }

  async function start(t, db, state, {
    name, action, targetType = null, targetId = null, text, rows = [], messageKey = "main"
  }) {
    if (!state.flow_name) state.flow_origin_json = JSON.stringify(originOf(state));
    state.flow_name = name;
    state.flow_message_key = messageKey;
    state.pending_action = action;
    state.pending_target_type = targetType;
    state.pending_target_id = targetId;
    const keyboard = [...rows, [{ text: "←", callback_data: "scenario:cancel" }]];
    await screen(t, state, text, keyboard);
    await save(db, state);
  }

  async function step(t, db, state, { action, text, rows = [] }) {
    if (!state.flow_name) throw new Error("Cannot advance an inactive scenario");
    state.pending_action = action;
    const keyboard = [...rows, [{ text: "←", callback_data: "scenario:cancel" }]];
    await screen(t, state, text, keyboard);
    await save(db, state);
  }

  async function cancel(t, db, state) {
    restoreOrigin(state);
    clear(state);
    await save(db, state);
    return render(t, db, state);
  }

  async function finish(t, db, state) {
    clear(state);
    await save(db, state);
    return render(t, db, state);
  }

  function isActive(state) {
    return Boolean(state?.flow_name);
  }

  return { start, step, cancel, finish, clear, isActive };
}
