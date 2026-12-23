import { STARTED } from "./copy.js";

const WEBHOOK_PATH = "/webhook";
const OWNER_ID = "OWNER_TELEGRAM_ID";
const UPDATE_LEASE_SECONDS = 300;
const UPDATE_RETENTION_SECONDS = 30 * 24 * 60 * 60;

function response(status, body) {
  return new Response(body, { status });
}

function isStartCommand(text) {
  const command = text.trim().split(/\s+/, 1)[0];
  return command === "/start" || command === "/start@recordbook_bujhm_bot";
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

async function sendStartedMessage(token, chatId) {
  const result = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: STARTED })
  });

  if (!result.ok) return false;

  const body = await result.json();
  return body.ok === true;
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
    if (
      message?.chat?.type !== "private" ||
      !Number.isSafeInteger(message?.from?.id) ||
      typeof message.text !== "string" ||
      !isStartCommand(message.text)
    ) {
      return response(200, "ok");
    }

    if (!env[OWNER_ID] || String(message.from.id) !== String(env[OWNER_ID])) {
      return response(200, "ok");
    }

    if (!env.TELEGRAM_BOT_TOKEN || !env.DB) return response(503, "not configured");

    let claim;
    try {
      claim = await claimUpdate(env.DB, update.update_id);
    } catch {
      return response(503, "storage unavailable");
    }

    if (claim === "processed") return response(200, "ok");
    if (claim !== "claimed") return response(503, "update is processing");

    let sent = false;
    try {
      sent = await sendStartedMessage(env.TELEGRAM_BOT_TOKEN, message.chat.id);
      if (!sent) {
        await releaseUpdate(env.DB, update.update_id);
        return response(502, "Telegram API unavailable");
      }

      if (!await completeUpdate(env.DB, update.update_id)) {
        return response(503, "could not complete update");
      }

      return response(200, "ok");
    } catch {
      if (!sent) {
        try {
          await releaseUpdate(env.DB, update.update_id);
        } catch {
          // The expiring claim remains available for recovery.
        }
      }
      return response(503, "temporary processing failure");
    }
  }
};
