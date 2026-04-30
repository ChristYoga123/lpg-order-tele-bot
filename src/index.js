import Fastify from 'fastify';
import { config } from './config.js';
import { telegramWebhookHandler } from './telegramWebhook.js';

const fastify = Fastify({
  logger: true,
});

fastify.get('/', async () => {
  return {
    ok: true,
    service: 'lpg-telegram-bot',
  };
});

fastify.post('/telegram/webhook', telegramWebhookHandler);

fastify.listen({ port: config.app.port, host: '0.0.0.0' }, (err, address) => {
  if (err) {
    fastify.log.error(err);
    process.exit(1);
  }

  fastify.log.info(`server is running on ${address}`);
});

export default fastify;
