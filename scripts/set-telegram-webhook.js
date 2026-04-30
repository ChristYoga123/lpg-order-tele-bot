import { config, requireTelegramToken } from '../src/config.js';
import { callTelegramApi } from '../src/telegram.js';

requireTelegramToken();

if (!config.app.url) {
  throw new Error('APP_URL is required');
}

const webhookUrl = `${config.app.url.replace(/\/$/, '')}/telegram/webhook`;

const result = await callTelegramApi('setWebhook', {
  url: webhookUrl,
  secret_token: config.telegram.webhookSecret || undefined,
  allowed_updates: ['message', 'callback_query'],
});

console.log(JSON.stringify({ ok: true, webhookUrl, result }, null, 2));
