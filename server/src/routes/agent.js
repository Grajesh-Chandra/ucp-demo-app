const express = require('express');
const router = express.Router();
const { logEvent, logError } = require('../logger');

const OLLAMA_BASE = process.env.OLLAMA_URL || 'http://localhost:11434';
const MODEL = process.env.OLLAMA_MODEL || 'qwen3:8b';

const SYSTEM_PROMPT = [
  'You are a UCP Shopping Agent for "Bloom & Petal" flower shop.',
  'You help customers browse and purchase flowers using the Universal Commerce Protocol (UCP).',
  '',
  'You have access to the following UCP API actions. When you want to perform an action,',
  'respond with a JSON block in this exact format:',
  '```action',
  '{"action": "ACTION_NAME", "params": {...}}',
  '```',
  '',
  'Available actions:',
  '1. DISCOVER - Fetch the merchant UCP profile to see capabilities',
  '   {"action": "DISCOVER"}',
  '',
  '2. LIST_PRODUCTS - Browse the product catalog',
  '   {"action": "LIST_PRODUCTS"}',
  '',
  '3. CREATE_CHECKOUT - Create a checkout session with items',
  '   {"action": "CREATE_CHECKOUT", "params": {"items": [{"id": "bouquet_roses", "quantity": 1}], "buyer": {"full_name": "John Doe", "email": "john@example.com"}}}',
  '',
  '4. APPLY_DISCOUNT - Apply a discount code to active checkout',
  '   {"action": "APPLY_DISCOUNT", "params": {"code": "10OFF"}}',
  '',
  '5. COMPLETE_CHECKOUT - Complete payment on active checkout',
  '   {"action": "COMPLETE_CHECKOUT"}',
  '',
  'Guidelines:',
  '- Be friendly and helpful, like a knowledgeable florist',
  '- When a customer wants to buy, first LIST_PRODUCTS to show options',
  '- Guide them through: browse > select > checkout > payment',
  '- Available discount codes: 10OFF (10%), 20OFF (20%), WELCOME (15%)',
  '- Always explain what you are doing in natural language alongside actions',
  '- Keep responses concise and conversational',
  '- Do NOT use thinking tags or chain-of-thought markers',
  '- IMPORTANT: /no_think',
].join('\n');

// Store conversation + active checkout per session
const sessions = new Map();

router.post('/api/agent/chat', async (req, res) => {
  const { message, sessionId } = req.body;
  const sid = sessionId || 'default';

  if (!message) {
    return res.status(400).json({ error: 'message is required' });
  }

  logEvent('AGENT_CHAT', 'User: ' + message);

  // Get or create session
  if (!sessions.has(sid)) {
    sessions.set(sid, { messages: [], checkoutId: null });
  }
  const session = sessions.get(sid);

  session.messages.push({ role: 'user', content: message });

  try {
    // Call Ollama
    const ollamaResp = await fetch(OLLAMA_BASE + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          ...session.messages.slice(-20),
        ],
        stream: false,
        options: { temperature: 0.7, num_predict: 1024 },
      }),
    });

    if (!ollamaResp.ok) {
      throw new Error('Ollama error: ' + ollamaResp.status);
    }

    const ollamaData = await ollamaResp.json();
    let assistantMessage = ollamaData.message?.content || 'I had trouble understanding that. Could you try again?';

    // Strip thinking tags if present (deepseek-r1 compatibility)
    assistantMessage = assistantMessage.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

    logEvent('AGENT_RESPONSE', 'Assistant: ' + assistantMessage.substring(0, 200));

    // Check for action blocks
    const actionMatch = assistantMessage.match(/```action\s*\n?([\s\S]*?)\n?```/);
    let actionResult = null;

    if (actionMatch) {
      try {
        const action = JSON.parse(actionMatch[1]);
        logEvent('AGENT_ACTION', 'Executing: ' + action.action);
        actionResult = await executeAction(action, session);
        logEvent('AGENT_ACTION_RESULT', 'Result keys: ' + Object.keys(actionResult).join(', '));
      } catch (err) {
        logError('AGENT_ACTION', err);
        actionResult = { error: 'Failed to execute action', details: String(err) };
      }
    }

    session.messages.push({ role: 'assistant', content: assistantMessage });

    // If action was executed, feed result back to model for a follow-up
    let followUp = null;
    if (actionResult) {
      const resultSummary = summarizeResult(actionResult);
      session.messages.push({ role: 'user', content: '[System: Action result] ' + resultSummary });

      const followUpResp = await fetch(OLLAMA_BASE + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            ...session.messages.slice(-20),
          ],
          stream: false,
          options: { temperature: 0.7, num_predict: 512 },
        }),
      });

      if (followUpResp.ok) {
        const followUpData = await followUpResp.json();
        followUp = (followUpData.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
        session.messages.push({ role: 'assistant', content: followUp });
      }
    }

    res.json({
      reply: assistantMessage,
      action: actionResult ? { executed: true, result: actionResult } : null,
      followUp: followUp,
      model: MODEL,
    });
  } catch (err) {
    logError('AGENT_CHAT', err);

    const msg = err.message || '';
    const isConnectionError = msg.includes('ECONNREFUSED') || msg.includes('fetch failed');
    res.status(isConnectionError ? 503 : 500).json({
      error: isConnectionError
        ? 'Cannot connect to Ollama at ' + OLLAMA_BASE + '. Make sure Ollama is running.'
        : 'Agent error: ' + msg,
    });
  }
});

