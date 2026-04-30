import { config } from './config.js';
import {
  createCustomer,
  findCustomerById,
  findCustomerByNik,
  searchCustomers,
} from './repositories/customerRepository.js';
import {
  clearSession,
  getSession,
  setSession,
} from './repositories/botSessionRepository.js';
import {
  countOrdersByCustomer,
  countOrdersByDeliveryDate,
  createGasOrder,
  findOrderById,
  findCustomerOrderOnDates,
  listExpiredCandidateOrders,
  listOrdersByCustomer,
  listOrdersByDeliveryDates,
  listPendingPickupOrders,
  markOrderExpired,
  markOrderPickedUp,
} from './repositories/gasOrderRepository.js';
import {
  answerCallbackQuery,
  getExpireConfirmKeyboard,
  getCustomerConfirmKeyboard,
  getDeliveryDateKeyboard,
  getMainMenuKeyboard,
  getOrderConfirmKeyboard,
  getPickupConfirmKeyboard,
  getReportKeyboard,
  isAllowedTelegramUser,
  sendTelegramMessage,
} from './telegram.js';

const DAILY_STOCK = 20;

const STATE_CUSTOMER_WAITING_NAME = 'CUSTOMER_WAITING_NAME';
const STATE_CUSTOMER_WAITING_NIK = 'CUSTOMER_WAITING_NIK';
const STATE_CUSTOMER_CONFIRM = 'CUSTOMER_CONFIRM';

const STATE_ORDER_WAITING_DATE = 'ORDER_WAITING_DATE';
const STATE_ORDER_WAITING_CUSTOMER_QUERY = 'ORDER_WAITING_CUSTOMER_QUERY';
const STATE_ORDER_WAITING_CUSTOMER_ID = 'ORDER_WAITING_CUSTOMER_ID';
const STATE_ORDER_CONFIRM = 'ORDER_CONFIRM';

const STATE_REPORT_WAITING_DATE = 'REPORT_WAITING_DATE';

const STATE_CUSTOMER_REPORT_WAITING_QUERY = 'CUSTOMER_REPORT_WAITING_QUERY';
const STATE_CUSTOMER_REPORT_WAITING_ID = 'CUSTOMER_REPORT_WAITING_ID';

const STATE_PICKUP_WAITING_ORDER_ID = 'PICKUP_WAITING_ORDER_ID';
const STATE_PICKUP_CONFIRM = 'PICKUP_CONFIRM';

const STATE_EXPIRED_WAITING_ORDER_ID = 'EXPIRED_WAITING_ORDER_ID';
const STATE_EXPIRED_CONFIRM = 'EXPIRED_CONFIRM';

function getChatAndUser(update) {
  if (update.message) {
    return {
      chatId: update.message.chat.id,
      userId: update.message.from?.id,
      text: update.message.text || '',
    };
  }

  if (update.callback_query) {
    return {
      chatId: update.callback_query.message?.chat.id,
      userId: update.callback_query.from?.id,
      text: update.callback_query.data || '',
    };
  }

  return {
    chatId: null,
    userId: null,
    text: '',
  };
}

async function sendMainMenu(chatId) {
  await sendTelegramMessage(chatId, 'Menu utama LPG:', {
    reply_markup: getMainMenuKeyboard(),
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function normalizeText(text) {
  return String(text || '').trim();
}

function toDateOnly(value) {
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  return String(value).slice(0, 10);
}

function parseDateInput(text) {
  const value = normalizeText(text);
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) {
    return null;
  }

  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));

  if (
    date.getFullYear() !== Number(match[1]) ||
    date.getMonth() !== Number(match[2]) - 1 ||
    date.getDate() !== Number(match[3])
  ) {
    return null;
  }

  return toDateOnly(date);
}

function addDays(dateString, days) {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return toDateOnly(date);
}

function getDay(dateString) {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day).getDay();
}

function getDayName(dateString) {
  const day = getDay(dateString);

  if (day === 3) {
    return 'Rabu';
  }

  if (day === 6) {
    return 'Sabtu';
  }

  return '-';
}

function isDeliveryDate(dateString) {
  return [3, 6].includes(getDay(dateString));
}

function getWeekDeliveryDates(dateString = toDateOnly(new Date())) {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const mondayOffset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - mondayOffset);

  const monday = toDateOnly(date);

  return {
    wednesday: addDays(monday, 2),
    saturday: addDays(monday, 5),
  };
}

