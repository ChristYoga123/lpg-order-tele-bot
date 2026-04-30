# LPG Order Telegram Bot

Bot Telegram untuk mencatat customer, pesanan LPG, kuota pengiriman Rabu/Sabtu, konfirmasi pengambilan, dan expiry pesanan yang tidak diambil H+1.

## Fitur

- Input customer dengan nama dan NIK.
- Input pesanan gas dengan kuota 20 tabung per tanggal pengiriman.
- Jadwal pengiriman hanya Rabu dan Sabtu.
- Validasi customer tidak bisa mengambil di slot berdekatan.
- Lihat pesanan minggu ini atau berdasarkan tanggal acuan.
- Lihat riwayat pesanan by customer.
- Konfirmasi pesanan sudah diambil.
- Expire pesanan yang lewat H+1 dan belum diambil.

## Stack

- Node.js
- Fastify
- Telegram Bot API webhook
- MySQL

## Environment

Copy file env contoh:

```bash
cp .env.example .env
```

Isi minimal:

```env
APP_PORT=3000
APP_URL=https://domain-atau-tunnel-kamu.com

DB_DRIVER=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=root
DB_NAME=lpg

TZ=Asia/Jakarta

TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=
TELEGRAM_ALLOWED_USER_IDS=
```

Catatan:

- `APP_URL` wajib URL HTTPS publik untuk webhook Telegram.
- `TELEGRAM_BOT_TOKEN` didapat dari `@BotFather`.
- `TELEGRAM_WEBHOOK_SECRET` isi string random.
- `TELEGRAM_ALLOWED_USER_IDS` isi Telegram user ID admin, pisahkan koma jika lebih dari satu.
- Kosongkan `TELEGRAM_ALLOWED_USER_IDS` jika bot boleh diakses semua user.

## Run Lokal Tanpa Docker

Install dependency:

```bash
npm install
```

Pastikan MySQL sudah hidup dan database sudah dibuat:

```sql
CREATE DATABASE lpg;
```

Jalankan migration:

```bash
npm run migrate
```

Jalankan app:

```bash
npm run dev
```

Set webhook Telegram:

```bash
npm run telegram:set-webhook
```

Kalau webhook perlu di-reset:

```bash
npm run telegram:delete-webhook
npm run telegram:set-webhook
```

Expire pesanan overdue secara manual:

```bash
npm run orders:expire
```

Command ini bisa dijalankan via cron, misalnya tiap 1 jam.

## Run Dengan Docker

Siapkan `.env` dulu. Untuk Docker Compose, app akan memakai host database `db` dari service MySQL.

Build dan start:

```bash
docker compose up --build
```

Mode background:

```bash
docker compose up -d --build
```

Lihat log:

```bash
docker compose logs -f app
```

Jalankan migration manual jika dibutuhkan:

```bash
docker compose exec app npm run migrate
```

Set webhook dari container app:

```bash
docker compose exec app npm run telegram:set-webhook
```

Reset webhook:

```bash
docker compose exec app npm run telegram:delete-webhook
docker compose exec app npm run telegram:set-webhook
```

Expire pesanan overdue:

```bash
docker compose exec app npm run orders:expire
```

Stop container:

```bash
docker compose down
```

Stop dan hapus volume database:

```bash
docker compose down -v
```

## Webhook Telegram

Webhook app tersedia di:

```text
POST /telegram/webhook
```

Telegram harus diarahkan ke:

```text
https://domain-atau-tunnel-kamu.com/telegram/webhook
```

`npm run telegram:set-webhook` akan mendaftarkan URL tersebut ke Telegram berdasarkan `APP_URL`.

## Lifecycle Pesanan

Status pesanan:

- `pending_pickup`: pesanan dibuat, menunggu diambil.
- `picked_up`: sudah diambil.
- `expired`: lewat H+1 dan belum diambil.

Saat pesanan dibuat:

```text
status = pending_pickup
pickup_deadline_at = delivery_date + 1 hari 23:59:59
```

Kuota harian hanya menghitung order aktif:

```text
pending_pickup
picked_up
```

Order `expired` membebaskan kuota tanggal tersebut, tapi tetap dipakai untuk eligibility customer agar customer yang tidak mengambil tidak langsung booking lagi di slot berdekatan.

## Script NPM

```bash
npm start
npm run dev
npm run migrate
npm run telegram:set-webhook
npm run telegram:delete-webhook
npm run orders:expire
```
