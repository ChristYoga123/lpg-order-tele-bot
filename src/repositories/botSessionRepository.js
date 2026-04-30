import { db } from '../db.js';

function parsePayload(payload) {
  if (!payload) {
    return {};
  }

  if (typeof payload === 'object') {
    return payload;
  }

  try {
    return JSON.parse(payload);
  } catch {
    return {};
  }
}

export async function getSession(chatId) {
  const [rows] = await db.execute(
    'SELECT chat_id, state, payload_json FROM bot_sessions WHERE chat_id = ? LIMIT 1',
    [chatId],
  );

  if (rows.length === 0) {
    return null;
  }

  return {
    chatId: rows[0].chat_id,
    state: rows[0].state,
    payload: parsePayload(rows[0].payload_json),
  };
}

export async function setSession(chatId, state, payload = {}) {
  await db.execute(
    `
      INSERT INTO bot_sessions (chat_id, state, payload_json)
      VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE
        state = VALUES(state),
        payload_json = VALUES(payload_json),
        updated_at = CURRENT_TIMESTAMP
    `,
    [chatId, state, JSON.stringify(payload)],
  );
}

export async function clearSession(chatId) {
  await db.execute('DELETE FROM bot_sessions WHERE chat_id = ?', [chatId]);
}