function getPreviousDeliveryDate(deliveryDate) {
  if (getDay(deliveryDate) === 3) {
    return addDays(deliveryDate, -4);
  }

  return addDays(deliveryDate, -3);
}

function getNextEligibleDateFromConflict(conflictDate) {
  if (getDay(conflictDate) === 3) {
    return addDays(conflictDate, 7);
  }

  return addDays(conflictDate, 7);
}

function getPickupDeadlineAt(deliveryDate) {
  return `${addDays(deliveryDate, 1)} 23:59:59`;
}

function formatDateTime(value) {
  if (!value) {
    return '-';
  }

  if (value instanceof Date) {
    const date = toDateOnly(value);
    const hours = String(value.getHours()).padStart(2, '0');
    const minutes = String(value.getMinutes()).padStart(2, '0');
    return `${date} ${hours}:${minutes}`;
  }

  return String(value).replace('T', ' ').slice(0, 16);
}

function formatOrderStatus(status) {
  const labels = {
    pending_pickup: 'Menunggu Diambil',
    picked_up: 'Sudah Diambil',
    expired: 'Expired',
  };

  return labels[status] || status || '-';
}

function formatCustomer(customer) {
  return `ID ${customer.id} - ${escapeHtml(customer.name)} - <code>${escapeHtml(customer.nik)}</code>`;
}

function formatCustomerList(customers) {
  return customers.map((customer) => formatCustomer(customer)).join('\n');
}

async function startCustomerCreateFlow(chatId) {
  await setSession(chatId, STATE_CUSTOMER_WAITING_NAME);
  await sendTelegramMessage(chatId, 'Masukkan nama customer:');
}

async function handleCustomerName(chatId, text) {
  const name = normalizeText(text);

  if (name.length < 3) {
    await sendTelegramMessage(chatId, 'Nama minimal 3 karakter. Masukkan nama customer lagi:');
    return;
  }

  await setSession(chatId, STATE_CUSTOMER_WAITING_NIK, { name });
  await sendTelegramMessage(chatId, `Nama: <b>${escapeHtml(name)}</b>\n\nMasukkan NIK customer:`);
}

async function handleCustomerNik(chatId, session, text) {
  const nik = normalizeText(text);

  if (nik.length < 3) {
    await sendTelegramMessage(chatId, 'NIK minimal 3 karakter. Masukkan NIK customer lagi:');
    return;
  }

  const existingCustomer = await findCustomerByNik(nik);

  if (existingCustomer) {
    await sendTelegramMessage(
      chatId,
      [
        'NIK ini sudah terdaftar:',
        formatCustomer(existingCustomer),
        '',
        'Masukkan NIK lain atau klik /start untuk batal.',
      ].join('\n'),
    );
    return;
  }

  const payload = {
    ...session.payload,
    nik,
  };

  await setSession(chatId, STATE_CUSTOMER_CONFIRM, payload);
  await sendTelegramMessage(
    chatId,
    [
      'Konfirmasi data customer:',
      '',
      `Nama: <b>${escapeHtml(payload.name)}</b>`,
      `NIK: <code>${escapeHtml(payload.nik)}</code>`,
    ].join('\n'),
    {
      reply_markup: getCustomerConfirmKeyboard(),
    },
  );
}

