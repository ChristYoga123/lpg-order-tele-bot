import { expireOverdueOrders } from '../src/repositories/gasOrderRepository.js';
import { db } from '../src/db.js';

try {
  const affectedRows = await expireOverdueOrders();

  console.log(`Expired ${affectedRows} overdue order(s).`);
} finally {
  await db.end();
}
