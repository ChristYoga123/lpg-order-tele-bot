import { db } from '../db.js';

export async function createCustomer({ name, nik }) {
  const [result] = await db.execute(
    'INSERT INTO customers (name, nik) VALUES (?, ?)',
    [name, nik],
  );

  return {
    id: result.insertId,
    name,
    nik,
  };
}

export async function findCustomerByNik(nik) {
  const [rows] = await db.execute(
    'SELECT id, name, nik FROM customers WHERE nik = ? LIMIT 1',
    [nik],
  );

  return rows[0] || null;
}

export async function findCustomerById(id) {
  const [rows] = await db.execute(
    'SELECT id, name, nik FROM customers WHERE id = ? LIMIT 1',
    [id],
  );

  return rows[0] || null;
}

export async function searchCustomers(query, limit = 10) {
  const likeQuery = `%${query}%`;
  const safeLimit = Math.max(1, Math.min(Number(limit) || 10, 50));

  const [rows] = await db.execute(
    `
      SELECT id, name, nik
      FROM customers
      WHERE name LIKE ? OR nik LIKE ?
      ORDER BY name ASC, id ASC
      LIMIT ${safeLimit}
    `,
    [likeQuery, likeQuery],
  );

  return rows;
}