async function saveCustomerFromSession(chatId) {
  const session = await getSession(chatId);

  if (!session || session.state !== STATE_CUSTOMER_CONFIRM) {
    await sendTelegramMessage(chatId, 'Tidak ada data customer yang sedang dikonfirmasi.');
    return;
  }

  let customer;

  try {
    customer = await createCustomer({
      name: session.payload.name,
      nik: session.payload.nik,
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      await sendTelegramMessage(
        chatId,
        'NIK ini sudah terdaftar. Klik Batal lalu mulai input customer lagi.',
      );
      return;
    }

    throw error;
  }

  await clearSession(chatId);
  await sendTelegramMessage(
    chatId,
    [
      'Customer berhasil disimpan.',
      '',
      `ID: <b>${customer.id}</b>`,
      `Nama: <b>${escapeHtml(customer.name)}</b>`,
      `NIK: <code>${escapeHtml(customer.nik)}</code>`,
    ].join('\n'),
  );
  await sendMainMenu(chatId);
}

async function cancelCurrentFlow(chatId) {
  await clearSession(chatId);
  await sendTelegramMessage(chatId, 'Flow dibatalkan.');
  await sendMainMenu(chatId);
}

async function startOrderFlow(chatId) {
  const deliveryDates = getWeekDeliveryDates();

  await setSession(chatId, STATE_ORDER_WAITING_DATE);
  await sendTelegramMessage(chatId, 'Pilih tanggal pengiriman:', {
    reply_markup: getDeliveryDateKeyboard(deliveryDates),
  });
}

async function setOrderDeliveryDate(chatId, deliveryDate) {
  if (!isDeliveryDate(deliveryDate)) {
    await sendTelegramMessage(chatId, 'Tanggal pengiriman hanya boleh hari Rabu atau Sabtu.');
    return;
  }

  const totalOrders = await countOrdersByDeliveryDate(deliveryDate);

  if (totalOrders >= DAILY_STOCK) {
    await clearSession(chatId);
    await sendTelegramMessage(
      chatId,
      `Kuota ${getDayName(deliveryDate)}, ${deliveryDate} sudah penuh (${totalOrders}/${DAILY_STOCK}).`,
    );
    await sendMainMenu(chatId);
    return;
  }

  await setSession(chatId, STATE_ORDER_WAITING_CUSTOMER_QUERY, { deliveryDate });
  await sendTelegramMessage(
    chatId,
    [
      `Tanggal: <b>${getDayName(deliveryDate)}, ${deliveryDate}</b>`,
      '',
      'Masukkan nama atau NIK customer:',
    ].join('\n'),
  );
}

async function handleOrderManualDate(chatId, text) {
  const deliveryDate = parseDateInput(text);

  if (!deliveryDate) {
    await sendTelegramMessage(chatId, 'Format tanggal tidak valid. Pakai format YYYY-MM-DD.');
    return;
  }

  await setOrderDeliveryDate(chatId, deliveryDate);
}

async function searchOrderCustomers(chatId, session, text) {
  const query = normalizeText(text);

  if (query.length < 2) {
    await sendTelegramMessage(chatId, 'Masukkan minimal 2 karakter nama atau NIK customer.');
    return;
  }

  const customers = await searchCustomers(query);

  if (customers.length === 0) {
    await sendTelegramMessage(chatId, 'Customer tidak ditemukan. Masukkan kata kunci lain.');
    return;
  }

  await setSession(chatId, STATE_ORDER_WAITING_CUSTOMER_ID, {
    ...session.payload,
    query,
    customerIds: customers.map((customer) => customer.id),
  });

  await sendTelegramMessage(
    chatId,
    [
      'Ditemukan customer:',
      '',
      formatCustomerList(customers),
      '',
      'Ketik ID customer yang dipilih.',
    ].join('\n'),
  );
}

async function validateOrderEligibility(customerId, deliveryDate) {
  const totalOrders = await countOrdersByDeliveryDate(deliveryDate);

  if (totalOrders >= DAILY_STOCK) {
    return {
      ok: false,
      message: `Kuota ${getDayName(deliveryDate)}, ${deliveryDate} sudah penuh (${totalOrders}/${DAILY_STOCK}).`,
    };
  }

  const previousDeliveryDate = getPreviousDeliveryDate(deliveryDate);
  const conflict = await findCustomerOrderOnDates(customerId, [
    previousDeliveryDate,
    deliveryDate,
  ]);

  if (!conflict) {
    return {
      ok: true,
      totalOrders,
    };
  }

  const conflictDate = toDateOnly(conflict.delivery_date);
  const nextEligibleDate = getNextEligibleDateFromConflict(conflictDate);

  return {
    ok: false,
    message: [
      'Customer ini belum bisa pesan untuk tanggal tersebut.',
      `Order terakhir/terdekat: ${getDayName(conflictDate)}, ${conflictDate}.`,
      `Bisa pesan lagi mulai: ${getDayName(nextEligibleDate)}, ${nextEligibleDate}.`,
    ].join('\n'),
  };
}

async function handleOrderCustomerId(chatId, session, text) {
  const customerId = Number(normalizeText(text));

  if (!Number.isInteger(customerId) || customerId <= 0) {
    await sendTelegramMessage(chatId, 'ID customer tidak valid. Ketik angka ID dari daftar.');
    return;
  }

  const customer = await findCustomerById(customerId);

  if (!customer) {
    await sendTelegramMessage(chatId, 'Customer tidak ditemukan. Ketik ID dari daftar hasil pencarian.');
    return;
  }

  const allowedIds = session.payload.customerIds || [];

  if (allowedIds.length > 0 && !allowedIds.includes(customer.id)) {
    await sendTelegramMessage(chatId, 'ID tidak ada di daftar hasil pencarian. Ketik ID yang tersedia.');
    return;
  }

  const validation = await validateOrderEligibility(customer.id, session.payload.deliveryDate);

  if (!validation.ok) {
    await clearSession(chatId);
    await sendTelegramMessage(chatId, validation.message);
    await sendMainMenu(chatId);
    return;
  }

  await setSession(chatId, STATE_ORDER_CONFIRM, {
    deliveryDate: session.payload.deliveryDate,
    customerId: customer.id,
  });

  await sendTelegramMessage(
    chatId,
    [
      'Konfirmasi pesanan gas:',
      '',
      `Customer: <b>${escapeHtml(customer.name)}</b>`,
      `NIK: <code>${escapeHtml(customer.nik)}</code>`,
      `Tanggal: <b>${getDayName(session.payload.deliveryDate)}, ${session.payload.deliveryDate}</b>`,
      `Kuota tersisa setelah ini: <b>${DAILY_STOCK - validation.totalOrders - 1}</b>`,
    ].join('\n'),
    {
      reply_markup: getOrderConfirmKeyboard(),
    },
  );
}

async function saveOrderFromSession(chatId, userId) {
  const session = await getSession(chatId);

  if (!session || session.state !== STATE_ORDER_CONFIRM) {
    await sendTelegramMessage(chatId, 'Tidak ada pesanan yang sedang dikonfirmasi.');
    return;
  }

  const customer = await findCustomerById(session.payload.customerId);

  if (!customer) {
    await clearSession(chatId);
    await sendTelegramMessage(chatId, 'Customer tidak ditemukan. Silakan input pesanan ulang.');
    return;
  }

  const validation = await validateOrderEligibility(customer.id, session.payload.deliveryDate);

  if (!validation.ok) {
    await clearSession(chatId);
    await sendTelegramMessage(chatId, validation.message);
    await sendMainMenu(chatId);
    return;
  }

  let order;

  try {
    order = await createGasOrder({
      customerId: customer.id,
      deliveryDate: session.payload.deliveryDate,
      pickupDeadlineAt: getPickupDeadlineAt(session.payload.deliveryDate),
      createdByTelegramUserId: userId,
      createdByChatId: chatId,
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      await clearSession(chatId);
      await sendTelegramMessage(chatId, 'Customer sudah punya pesanan pada tanggal tersebut.');
      await sendMainMenu(chatId);
      return;
    }

    throw error;
  }

  await clearSession(chatId);
  await sendTelegramMessage(
    chatId,
    [
      'Pesanan berhasil dibuat.',
      '',
      `ID Pesanan: <b>${order.id}</b>`,
      `Customer: <b>${escapeHtml(customer.name)}</b>`,
      `Pengiriman: <b>${getDayName(order.deliveryDate)}, ${order.deliveryDate}</b>`,
      `Batas ambil: <b>${formatDateTime(order.pickupDeadlineAt)}</b>`,
    ].join('\n'),
  );
  await sendMainMenu(chatId);
}

async function startReportFlow(chatId) {
  await clearSession(chatId);
  await sendTelegramMessage(chatId, 'Pilih laporan pesanan:', {
    reply_markup: getReportKeyboard(),
  });
}

async function sendOrdersReport(chatId, baseDate = toDateOnly(new Date())) {
  const { wednesday, saturday } = getWeekDeliveryDates(baseDate);
  const orders = await listOrdersByDeliveryDates([wednesday, saturday]);
  const grouped = new Map([
    [wednesday, []],
    [saturday, []],
  ]);

  for (const order of orders) {
    const deliveryDate = toDateOnly(order.delivery_date);
    grouped.get(deliveryDate)?.push(order);
  }

  const sections = [wednesday, saturday].map((deliveryDate) => {
    const items = grouped.get(deliveryDate) || [];
    const lines = [
      `<b>${getDayName(deliveryDate)}, ${deliveryDate}</b>`,
      `Total: ${items.length}/${DAILY_STOCK}`,
    ];

    if (items.length === 0) {
      lines.push('Belum ada pesanan.');
    } else {
      lines.push(
        ...items.map(
          (item, index) =>
            `${index + 1}. #${item.id} - ${escapeHtml(item.customer_name)} - <code>${escapeHtml(item.customer_nik)}</code> - ${formatOrderStatus(item.status)}`,
        ),
      );
    }

    return lines.join('\n');
  });

  await sendTelegramMessage(chatId, ['Pesanan Gas', '', ...sections].join('\n\n'));
  await sendMainMenu(chatId);
}

async function handleReportManualDate(chatId, text) {
  const date = parseDateInput(text);

  if (!date) {
    await sendTelegramMessage(chatId, 'Format tanggal tidak valid. Pakai format YYYY-MM-DD.');
    return;
  }

  await clearSession(chatId);
  await sendOrdersReport(chatId, date);
}

async function startCustomerOrdersFlow(chatId) {
  await setSession(chatId, STATE_CUSTOMER_REPORT_WAITING_QUERY);
  await sendTelegramMessage(chatId, 'Masukkan nama atau NIK customer:');
}

async function searchCustomersForReport(chatId, session, text) {
  const query = normalizeText(text);

  if (query.length < 2) {
    await sendTelegramMessage(chatId, 'Masukkan minimal 2 karakter nama atau NIK customer.');
    return;
  }

  const customers = await searchCustomers(query);

  if (customers.length === 0) {
    await sendTelegramMessage(chatId, 'Customer tidak ditemukan. Masukkan kata kunci lain.');
    return;
  }

  await setSession(chatId, STATE_CUSTOMER_REPORT_WAITING_ID, {
    ...session.payload,
    customerIds: customers.map((customer) => customer.id),
  });

  await sendTelegramMessage(
    chatId,
    [
      'Ditemukan customer:',
      '',
      formatCustomerList(customers),
      '',
      'Ketik ID customer yang dipilih.',
    ].join('\n'),
  );
}

async function sendCustomerOrdersReport(chatId, session, text) {
  const customerId = Number(normalizeText(text));

  if (!Number.isInteger(customerId) || customerId <= 0) {
    await sendTelegramMessage(chatId, 'ID customer tidak valid. Ketik angka ID dari daftar.');
    return;
  }

  const allowedIds = session.payload.customerIds || [];

  if (allowedIds.length > 0 && !allowedIds.includes(customerId)) {
    await sendTelegramMessage(chatId, 'ID tidak ada di daftar hasil pencarian. Ketik ID yang tersedia.');
    return;
  }

  const customer = await findCustomerById(customerId);

  if (!customer) {
    await sendTelegramMessage(chatId, 'Customer tidak ditemukan. Ketik ID dari daftar hasil pencarian.');
    return;
  }

  const [total, orders] = await Promise.all([
    countOrdersByCustomer(customer.id),
    listOrdersByCustomer(customer.id),
  ]);

  const lines = [
    'Riwayat Pesanan Customer',
    '',
    `Customer: <b>${escapeHtml(customer.name)}</b>`,
    `NIK: <code>${escapeHtml(customer.nik)}</code>`,
    `Total Pesanan: <b>${total}</b> kali`,
    '',
    'Riwayat terakhir:',
  ];

  if (orders.length === 0) {
    lines.push('Belum ada pesanan.');
  } else {
    lines.push(
      ...orders.map((order, index) => {
        const deliveryDate = toDateOnly(order.delivery_date);
        return `${index + 1}. #${order.id} - ${getDayName(deliveryDate)}, ${deliveryDate} - ${formatOrderStatus(order.status)}`;
      }),
    );
  }

  await clearSession(chatId);
  await sendTelegramMessage(chatId, lines.join('\n'));
  await sendMainMenu(chatId);
}

function formatOrderForList(order) {
  const deliveryDate = toDateOnly(order.delivery_date);

  return [
    `#${order.id} - ${escapeHtml(order.customer_name)} - <code>${escapeHtml(order.customer_nik)}</code>`,
    `${getDayName(deliveryDate)}, ${deliveryDate}`,
    `Status: ${formatOrderStatus(order.status)}`,
    `Batas ambil: ${formatDateTime(order.pickup_deadline_at)}`,
  ].join(' | ');
}

async function startPickupFlow(chatId) {
  const orders = await listPendingPickupOrders();

  if (orders.length === 0) {
    await sendTelegramMessage(chatId, 'Tidak ada pesanan yang masih menunggu diambil.');
    await sendMainMenu(chatId);
    return;
  }

  await setSession(chatId, STATE_PICKUP_WAITING_ORDER_ID, {
    orderIds: orders.map((order) => order.id),
  });

  await sendTelegramMessage(
    chatId,
    [
      'Pesanan menunggu diambil:',
      '',
      ...orders.map((order, index) => `${index + 1}. ${formatOrderForList(order)}`),
      '',
      'Ketik ID pesanan yang sudah diambil.',
    ].join('\n'),
  );
}

async function handlePickupOrderId(chatId, session, text) {
  const orderId = Number(normalizeText(text));

  if (!Number.isInteger(orderId) || orderId <= 0) {
    await sendTelegramMessage(chatId, 'ID pesanan tidak valid. Ketik angka ID dari daftar.');
    return;
  }

  const allowedIds = session.payload.orderIds || [];

  if (allowedIds.length > 0 && !allowedIds.includes(orderId)) {
    await sendTelegramMessage(chatId, 'ID tidak ada di daftar. Ketik ID pesanan yang tersedia.');
    return;
  }

  const order = await findOrderById(orderId);

  if (!order || order.status !== 'pending_pickup') {
    await sendTelegramMessage(chatId, 'Pesanan tidak ditemukan atau statusnya bukan menunggu diambil.');
    return;
  }

  const deliveryDate = toDateOnly(order.delivery_date);

  await setSession(chatId, STATE_PICKUP_CONFIRM, { orderId });
  await sendTelegramMessage(
    chatId,
    [
      'Konfirmasi pengambilan:',
      '',
      `ID Pesanan: <b>#${order.id}</b>`,
      `Customer: <b>${escapeHtml(order.customer_name)}</b>`,
      `NIK: <code>${escapeHtml(order.customer_nik)}</code>`,
      `Pengiriman: <b>${getDayName(deliveryDate)}, ${deliveryDate}</b>`,
      `Batas ambil: <b>${formatDateTime(order.pickup_deadline_at)}</b>`,
    ].join('\n'),
    {
      reply_markup: getPickupConfirmKeyboard(),
    },
  );
}

async function confirmPickupFromSession(chatId) {
  const session = await getSession(chatId);

  if (!session || session.state !== STATE_PICKUP_CONFIRM) {
    await sendTelegramMessage(chatId, 'Tidak ada pesanan yang sedang dikonfirmasi.');
    return;
  }

  const ok = await markOrderPickedUp(session.payload.orderId);

  await clearSession(chatId);

  if (!ok) {
    await sendTelegramMessage(chatId, 'Pesanan gagal ditandai. Mungkin statusnya sudah berubah.');
    await sendMainMenu(chatId);
    return;
  }

  await sendTelegramMessage(chatId, `Pesanan #${session.payload.orderId} ditandai sudah diambil.`);
  await sendMainMenu(chatId);
}

async function startExpiredFlow(chatId) {
  const orders = await listExpiredCandidateOrders();

  if (orders.length === 0) {
    await sendTelegramMessage(chatId, 'Tidak ada pesanan yang lewat H+1 dan belum diambil.');
    await sendMainMenu(chatId);
    return;
  }

  await setSession(chatId, STATE_EXPIRED_WAITING_ORDER_ID, {
    orderIds: orders.map((order) => order.id),
  });

  await sendTelegramMessage(
    chatId,
    [
      'Pesanan lewat H+1 dan belum diambil:',
      '',
      ...orders.map((order, index) => `${index + 1}. ${formatOrderForList(order)}`),
      '',
      'Ketik ID pesanan yang mau di-expire.',
    ].join('\n'),
  );
}

async function handleExpiredOrderId(chatId, session, text) {
  const orderId = Number(normalizeText(text));

  if (!Number.isInteger(orderId) || orderId <= 0) {
    await sendTelegramMessage(chatId, 'ID pesanan tidak valid. Ketik angka ID dari daftar.');
    return;
  }

  const allowedIds = session.payload.orderIds || [];

  if (allowedIds.length > 0 && !allowedIds.includes(orderId)) {
    await sendTelegramMessage(chatId, 'ID tidak ada di daftar. Ketik ID pesanan yang tersedia.');
    return;
  }

  const order = await findOrderById(orderId);

  if (!order || order.status !== 'pending_pickup') {
    await sendTelegramMessage(chatId, 'Pesanan tidak ditemukan atau statusnya bukan menunggu diambil.');
    return;
  }

  const deliveryDate = toDateOnly(order.delivery_date);

  await setSession(chatId, STATE_EXPIRED_CONFIRM, { orderId });
  await sendTelegramMessage(
    chatId,
    [
      'Konfirmasi expire pesanan:',
      '',
      `ID Pesanan: <b>#${order.id}</b>`,
      `Customer: <b>${escapeHtml(order.customer_name)}</b>`,
      `NIK: <code>${escapeHtml(order.customer_nik)}</code>`,
      `Pengiriman: <b>${getDayName(deliveryDate)}, ${deliveryDate}</b>`,
      `Batas ambil: <b>${formatDateTime(order.pickup_deadline_at)}</b>`,
    ].join('\n'),
    {
      reply_markup: getExpireConfirmKeyboard(),
    },
  );
}

async function confirmExpiredFromSession(chatId) {
  const session = await getSession(chatId);

  if (!session || session.state !== STATE_EXPIRED_CONFIRM) {
    await sendTelegramMessage(chatId, 'Tidak ada pesanan yang sedang dikonfirmasi.');
    return;
  }

  const ok = await markOrderExpired(session.payload.orderId);

  await clearSession(chatId);

  if (!ok) {
    await sendTelegramMessage(chatId, 'Pesanan gagal di-expire. Mungkin statusnya sudah berubah.');
    await sendMainMenu(chatId);
    return;
  }

  await sendTelegramMessage(
    chatId,
    `Pesanan #${session.payload.orderId} sudah di-expire. Kuota tanggal tersebut bisa diberikan ke customer lain.`,
  );
  await sendMainMenu(chatId);
}

async function handleCallbackQuery(update, chatId, userId) {
  const callbackQuery = update.callback_query;
  const action = callbackQuery.data || '';

  try {
    await answerCallbackQuery(callbackQuery.id);
  } catch {
    // The acknowledgement only clears Telegram's button loading state.
    // The actual flow should still continue if this transient API call fails.
  }

  if (action === 'flow:cancel') {
    await cancelCurrentFlow(chatId);
    return;
  }

  if (action === 'customer:create') {
    await startCustomerCreateFlow(chatId);
    return;
  }

  if (action === 'customer:save') {
    await saveCustomerFromSession(chatId);
    return;
  }

  if (action === 'customer:cancel') {
    await cancelCurrentFlow(chatId);
    return;
  }

  if (action === 'order:create') {
    await startOrderFlow(chatId);
    return;
  }

  if (action.startsWith('order:date:')) {
    await setOrderDeliveryDate(chatId, action.replace('order:date:', ''));
    return;
  }

  if (action === 'order:date-manual') {
    await setSession(chatId, STATE_ORDER_WAITING_DATE);
    await sendTelegramMessage(chatId, 'Masukkan tanggal pengiriman format YYYY-MM-DD:');
    return;
  }

  if (action === 'order:save') {
    await saveOrderFromSession(chatId, userId);
    return;
  }

  if (action === 'pickup:list') {
    await startPickupFlow(chatId);
    return;
  }

  if (action === 'pickup:confirm') {
    await confirmPickupFromSession(chatId);
    return;
  }

  if (action === 'expired:list') {
    await startExpiredFlow(chatId);
    return;
  }

  if (action === 'expired:confirm') {
    await confirmExpiredFromSession(chatId);
    return;
  }

  if (action === 'orders:list') {
    await startReportFlow(chatId);
    return;
  }

  if (action === 'report:current-week') {
    await sendOrdersReport(chatId);
    return;
  }

  if (action === 'report:date-manual') {
    await setSession(chatId, STATE_REPORT_WAITING_DATE);
    await sendTelegramMessage(chatId, 'Masukkan tanggal acuan format YYYY-MM-DD:');
    return;
  }

  if (action === 'customer:orders') {
    await startCustomerOrdersFlow(chatId);
    return;
  }

  await sendTelegramMessage(chatId, 'Action tidak dikenali. Ketik /start untuk membuka menu.');
}

async function handleSessionMessage(chatId, text) {
  const session = await getSession(chatId);

  if (!session) {
    return false;
  }

  if (session.state === STATE_CUSTOMER_WAITING_NAME) {
    await handleCustomerName(chatId, text);
    return true;
  }

  if (session.state === STATE_CUSTOMER_WAITING_NIK) {
    await handleCustomerNik(chatId, session, text);
    return true;
  }

  if (session.state === STATE_CUSTOMER_CONFIRM) {
    await sendTelegramMessage(chatId, 'Klik tombol Simpan atau Batal untuk melanjutkan.');
    return true;
  }

  if (session.state === STATE_ORDER_WAITING_DATE) {
    await handleOrderManualDate(chatId, text);
    return true;
  }

  if (session.state === STATE_ORDER_WAITING_CUSTOMER_QUERY) {
    await searchOrderCustomers(chatId, session, text);
    return true;
  }

  if (session.state === STATE_ORDER_WAITING_CUSTOMER_ID) {
    await handleOrderCustomerId(chatId, session, text);
    return true;
  }

  if (session.state === STATE_ORDER_CONFIRM) {
    await sendTelegramMessage(chatId, 'Klik tombol Proses atau Batal untuk melanjutkan.');
    return true;
  }

  if (session.state === STATE_REPORT_WAITING_DATE) {
    await handleReportManualDate(chatId, text);
    return true;
  }

  if (session.state === STATE_CUSTOMER_REPORT_WAITING_QUERY) {
    await searchCustomersForReport(chatId, session, text);
    return true;
  }

  if (session.state === STATE_CUSTOMER_REPORT_WAITING_ID) {
    await sendCustomerOrdersReport(chatId, session, text);
    return true;
  }

  if (session.state === STATE_PICKUP_WAITING_ORDER_ID) {
    await handlePickupOrderId(chatId, session, text);
    return true;
  }

  if (session.state === STATE_PICKUP_CONFIRM) {
    await sendTelegramMessage(chatId, 'Klik tombol Sudah Diambil atau Batal untuk melanjutkan.');
    return true;
  }

  if (session.state === STATE_EXPIRED_WAITING_ORDER_ID) {
    await handleExpiredOrderId(chatId, session, text);
    return true;
  }

  if (session.state === STATE_EXPIRED_CONFIRM) {
    await sendTelegramMessage(chatId, 'Klik tombol Expire atau Batal untuk melanjutkan.');
    return true;
  }

  await clearSession(chatId);
  return false;
}

function isDatabaseSetupError(error) {
  return ['ECONNREFUSED', 'ER_NO_SUCH_TABLE', 'ER_BAD_DB_ERROR'].includes(error.code);
}

export async function telegramWebhookHandler(request, reply) {
  const secret = request.headers['x-telegram-bot-api-secret-token'];

  if (config.telegram.webhookSecret && secret !== config.telegram.webhookSecret) {
    return reply.code(401).send({ ok: false, message: 'Invalid webhook secret' });
  }

  const update = request.body || {};
  const { chatId, userId, text } = getChatAndUser(update);

  if (!chatId) {
    return { ok: true };
  }

  if (!isAllowedTelegramUser(userId)) {
    await sendTelegramMessage(chatId, 'Maaf, kamu tidak punya akses ke bot ini.');
    return { ok: true };
  }

  try {
    if (text === '/start') {
      await clearSession(chatId);
      await sendMainMenu(chatId);
      return { ok: true };
    }

    if (update.callback_query) {
      await handleCallbackQuery(update, chatId, userId);
      return { ok: true };
    }

    if (await handleSessionMessage(chatId, text)) {
      return { ok: true };
    }

    await sendTelegramMessage(chatId, 'Ketik /start untuk membuka menu.');
  } catch (error) {
    request.log.error(error);

    if (isDatabaseSetupError(error)) {
      await sendTelegramMessage(
        chatId,
        'Database belum siap atau belum bisa diakses. Jalankan migration dulu dengan: npm run migrate',
      );
      return { ok: true };
    }

    await sendTelegramMessage(chatId, 'Terjadi error saat memproses request.');
  }

  return { ok: true };
}
