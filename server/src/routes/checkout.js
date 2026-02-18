const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { productsDb, transactionsDb } = require('../db');
const { logEvent, logError } = require('../logger');

// ─── Helpers ─────────────────────────────────────────────────────────────────

function calculateTotals(lineItems, discountPercent = 0) {
  const subtotal = lineItems.reduce((sum, li) => sum + li.price_cents * li.quantity, 0);
  const discountAmount = Math.round(subtotal * (discountPercent / 100));
  const taxRate = 8.25; // 8.25% tax
  const taxableAmount = subtotal - discountAmount;
  const tax = Math.round(taxableAmount * (taxRate / 100));
  const total = taxableAmount + tax;

  const totals = [
    { type: 'subtotal', amount: subtotal, currency: 'USD', label: 'Subtotal' },
  ];

  if (discountAmount > 0) {
    totals.push({ type: 'discount', amount: -discountAmount, currency: 'USD', label: `Discount (${discountPercent}% off)` });
  }

  totals.push({ type: 'tax', amount: tax, currency: 'USD', label: `Tax (${taxRate}%)` });
  totals.push({ type: 'total', amount: total, currency: 'USD', label: 'Total' });

  return totals;
}

function resolveLineItems(requestItems) {
  return requestItems.map((li) => {
    const product = productsDb.prepare('SELECT * FROM products WHERE id = ?').get(li.item?.id || li.item_id);
    const priceCents = product ? product.price_cents : 0;
    return {
      id: li.id || uuidv4(),
      item: {
        id: li.item?.id || li.item_id,
        title: product ? product.title : (li.item?.title || 'Unknown Product'),
        description: product ? product.description : '',
        price: { amount: priceCents, currency: 'USD' },
      },
      quantity: li.quantity || 1,
      price_cents: priceCents,
    };
  });
}

function buildFulfillmentResponse(fulfillmentReq, buyerInfo) {
  if (!fulfillmentReq) return null;

  const methods = (fulfillmentReq.methods || []).map((m) => {
    const method = {
      id: m.id || uuidv4(),
      type: m.type || 'shipping',
    };

    // If no destination selected yet, provide destinations from buyer address
    if (!m.selected_destination_id) {
      method.destinations = [];
      if (buyerInfo && buyerInfo.email) {
        method.destinations.push({
          id: uuidv4(),
          label: 'Home',
          address: {
            street_address: '123 Main St',
            address_locality: 'San Francisco',
            address_region: 'CA',
            address_country: 'US',
            postal_code: '94105',
          },
        });
        method.destinations.push({
          id: uuidv4(),
          label: 'Office',
          address: {
            street_address: '456 Market St',
            address_locality: 'San Francisco',
            address_region: 'CA',
            address_country: 'US',
            postal_code: '94103',
          },
        });
      }
    } else {
      method.selected_destination_id = m.selected_destination_id;
      // Provide shipping options once destination is selected
      if (!m.groups || m.groups.length === 0 || !m.groups[0].selected_option_id) {
        method.groups = [
          {
            id: uuidv4(),
            options: [
              {
                id: uuidv4(),
                label: 'Standard Shipping (5-7 business days)',
                amount: 599,
                currency: 'USD',
              },
              {
                id: uuidv4(),
                label: 'Express Shipping (2-3 business days)',
                amount: 1299,
                currency: 'USD',
              },
              {
                id: uuidv4(),
                label: 'Same Day Delivery',
                amount: 1999,
                currency: 'USD',
              },
            ],
          },
        ];
      } else {
        method.groups = m.groups;
      }
    }

    return method;
  });

  return { methods };
}

function determineStatus(checkout) {
  const hasLineItems = checkout.line_items && checkout.line_items.length > 0;
  const hasBuyer = checkout.buyer && checkout.buyer.email;
  const hasPayment = checkout.payment && checkout.payment.instruments && checkout.payment.instruments.length > 0;

  if (checkout.status === 'completed' || checkout.status === 'canceled') {
    return checkout.status;
  }

  if (hasLineItems && hasBuyer) {
    return 'ready_for_complete';
  }

  return 'incomplete';
}

// ─── Routes ──────────────────────────────────────────────────────────────────

