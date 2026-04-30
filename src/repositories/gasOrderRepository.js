import { db } from '../db.js';

export const ORDER_STATUS_PENDING_PICKUP = 'pending_pickup';
export const ORDER_STATUS_PICKED_UP = 'picked_up';
export const ORDER_STATUS_EXPIRED = 'expired';

const ACTIVE_QUOTA_STATUSES = [ORDER_STATUS_PENDING_PICKUP, ORDER_STATUS_PICKED_UP];
const ELIGIBILITY_STATUSES = [
  ORDER_STATUS_PENDING_PICKUP,
  ORDER_STATUS_PICKED_UP,
  ORDER_STATUS_EXPIRED,
];

export async function countOrdersByDeliveryDate(deliveryDate) {
  const [rows] = await db.execute(
    `
      SELECT COUNT(*) AS total
      FROM gas_orders
      WHERE delivery_date = ?
        AND status IN (?, ?)
    `,
    [deliveryDate, ...ACTIVE_QUOTA_STATUSES],
  );

  return Number(rows[0].total || 0);
}

export async function findCustomerOrderOnDates(customerId, deliveryDates) {
  if (deliveryDates.length === 0) {
    return null;
  }

  const placeholders = deliveryDates.map(() => '?').join(', ');
  const statusPlaceholders = ELIGIBILITY_STATUSES.map(() => '?').join(', ');
  const [rows] = await db.execute(
    `
      SELECT id, customer_id, delivery_date, status
      FROM gas_orders
      WHERE customer_id = ?
        AND delivery_date IN (${placeholders})
        AND status IN (${statusPlaceholders})
      ORDER BY delivery_date DESC
      LIMIT 1
    `,
    [customerId, ...deliveryDates, ...ELIGIBILITY_STATUSES],
  );

  return rows[0] || null;
}

export async function createGasOrder({
  customerId,
  deliveryDate,
  createdByTelegramUserId,
  createdByChatId,
  pickupDeadlineAt,
}) {
  const [result] = await db.execute(
    `
      INSERT INTO gas_orders (
        customer_id,
        delivery_date,
        status,
        pickup_deadline_at,
        created_by_telegram_user_id,
        created_by_chat_id
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    [
      customerId,
      deliveryDate,
      ORDER_STATUS_PENDING_PICKUP,
      pickupDeadlineAt,
      createdByTelegramUserId,
      createdByChatId,
    ],
  );

  return {
    id: result.insertId,
    customerId,
    deliveryDate,
    status: ORDER_STATUS_PENDING_PICKUP,
    pickupDeadlineAt,
  };
}

export async function listOrdersByDeliveryDates(deliveryDates) {
  if (deliveryDates.length === 0) {
    return [];
  }

  const placeholders = deliveryDates.map(() => '?').join(', ');
  const [rows] = await db.execute(
    `
      SELECT
        go.id,
        go.delivery_date,
        go.status,
        go.pickup_deadline_at,
        go.picked_up_at,
        go.expired_at,
        c.id AS customer_id,
        c.name AS customer_name,
        c.nik AS customer_nik
      FROM gas_orders go
      INNER JOIN customers c ON c.id = go.customer_id
      WHERE go.delivery_date IN (${placeholders})
      ORDER BY go.delivery_date ASC, go.id ASC
    `,
    deliveryDates,
  );

  return rows;
}

export async function listOrdersByCustomer(customerId, limit = 30) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 30, 100));

  const [rows] = await db.execute(
    `
      SELECT id, delivery_date, created_at
      , status, pickup_deadline_at, picked_up_at, expired_at
      FROM gas_orders
      WHERE customer_id = ?
      ORDER BY delivery_date DESC, id DESC
      LIMIT ${safeLimit}
    `,
    [customerId],
  );

  return rows;
}

export async function countOrdersByCustomer(customerId) {
  const [rows] = await db.execute(
    'SELECT COUNT(*) AS total FROM gas_orders WHERE customer_id = ?',
    [customerId],
  );

  return Number(rows[0].total || 0);
}

export async function findOrderById(orderId) {
  const [rows] = await db.execute(
    `
      SELECT
        go.id,
        go.customer_id,
        go.delivery_date,
        go.status,
        go.pickup_deadline_at,
        go.picked_up_at,
        go.expired_at,
        c.name AS customer_name,
        c.nik AS customer_nik
      FROM gas_orders go
      INNER JOIN customers c ON c.id = go.customer_id
      WHERE go.id = ?
      LIMIT 1
    `,
    [orderId],
  );

  return rows[0] || null;
}

export async function listPendingPickupOrders(limit = 30) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 30, 100));

  const [rows] = await db.execute(
    `
      SELECT
        go.id,
        go.customer_id,
        go.delivery_date,
        go.status,
        go.pickup_deadline_at,
        c.name AS customer_name,
        c.nik AS customer_nik
      FROM gas_orders go
      INNER JOIN customers c ON c.id = go.customer_id
      WHERE go.status = ?
      ORDER BY go.delivery_date ASC, go.id ASC
      LIMIT ${safeLimit}
    `,
    [ORDER_STATUS_PENDING_PICKUP],
  );

  return rows;
}

export async function listExpiredCandidateOrders(limit = 30) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 30, 100));

  const [rows] = await db.execute(
    `
      SELECT
        go.id,
        go.customer_id,
        go.delivery_date,
        go.status,
        go.pickup_deadline_at,
        c.name AS customer_name,
        c.nik AS customer_nik
      FROM gas_orders go
      INNER JOIN customers c ON c.id = go.customer_id
      WHERE go.status = ?
        AND go.pickup_deadline_at < NOW()
      ORDER BY go.pickup_deadline_at ASC, go.id ASC
      LIMIT ${safeLimit}
    `,
    [ORDER_STATUS_PENDING_PICKUP],
  );

  return rows;
}

export async function markOrderPickedUp(orderId) {
  const [result] = await db.execute(
    `
      UPDATE gas_orders
      SET status = ?,
          picked_up_at = NOW()
      WHERE id = ?
        AND status = ?
    `,
    [ORDER_STATUS_PICKED_UP, orderId, ORDER_STATUS_PENDING_PICKUP],
  );

  return result.affectedRows > 0;
}

export async function markOrderExpired(orderId) {
  const [result] = await db.execute(
    `
      UPDATE gas_orders
      SET status = ?,
          expired_at = NOW()
      WHERE id = ?
        AND status = ?
    `,
    [ORDER_STATUS_EXPIRED, orderId, ORDER_STATUS_PENDING_PICKUP],
  );

  return result.affectedRows > 0;
}

export async function expireOverdueOrders() {
  const [result] = await db.execute(
    `
      UPDATE gas_orders
      SET status = ?,
          expired_at = NOW()
      WHERE status = ?
        AND pickup_deadline_at < NOW()
    `,
    [ORDER_STATUS_EXPIRED, ORDER_STATUS_PENDING_PICKUP],
  );

  return result.affectedRows;
}
