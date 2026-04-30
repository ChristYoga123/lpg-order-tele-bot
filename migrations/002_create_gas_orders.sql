CREATE TABLE IF NOT EXISTS gas_orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  delivery_date DATE NOT NULL,
  created_by_telegram_user_id BIGINT NULL,
  created_by_chat_id BIGINT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  CONSTRAINT gas_orders_customer_id_foreign
    FOREIGN KEY (customer_id) REFERENCES customers(id)
    ON DELETE RESTRICT,

  UNIQUE KEY gas_orders_customer_delivery_unique (customer_id, delivery_date),
  KEY gas_orders_delivery_date_index (delivery_date),
  KEY gas_orders_customer_id_index (customer_id)
);
