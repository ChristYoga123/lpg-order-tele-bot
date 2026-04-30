ALTER TABLE gas_orders
  ADD COLUMN status VARCHAR(30) NOT NULL DEFAULT 'pending_pickup' AFTER delivery_date,
  ADD COLUMN pickup_deadline_at DATETIME NULL AFTER status,
  ADD COLUMN picked_up_at DATETIME NULL AFTER pickup_deadline_at,
  ADD COLUMN expired_at DATETIME NULL AFTER picked_up_at,
  ADD COLUMN notes TEXT NULL AFTER expired_at,
  ADD KEY gas_orders_status_index (status),
  ADD KEY gas_orders_pickup_deadline_index (pickup_deadline_at);