// POST /checkout-sessions — Create checkout
router.post('/checkout-sessions', (req, res) => {
  logEvent('CHECKOUT_CREATE', 'Creating new checkout session');

  try {
    const { line_items, buyer, currency, payment } = req.body;

    if (!line_items || line_items.length === 0) {
      logError('CHECKOUT_CREATE', 'No line items provided');
      return res.status(400).json({ error: 'line_items are required' });
    }

    const resolvedItems = resolveLineItems(line_items);
    const discountPercent = 0;
    const totals = calculateTotals(resolvedItems, discountPercent);

    const checkoutId = uuidv4();
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 60000).toISOString(); // 30 min

    const checkout = {
      id: checkoutId,
      status: 'incomplete',
      currency: currency || 'USD',
      line_items: resolvedItems.map(({ price_cents, ...li }) => li),
      buyer: buyer || null,
      totals,
      payment: payment || { instruments: [], handlers: [] },
      fulfillment: null,
      discounts: null,
      messages: [],
      links: [],
      created_at: now,
      expires_at: expiresAt,
    };

    checkout.status = determineStatus(checkout);

    if (checkout.status === 'incomplete') {
      checkout.messages.push({
        type: 'info',
        code: 'checkout_created',
        message: 'Checkout session created. Add buyer information to proceed.',
      });
    }

    // Store in DB
    transactionsDb.prepare(`
      INSERT INTO checkout_sessions (id, status, currency, data, created_at, updated_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(checkoutId, checkout.status, checkout.currency, JSON.stringify(checkout), now, now, expiresAt);

    logEvent('CHECKOUT_CREATE', `Session ${checkoutId} created with status: ${checkout.status}, ${resolvedItems.length} items, total: ${totals[totals.length - 1].amount} cents`);

    res.status(201).json(checkout);
  } catch (err) {
    logError('CHECKOUT_CREATE', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /checkout-sessions/:id — Get checkout
router.get('/checkout-sessions/:id', (req, res) => {
  const { id } = req.params;
  logEvent('CHECKOUT_GET', `Retrieving checkout session: ${id}`);

  const row = transactionsDb.prepare('SELECT * FROM checkout_sessions WHERE id = ?').get(id);
  if (!row) {
    logError('CHECKOUT_GET', `Session ${id} not found`);
    return res.status(404).json({ error: 'Checkout session not found' });
  }

  const checkout = JSON.parse(row.data);
  logEvent('CHECKOUT_GET', `Session ${id} returned with status: ${checkout.status}`);
  res.json(checkout);
});

// PUT /checkout-sessions/:id — Update checkout
router.put('/checkout-sessions/:id', (req, res) => {
  const { id } = req.params;
  logEvent('CHECKOUT_UPDATE', `Updating checkout session: ${id}`);

  const row = transactionsDb.prepare('SELECT * FROM checkout_sessions WHERE id = ?').get(id);
  if (!row) {
    logError('CHECKOUT_UPDATE', `Session ${id} not found`);
    return res.status(404).json({ error: 'Checkout session not found' });
  }

  try {
    const existing = JSON.parse(row.data);

    if (existing.status === 'completed' || existing.status === 'canceled') {
      return res.status(409).json({ error: `Cannot update ${existing.status} checkout` });
    }

    const { line_items, buyer, currency, payment, fulfillment, discounts } = req.body;

    // Resolve line items
    if (line_items) {
      const resolvedItems = resolveLineItems(line_items);
      existing.line_items = resolvedItems.map(({ price_cents, ...li }) => li);

      // Calculate discounts
      let discountPercent = 0;
      if (discounts && discounts.codes) {
        const appliedDiscounts = [];
        for (const code of discounts.codes) {
          if (code === '10OFF') {
            discountPercent = 10;
            appliedDiscounts.push({ code: '10OFF', label: '10% Off', percent: 10 });
          } else if (code === '20OFF') {
            discountPercent = 20;
            appliedDiscounts.push({ code: '20OFF', label: '20% Off', percent: 20 });
          } else if (code === 'WELCOME') {
            discountPercent = 15;
            appliedDiscounts.push({ code: 'WELCOME', label: 'Welcome Discount 15%', percent: 15 });
          }
        }
        existing.discounts = { codes: discounts.codes, applied: appliedDiscounts };
        logEvent('DISCOUNT_APPLIED', `Discount codes ${discounts.codes.join(', ')} applied (${discountPercent}% off)`);
      } else if (existing.discounts && existing.discounts.applied) {
        discountPercent = existing.discounts.applied.reduce((sum, d) => sum + (d.percent || 0), 0);
      }

      // Recalculate totals with resolved items
      const itemsWithPrices = resolvedItems.map((li) => ({
        ...li,
        price_cents: li.price_cents,
      }));
      existing.totals = calculateTotals(itemsWithPrices, discountPercent);
    }

    if (buyer) existing.buyer = buyer;
    if (currency) existing.currency = currency;
    if (payment) existing.payment = payment;

    // Handle fulfillment
    if (fulfillment) {
      existing.fulfillment = buildFulfillmentResponse(fulfillment, existing.buyer);
      logEvent('FULFILLMENT_UPDATE', `Fulfillment updated: ${JSON.stringify(fulfillment.methods?.map(m => m.type))}`);
    }

    existing.status = determineStatus(existing);
    existing.messages = [];

    if (existing.status === 'ready_for_complete') {
      existing.messages.push({
        type: 'info',
        code: 'ready',
        message: 'Checkout is ready for completion. Submit payment to finalize.',
      });
    }

    const now = new Date().toISOString();
    transactionsDb.prepare(`
      UPDATE checkout_sessions SET status = ?, data = ?, updated_at = ? WHERE id = ?
    `).run(existing.status, JSON.stringify(existing), now, id);

    logEvent('CHECKOUT_UPDATE', `Session ${id} updated — status: ${existing.status}, total: ${existing.totals[existing.totals.length - 1].amount} cents`);
    res.json(existing);
  } catch (err) {
    logError('CHECKOUT_UPDATE', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /checkout-sessions/:id/complete — Complete checkout
router.post('/checkout-sessions/:id/complete', (req, res) => {
  const { id } = req.params;
  logEvent('CHECKOUT_COMPLETE', `Completing checkout session: ${id}`);

  const row = transactionsDb.prepare('SELECT * FROM checkout_sessions WHERE id = ?').get(id);
  if (!row) {
    logError('CHECKOUT_COMPLETE', `Session ${id} not found`);
    return res.status(404).json({ error: 'Checkout session not found' });
  }

  try {
    const checkout = JSON.parse(row.data);

    if (checkout.status === 'completed') {
      return res.status(409).json({ error: 'Checkout already completed' });
    }
    if (checkout.status === 'canceled') {
      return res.status(409).json({ error: 'Checkout was canceled' });
    }

    const { payment_data, risk_signals } = req.body;

    logEvent('PAYMENT_PROCESSING', `Processing payment for session ${id}`);
    if (payment_data) {
      logEvent('PAYMENT_INSTRUMENT', `Instrument type: ${payment_data.type || 'card'}, handler: ${payment_data.handler_id || 'unknown'}`);
    }
    if (risk_signals) {
      logEvent('RISK_SIGNALS', `IP: ${risk_signals.ip}, Browser: ${risk_signals.browser}`);
    }

    // Simulate payment processing
    const paymentToken = payment_data?.credential?.token || 'success_token';
    if (paymentToken === 'fail_token') {
      logEvent('PAYMENT_FAILED', 'Payment declined: fail_token received');
      checkout.status = 'incomplete';
      checkout.messages = [{
        type: 'error',
        code: 'payment_declined',
        message: 'Payment was declined. Please try a different payment method.',
      }];

      const now = new Date().toISOString();
      transactionsDb.prepare(`
        UPDATE checkout_sessions SET status = ?, data = ?, updated_at = ? WHERE id = ?
      `).run(checkout.status, JSON.stringify(checkout), now, id);

      return res.json(checkout);
    }

    // Payment successful — create order
    const orderId = uuidv4();
    const now = new Date().toISOString();

    const order = {
      id: orderId,
      checkout_id: id,
      status: 'placed',
      permalink_url: `${req.protocol}://${req.get('host')}/orders/${orderId}`,
      line_items: checkout.line_items,
      totals: checkout.totals,
      buyer: checkout.buyer,
      fulfillment: checkout.fulfillment,
      discounts: checkout.discounts,
      created_at: now,
    };

    transactionsDb.prepare(`
      INSERT INTO orders (id, checkout_id, status, data, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(orderId, id, 'placed', JSON.stringify(order), now, now);

    checkout.status = 'completed';
    checkout.order = { id: orderId, permalink_url: order.permalink_url };
    checkout.messages = [{
      type: 'info',
      code: 'order_placed',
      message: `Order ${orderId} has been placed successfully.`,
    }];

    transactionsDb.prepare(`
      UPDATE checkout_sessions SET status = ?, data = ?, updated_at = ? WHERE id = ?
    `).run('completed', JSON.stringify(checkout), now, id);

    logEvent('CHECKOUT_COMPLETE', `✓ Order ${orderId} placed for session ${id}. Total: ${checkout.totals[checkout.totals.length - 1].amount} cents`);
    logEvent('ORDER_CREATED', `Order ${orderId} — ${checkout.line_items.length} items, buyer: ${checkout.buyer?.email || 'unknown'}`);

    res.json(checkout);
  } catch (err) {
    logError('CHECKOUT_COMPLETE', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /checkout-sessions/:id/cancel — Cancel checkout
router.post('/checkout-sessions/:id/cancel', (req, res) => {
  const { id } = req.params;
  logEvent('CHECKOUT_CANCEL', `Canceling checkout session: ${id}`);

  const row = transactionsDb.prepare('SELECT * FROM checkout_sessions WHERE id = ?').get(id);
  if (!row) {
    return res.status(404).json({ error: 'Checkout session not found' });
  }

  const checkout = JSON.parse(row.data);
  checkout.status = 'canceled';
  checkout.messages = [{
    type: 'info',
    code: 'canceled',
    message: 'Checkout session has been canceled.',
  }];

  const now = new Date().toISOString();
  transactionsDb.prepare(`
    UPDATE checkout_sessions SET status = ?, data = ?, updated_at = ? WHERE id = ?
  `).run('canceled', JSON.stringify(checkout), now, id);

  logEvent('CHECKOUT_CANCEL', `Session ${id} canceled`);
  res.json(checkout);
});

module.exports = router;
