const express = require('express');
const router = express.Router();
const { transactionsDb } = require('../db');
const { logEvent, logError } = require('../logger');

// GET /orders/:id — Get order details
router.get('/orders/:id', (req, res) => {
  const { id } = req.params;
  logEvent('ORDER_GET', `Retrieving order: ${id}`);

  const row = transactionsDb.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!row) {
    logError('ORDER_GET', `Order ${id} not found`);
    return res.status(404).json({ error: 'Order not found' });
  }

  const order = JSON.parse(row.data);
  logEvent('ORDER_GET', `Order ${id} returned — status: ${order.status}`);
  res.json(order);
});

// POST /testing/simulate-shipping/:id — Simulate shipping
router.post('/testing/simulate-shipping/:id', (req, res) => {
  const { id } = req.params;
  logEvent('SIMULATE_SHIPPING', `Simulating shipping for order: ${id}`);

  const row = transactionsDb.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!row) {
    logError('SIMULATE_SHIPPING', `Order ${id} not found`);
    return res.status(404).json({ error: 'Order not found' });
  }

  const order = JSON.parse(row.data);
  order.status = 'shipped';
  order.shipping = {
    carrier: 'UCP Express',
    tracking_number: `UCP${Date.now()}`,
    estimated_delivery: new Date(Date.now() + 5 * 86400000).toISOString(),
    shipped_at: new Date().toISOString(),
  };

  const now = new Date().toISOString();
  transactionsDb.prepare(`
    UPDATE orders SET status = ?, data = ?, updated_at = ? WHERE id = ?
  `).run('shipped', JSON.stringify(order), now, id);

  logEvent('SIMULATE_SHIPPING', `✓ Order ${id} marked as shipped — tracking: ${order.shipping.tracking_number}`);

  // Simulate webhook notification
  logEvent('WEBHOOK_NOTIFICATION', `Order ${id} shipping webhook would be sent to platform callback URL`);

  res.json(order);
});

// GET /orders — List all orders
router.get('/orders', (req, res) => {
  logEvent('ORDER_LIST', 'Listing all orders');
  const rows = transactionsDb.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  const orders = rows.map((r) => JSON.parse(r.data));
  res.json({ orders });
});

module.exports = router;
