import { config } from './config.js';

const TELEGRAM_API_TIMEOUT_MS = 10_000;
const TELEGRAM_API_MAX_ATTEMPTS = 3;
const RETRYABLE_ERROR_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
]);

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isRetryableError(error) {
  return RETRYABLE_ERROR_CODES.has(error.cause?.code) || RETRYABLE_ERROR_CODES.has(error.code);
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

export function isAllowedTelegramUser(userId) {
  if (config.telegram.allowedUserIds.length === 0) {
    return true;
  }

  return config.telegram.allowedUserIds.includes(String(userId));
}

export async function callTelegramApi(method, payload = {}) {
  if (!config.telegram.token) {
    throw new Error('TELEGRAM_BOT_TOKEN is required');
  }

  let lastError;

  for (let attempt = 1; attempt <= TELEGRAM_API_MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
    }, TELEGRAM_API_TIMEOUT_MS);

    try {
      const response = await fetch(
        `https://api.telegram.org/bot${config.telegram.token}/${method}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        },
      );

      const body = await response.json();

      if (!body.ok) {
        const error = new Error(`Telegram API ${method} failed: ${JSON.stringify(body)}`);
        error.status = response.status;
        throw error;
      }

      return body.result;
    } catch (error) {
      lastError = error;

      if (
        attempt === TELEGRAM_API_MAX_ATTEMPTS ||
        (!isRetryableError(error) && !isRetryableStatus(error.status))
      ) {
        throw error;
      }

      await sleep(250 * attempt);
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError;
}

export function sendTelegramMessage(chatId, text, extra = {}) {
  return callTelegramApi('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    ...extra,
  });
}

export function answerCallbackQuery(callbackQueryId, extra = {}) {
  return callTelegramApi('answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    ...extra,
  });
}

export function getMainMenuKeyboard() {
  return {
    inline_keyboard: [
      [{ text: 'Input Customer', callback_data: 'customer:create' }],
      [{ text: 'Input Pesanan Gas', callback_data: 'order:create' }],
      [{ text: 'Lihat Pesanan', callback_data: 'orders:list' }],
      [{ text: 'Lihat Pesanan By Customer', callback_data: 'customer:orders' }],
      [{ text: 'Konfirmasi Pengambilan', callback_data: 'pickup:list' }],
      [{ text: 'Belum Diambil / Expired', callback_data: 'expired:list' }],
    ],
  };
}

export function getCustomerConfirmKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: 'Simpan', callback_data: 'customer:save' },
        { text: 'Batal', callback_data: 'customer:cancel' },
      ],
    ],
  };
}

export function getDeliveryDateKeyboard({ wednesday, saturday }) {
  return {
    inline_keyboard: [
      [{ text: `Rabu ${wednesday}`, callback_data: `order:date:${wednesday}` }],
      [{ text: `Sabtu ${saturday}`, callback_data: `order:date:${saturday}` }],
      [{ text: 'Input Tanggal Manual', callback_data: 'order:date-manual' }],
      [{ text: 'Batal', callback_data: 'flow:cancel' }],
    ],
  };
}

export function getOrderConfirmKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: 'Proses', callback_data: 'order:save' },
        { text: 'Batal', callback_data: 'flow:cancel' },
      ],
    ],
  };
}

export function getReportKeyboard() {
  return {
    inline_keyboard: [
      [{ text: 'Minggu Ini', callback_data: 'report:current-week' }],
      [{ text: 'Input Tanggal', callback_data: 'report:date-manual' }],
      [{ text: 'Batal', callback_data: 'flow:cancel' }],
    ],
  };
}

export function getPickupConfirmKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: 'Sudah Diambil', callback_data: 'pickup:confirm' },
        { text: 'Batal', callback_data: 'flow:cancel' },
      ],
    ],
  };
}

export function getExpireConfirmKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: 'Expire', callback_data: 'expired:confirm' },
        { text: 'Batal', callback_data: 'flow:cancel' },
      ],
    ],
  };
}
