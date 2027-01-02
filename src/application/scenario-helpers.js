export function startText({ scenarios, state, t, db, action, targetType, targetId, text, messageKey }) {
  return scenarios.start(t, db, state, {
    name: state.flow_name || action, action, targetType, targetId, text,
    messageKey: messageKey || state.flow_message_key || "main"
  });
}
