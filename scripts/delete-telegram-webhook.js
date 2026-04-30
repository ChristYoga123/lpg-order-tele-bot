import { requireTelegramToken } from '../src/config.js';
import { callTelegramApi } from '../src/telegram.js';

requireTelegramToken();

const result = await callTelegramApi('deleteWebhook');

console.log(JSON.stringify({ ok: true, result }, null, 2));