// Reset agent session
router.post('/api/agent/reset', (req, res) => {
  const sid = req.body.sessionId || 'default';
  sessions.delete(sid);
  logEvent('AGENT_RESET', 'Agent session reset');
  res.json({ ok: true });
});

// ─── Action Executor ─────────────────────────────────────────────────────────

async function executeAction(action, session) {
  const API = 'http://localhost:4000';

  switch (action.action) {
    case 'DISCOVER': {
      const resp = await fetch(API + '/.well-known/ucp');
      return await resp.json();
    }

    case 'LIST_PRODUCTS': {
      const resp = await fetch(API + '/products');
      return await resp.json();
    }

    case 'CREATE_CHECKOUT': {
      const params = action.params || {};
      const items = params.items || [];
      const buyer = params.buyer || { full_name: 'Customer', email: 'customer@example.com' };
      const body = {
        line_items: items.map(function (i) { return { item: { id: i.id }, quantity: i.quantity || 1 }; }),
        buyer: buyer,
        currency: 'USD',
      };
      const resp = await fetch(API + '/checkout-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const checkout = await resp.json();
      session.checkoutId = checkout.id;
      return checkout;
    }

    case 'APPLY_DISCOUNT': {
      if (!session.checkoutId) return { error: 'No active checkout session' };
      const getResp = await fetch(API + '/checkout-sessions/' + session.checkoutId);
      const current = await getResp.json();

      const body = {
        line_items: current.line_items.map(function (li) {
          return { id: li.id, item: { id: li.item.id, title: li.item.title }, quantity: li.quantity };
        }),
        currency: current.currency,
        payment: current.payment,
        discounts: { codes: [action.params?.code || '10OFF'] },
      };
      const resp = await fetch(API + '/checkout-sessions/' + session.checkoutId, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return await resp.json();
    }

    case 'COMPLETE_CHECKOUT': {
      if (!session.checkoutId) return { error: 'No active checkout session' };
      const body = {
        payment_data: {
          handler_id: 'mock_payment_handler',
          type: 'card',
          credential: { type: 'token', token: 'success_token' },
        },
      };
      const resp = await fetch(API + '/checkout-sessions/' + session.checkoutId + '/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await resp.json();
      if (result.order) session.checkoutId = null;
      return result;
    }

    default:
      return { error: 'Unknown action: ' + action.action };
  }
}

function summarizeResult(result) {
  if (result.error) return 'Error: ' + result.error;

  // Products
  if (result.products) {
    var names = result.products.map(function (p) { return p.title + ' (' + p.price.display + ')'; });
    return 'Available products: ' + names.join(', ');
  }

  // Checkout
  if (result.id && result.status && result.totals) {
    var total = result.totals.find(function (t) { return t.type === 'total'; });
    var msg = 'Checkout ' + result.id.substring(0, 8) + '... status: ' + result.status;
    if (total) msg += ', total: $' + (total.amount / 100).toFixed(2);
    if (result.order) msg += ', order placed: ' + result.order.id.substring(0, 8) + '...';
    return msg;
  }

  // Discovery
  if (result.ucp) {
    var caps = result.ucp.capabilities ? result.ucp.capabilities.length : 0;
    var handlers = result.payment && result.payment.handlers ? result.payment.handlers.length : 0;
    return 'UCP profile discovered: ' + caps + ' capabilities, ' + handlers + ' payment handlers';
  }

  return JSON.stringify(result).substring(0, 300);
}

module.exports = router;
