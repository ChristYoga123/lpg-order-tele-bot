import { loadEnv } from './env.js';

loadEnv();

function required(name) {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is required`);
  }

  return value;
}

function optionalNumber(name, fallback) {
  const value = process.env[name];

  if (!value) {
    return fallback;
  }

  return Number(value);
}

export const config = {
  app: {
    port: optionalNumber('APP_PORT', 3000),
    url: process.env.APP_URL || '',
  },

  db: {
    driver: process.env.DB_DRIVER || 'mysql',
    host: process.env.DB_HOST || '127.0.0.1',
    port: optionalNumber('DB_PORT', 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'lpg',
  },

  telegram: {
    token: process.env.TELEGRAM_BOT_TOKEN || '',
    webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET || '',
    allowedUserIds: (process.env.TELEGRAM_ALLOWED_USER_IDS || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  },
};

export function requireTelegramToken() {
  return required('TELEGRAM_BOT_TOKEN');
}
