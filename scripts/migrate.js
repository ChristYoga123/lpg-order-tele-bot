import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const migrationsDir = path.resolve('migrations');

const connection = await mysql.createConnection({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  multipleStatements: true,
});

try {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      migration VARCHAR(255) NOT NULL UNIQUE,
      executed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const files = (await fs.readdir(migrationsDir))
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const [rows] = await connection.execute(
      'SELECT migration FROM schema_migrations WHERE migration = ? LIMIT 1',
      [file],
    );

    if (rows.length > 0) {
      console.log(`Skipped ${file}`);
      continue;
    }

    const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');

    await connection.beginTransaction();

    try {
      await connection.query(sql);
      await connection.execute('INSERT INTO schema_migrations (migration) VALUES (?)', [file]);
      await connection.commit();
      console.log(`Migrated ${file}`);
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  }

  console.log('Migration complete');
} finally {
  await connection.end();
}
