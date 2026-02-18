'use client';

import { useState, useEffect, useRef, useCallback } from 'react';

const API_BASE = 'http://localhost:4000';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Product {
  id: string;
  title: string;
  description: string;
  price: { amount: number; currency: string; display: string };
  image_url: string;
  category: string;
}

interface CartItem {
  product: Product;
  quantity: number;
}

interface LogEntry {
  id: number;
  method: string;
  url: string;
  status: number;
  request: Record<string, unknown> | null;
  response: Record<string, unknown> | null;
  timestamp: string;
  step: string;
}

interface CheckoutData {
  id: string;
  status: string;
  currency: string;
  line_items: Array<{
    id: string;
    item: { id: string; title: string; price?: { amount: number } };
    quantity: number;
  }>;
  buyer: { full_name: string; email: string } | null;
  totals: Array<{ type: string; amount: number; currency: string; label: string }>;
  payment: unknown;
  fulfillment: unknown;
  discounts: { codes: string[]; applied: Array<{ code: string; label: string; percent: number }> } | null;
  messages: Array<{ type: string; code: string; message: string }>;
  order?: { id: string; permalink_url: string };
}

interface AgentMessage {
  role: 'user' | 'assistant' | 'action';
  content: string;
  action?: { executed: boolean; result: Record<string, unknown> };
  timestamp: string;
}

interface OrderData {
  id: string;
  checkout_id: string;
  status: string;
  line_items: unknown[];
  totals: unknown[];
  buyer: unknown;
  fulfillment: unknown;
  discounts: unknown;
  shipping?: { carrier: string; tracking_number: string; estimated_delivery: string; shipped_at: string };
  created_at: string;
  [key: string]: unknown;
}

// ─── Emojis for products ─────────────────────────────────────────────────────

const PRODUCT_EMOJIS: Record<string, string> = {
  bouquet_roses: '🌹',
  bouquet_sunflowers: '🌻',
  bouquet_lilies: '🌸',
  bouquet_mixed: '💐',
  pot_ceramic: '🪴',
  plant_succulent: '🌵',
};

// ─── JSON Syntax Highlighter ─────────────────────────────────────────────────

function highlightJson(obj: unknown): string {
  const json = JSON.stringify(obj, null, 2);
  return json
    .replace(/"([^"]+)":/g, '<span class="json-key">"$1"</span>:')
    .replace(/: "([^"]*?)"/g, ': <span class="json-string">"$1"</span>')
    .replace(/: (\d+\.?\d*)/g, ': <span class="json-number">$1</span>')
    .replace(/: (true|false)/g, ': <span class="json-boolean">$1</span>')
    .replace(/: (null)/g, ': <span class="json-null">$1</span>');
}

// ─── Main Component ──────────────────────────────────────────────────────────

export default function Home() {
  const [activeTab, setActiveTab] = useState(0);
  const [discoveryData, setDiscoveryData] = useState<unknown>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [checkoutData, setCheckoutData] = useState<CheckoutData | null>(null);
  const [buyerInfo, setBuyerInfo] = useState({ full_name: 'John Doe', email: 'john.doe@example.com' });
  const [discountCode, setDiscountCode] = useState('');
  const [protocolLogs, setProtocolLogs] = useState<LogEntry[]>([]);
  const [serverLogs, setServerLogs] = useState('');
  const [loading, setLoading] = useState(false);
  const [orderData, setOrderData] = useState<OrderData | null>(null);
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [agentInput, setAgentInput] = useState('');
  const [agentLoading, setAgentLoading] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<'unknown' | 'connected' | 'error'>('unknown');
  const logCounter = useRef(0);
  const logPanelRef = useRef<HTMLDivElement>(null);
  const agentChatRef = useRef<HTMLDivElement>(null);

  const addLog = useCallback((method: string, url: string, status: number, request: Record<string, unknown> | null, response: Record<string, unknown> | null, step: string) => {
    logCounter.current += 1;
    const entry: LogEntry = {
      id: logCounter.current,
      method,
      url,
      status,
      request,
      response,
      timestamp: new Date().toISOString(),
      step,
    };
    setProtocolLogs((prev) => [...prev, entry]);
    setTimeout(() => {
      if (logPanelRef.current) {
        logPanelRef.current.scrollTop = logPanelRef.current.scrollHeight;
      }
    }, 100);
  }, []);

  // ─── API Calls ─────────────────────────────────────────────────────────────

  const fetchDiscovery = async () => {
    setLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/.well-known/ucp`);
      const data = await resp.json();
      setDiscoveryData(data);
      addLog('GET', '/.well-known/ucp', resp.status, null, data, 'Discovery');
    } catch (err) {
      addLog('GET', '/.well-known/ucp', 0, null, { error: String(err) }, 'Discovery');
    }
    setLoading(false);
  };

  const fetchProducts = async () => {
    try {
      const resp = await fetch(`${API_BASE}/products`);
      const data = await resp.json();
      setProducts(data.products || []);
      addLog('GET', '/products', resp.status, null, data, 'Products');
    } catch (err) {
      addLog('GET', '/products', 0, null, { error: String(err) }, 'Products');
    }
  };

  const createCheckout = async () => {
    if (cart.length === 0) return;
    setLoading(true);

    const disc = discoveryData as { payment?: { handlers?: unknown[] } };
    const supportedHandlers = disc?.payment?.handlers || [];

    const body = {
      line_items: cart.map((ci) => ({
        item: { id: ci.product.id, title: ci.product.title },
        quantity: ci.quantity,
      })),
      buyer: buyerInfo,
      currency: 'USD',
      payment: {
        instruments: [],
        handlers: supportedHandlers,
      },
    };

    try {
      const resp = await fetch(`${API_BASE}/checkout-sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'UCP-Agent': 'profile="https://demo.example/profile"',
          'request-signature': 'demo',
          'idempotency-key': crypto.randomUUID(),
          'request-id': crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      setCheckoutData(data);
      addLog('POST', '/checkout-sessions', resp.status, body, data, 'Create Checkout');
      setActiveTab(3);
    } catch (err) {
      addLog('POST', '/checkout-sessions', 0, body, { error: String(err) }, 'Create Checkout');
    }
    setLoading(false);
  };

  const applyDiscount = async () => {
    if (!checkoutData || !discountCode) return;
    setLoading(true);

    const body = {
      id: checkoutData.id,
      line_items: checkoutData.line_items.map((li) => ({
        id: li.id,
        item: { id: li.item.id, title: li.item.title },
        quantity: li.quantity,
      })),
      currency: checkoutData.currency,
      payment: checkoutData.payment,
      discounts: { codes: [discountCode] },
    };

    try {
      const resp = await fetch(`${API_BASE}/checkout-sessions/${checkoutData.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'UCP-Agent': 'profile="https://demo.example/profile"',
          'request-signature': 'demo',
          'idempotency-key': crypto.randomUUID(),
          'request-id': crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      setCheckoutData(data);
      addLog('PUT', `/checkout-sessions/${checkoutData.id}`, resp.status, body, data, 'Apply Discount');
    } catch (err) {
      addLog('PUT', `/checkout-sessions/${checkoutData.id}`, 0, body, { error: String(err) }, 'Apply Discount');
    }
    setLoading(false);
  };

  const requestFulfillment = async () => {
    if (!checkoutData) return;
    setLoading(true);

    const body = {
      id: checkoutData.id,
      line_items: checkoutData.line_items.map((li) => ({
        id: li.id,
        item: { id: li.item.id, title: li.item.title },
        quantity: li.quantity,
      })),
      currency: checkoutData.currency,
      payment: checkoutData.payment,
      fulfillment: { methods: [{ type: 'shipping' }] },
    };

    try {
      const resp = await fetch(`${API_BASE}/checkout-sessions/${checkoutData.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'UCP-Agent': 'profile="https://demo.example/profile"',
          'request-signature': 'demo',
          'idempotency-key': crypto.randomUUID(),
          'request-id': crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      setCheckoutData(data);
      addLog('PUT', `/checkout-sessions/${checkoutData.id}`, resp.status, body, data, 'Request Fulfillment');
    } catch (err) {
      addLog('PUT', `/checkout-sessions/${checkoutData.id}`, 0, body, { error: String(err) }, 'Request Fulfillment');
    }
    setLoading(false);
  };

  const completeCheckout = async () => {
    if (!checkoutData) return;
    setLoading(true);

    const body = {
      payment_data: {
        id: 'instr_demo_card',
        handler_id: 'mock_payment_handler',
        handler_name: 'dev.ucp.mock_payment',
        type: 'card',
        brand: 'Visa',
        last_digits: '4242',
        credential: { type: 'token', token: 'success_token' },
        billing_address: {
          street_address: '123 Main St',
          address_locality: 'San Francisco',
          address_region: 'CA',
          address_country: 'US',
          postal_code: '94105',
        },
      },
      risk_signals: { ip: '127.0.0.1', browser: 'UCP Demo App' },
    };

    try {
      const resp = await fetch(`${API_BASE}/checkout-sessions/${checkoutData.id}/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'UCP-Agent': 'profile="https://demo.example/profile"',
          'request-signature': 'demo',
          'idempotency-key': crypto.randomUUID(),
          'request-id': crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      setCheckoutData(data);
      addLog('POST', `/checkout-sessions/${checkoutData.id}/complete`, resp.status, body, data, 'Complete Checkout');
      if (data.order) {
        setActiveTab(4);
        // Fetch order details
        const orderResp = await fetch(`${API_BASE}/orders/${data.order.id}`);
        const ord = await orderResp.json();
        setOrderData(ord);
        addLog('GET', `/orders/${data.order.id}`, orderResp.status, null, ord, 'Get Order');
      }
    } catch (err) {
      addLog('POST', `/checkout-sessions/${checkoutData.id}/complete`, 0, body, { error: String(err) }, 'Complete Checkout');
    }
    setLoading(false);
  };

  const simulateShipping = async () => {
    const orderId = orderData?.id;
    if (!orderId) return;
    setLoading(true);

    try {
      const resp = await fetch(`${API_BASE}/testing/simulate-shipping/${orderId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await resp.json();
      setOrderData(data);
      addLog('POST', `/testing/simulate-shipping/${orderId}`, resp.status, null, data, 'Simulate Shipping');
    } catch (err) {
      addLog('POST', `/testing/simulate-shipping/${orderId}`, 0, null, { error: String(err) }, 'Simulate Shipping');
    }
    setLoading(false);
  };

  // ─── Agent helpers ─────────────────────────────────────────────────────────

  const checkOllama = async () => {
    try {
      const resp = await fetch(API_BASE + '/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'hello', sessionId: 'probe' }),
      });
      if (resp.ok) {
        setOllamaStatus('connected');
        // Reset probe session
        await fetch(API_BASE + '/api/agent/reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: 'probe' }),
        });
      } else {
        setOllamaStatus('error');
      }
    } catch {
      setOllamaStatus('error');
    }
  };

  const sendAgentMessage = async () => {
    if (!agentInput.trim() || agentLoading) return;
    const userMsg = agentInput.trim();
    setAgentInput('');
    setAgentLoading(true);

    setAgentMessages((prev) => [...prev, { role: 'user', content: userMsg, timestamp: new Date().toISOString() }]);

    try {
      const resp = await fetch(API_BASE + '/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMsg }),
      });
      const data = await resp.json();

      if (data.error) {
        setAgentMessages((prev) => [...prev, { role: 'assistant', content: '❌ ' + data.error, timestamp: new Date().toISOString() }]);
      } else {
        // Clean the reply — remove the action block for display
        let cleanReply = data.reply.replace(/```action[\s\S]*?```/g, '').trim();
        if (!cleanReply) cleanReply = 'Executing action...';

        setAgentMessages((prev) => [...prev, { role: 'assistant', content: cleanReply, timestamp: new Date().toISOString() }]);

        if (data.action) {
          setAgentMessages((prev) => [...prev, {
            role: 'action',
            content: JSON.stringify(data.action.result, null, 2),
            action: data.action,
            timestamp: new Date().toISOString(),
          }]);
        }

        if (data.followUp) {
          setAgentMessages((prev) => [...prev, { role: 'assistant', content: data.followUp, timestamp: new Date().toISOString() }]);
        }
      }

      addLog('POST', '/api/agent/chat', resp.status, { message: userMsg } as Record<string, unknown>, data as Record<string, unknown>, 'AI Agent');
    } catch (err) {
      setAgentMessages((prev) => [...prev, { role: 'assistant', content: '❌ Connection error: ' + String(err), timestamp: new Date().toISOString() }]);
    }

    setAgentLoading(false);
    setTimeout(() => {
      if (agentChatRef.current) agentChatRef.current.scrollTop = agentChatRef.current.scrollHeight;
    }, 100);
  };

  const resetAgent = async () => {
    try {
      await fetch(API_BASE + '/api/agent/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
    } catch { /* ignore */ }
    setAgentMessages([]);
  };

  const fetchServerLogs = async () => {
    try {
      const resp = await fetch(`${API_BASE}/api/logs`);
      const data = await resp.json();
      setServerLogs(data.logs || '(No logs yet)');
    } catch {
      setServerLogs('(Error connecting to server)');
    }
  };

  // ─── Cart helpers ──────────────────────────────────────────────────────────

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((ci) => ci.product.id === product.id);
      if (existing) {
        return prev.map((ci) =>
          ci.product.id === product.id ? { ...ci, quantity: ci.quantity + 1 } : ci
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => {
      const existing = prev.find((ci) => ci.product.id === productId);
      if (existing && existing.quantity > 1) {
        return prev.map((ci) =>
          ci.product.id === productId ? { ...ci, quantity: ci.quantity - 1 } : ci
        );
      }
      return prev.filter((ci) => ci.product.id !== productId);
    });
  };

  const cartTotal = cart.reduce((sum, ci) => sum + ci.product.price.amount * ci.quantity, 0);

  // ─── Auto-load ──────────────────────────────────────────────────────────────

  useEffect(() => {
    fetchDiscovery();
    fetchProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Tabs ──────────────────────────────────────────────────────────────────

  const tabs = [
    { label: 'Discovery', icon: '🔍', step: '0' },
    { label: 'Products', icon: '🛍️', step: '1' },
    { label: 'Cart', icon: '🛒', step: '2' },
    { label: 'Checkout', icon: '💳', step: '3' },
    { label: 'Order', icon: '📦', step: '4' },
    { label: 'Server Logs', icon: '📋', step: '—' },
    { label: 'AI Agent', icon: '🤖', step: '✦' },
  ];

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <div className="header-brand">
          <div className="header-logo">🌸</div>
          <div>
            <div className="header-title">Bloom & Petal — UCP Demo</div>
            <div className="header-subtitle">Universal Commerce Protocol v2026-01-11</div>
          </div>
        </div>
        <div className="header-badge">
          <span className="dot"></span>
          Server Connected — localhost:4000
        </div>
      </header>

      {/* Flow Steps */}
      <div style={{ padding: '16px 32px', borderBottom: '1px solid var(--border-subtle)', background: 'rgba(255,255,255,0.01)' }}>
        <div className="flow-steps">
          {['Discovery', 'Browse Products', 'Build Cart', 'Checkout Session', 'Payment', 'Order Confirmation'].map((step, i) => (
            <div className="flow-step" key={step}>
              <div className={`flow-step-box ${i === activeTab ? 'active' : ''} ${i < activeTab ? 'done' : ''}`}>
                {i < activeTab ? '✓ ' : ''}{step}
              </div>
              {i < 5 && <div className="flow-arrow">→</div>}
            </div>
          ))}
        </div>
      </div>

      {/* Nav Tabs */}
      <div className="nav-tabs">
        {tabs.map((tab, i) => (
          <button
            key={tab.label}
            className={`nav-tab ${activeTab === i ? 'active' : ''} ${i < activeTab ? 'completed' : ''}`}
            onClick={() => {
              setActiveTab(i);
              if (i === 5) fetchServerLogs();
            if (i === 6 && ollamaStatus === 'unknown') checkOllama();
          }}
          >
            <span className="tab-icon">{tab.icon}</span>
            <span className="step-num">{tab.step}</span>
            {tab.label}
            {i === 2 && cart.length > 0 && (
              <span style={{ background: 'var(--accent-cyan)', color: 'white', borderRadius: '10px', padding: '2px 7px', fontSize: '11px', fontWeight: 700 }}>
                {cart.reduce((s, c) => s + c.quantity, 0)}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <div className="main-content">
        <div className="content-panel">
          {/* Tab 0: Discovery */}
          {activeTab === 0 && (
            <div className="fade-in">
              <h2 className="section-title">🔍 UCP Discovery</h2>
              <p className="section-desc">
                Step 0: Query the merchant&apos;s <code style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)', background: 'rgba(6,182,212,0.1)', padding: '2px 6px', borderRadius: '4px' }}>/.well-known/ucp</code> endpoint to discover supported capabilities, extensions, and payment handlers.
              </p>

              {loading ? (
                <div className="loading-overlay"><div className="spinner"></div>Fetching profile...</div>
              ) : discoveryData ? (
                <>
                  <div className="discovery-grid" style={{ marginBottom: 24 }}>
                    <div className="glass-card">
                      <div className="glass-card-header">
                        <span className="glass-card-title">
                          <span className="icon" style={{ background: 'rgba(6,182,212,0.15)' }}>🏪</span>
                          Service
                        </span>
                      </div>
                      {Object.entries((discoveryData as { ucp: { services: Record<string, unknown> } }).ucp.services).map(([name, svc]) => (
                        <div key={name} className="capability-card" style={{ marginBottom: 8 }}>
                          <div className="capability-name">{name}</div>
                          <div className="capability-version">Version: {(svc as { version: string }).version}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                            REST endpoint: {((svc as { rest?: { endpoint?: string } }).rest?.endpoint) || 'N/A'}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="glass-card">
                      <div className="glass-card-header">
                        <span className="glass-card-title">
                          <span className="icon" style={{ background: 'rgba(139,92,246,0.15)' }}>⚡</span>
                          Capabilities
                        </span>
                      </div>
                      {(discoveryData as { ucp: { capabilities: Array<{ name: string; version: string; extends: string | null }> } }).ucp.capabilities.map((cap) => (
                        <div key={cap.name} className="capability-card" style={{ marginBottom: 8 }}>
                          <div className="capability-name">{cap.name}</div>
                          <div className="capability-version">v{cap.version}</div>
                          {cap.extends && <div className="capability-extends">↳ extends {cap.extends}</div>}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="glass-card">
                    <div className="glass-card-header">
                      <span className="glass-card-title">
                        <span className="icon" style={{ background: 'rgba(16,185,129,0.15)' }}>💳</span>
                        Payment Handlers
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      {(discoveryData as { payment: { handlers: Array<{ id: string; name: string; version: string; config: Record<string, unknown> }> } }).payment.handlers.map((h) => (
                        <div key={h.id} className="capability-card">
                          <div className="capability-name">{h.name}</div>
                          <div className="capability-version">ID: {h.id}</div>
                          <div className="capability-version">v{h.version}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ marginTop: 20, display: 'flex', gap: 12 }}>
                    <button className="btn btn-primary" onClick={() => { setActiveTab(1); }}>
                      Next: Browse Products →
                    </button>
                    <button className="btn btn-secondary" onClick={fetchDiscovery}>↻ Refresh</button>
                  </div>
                </>
              ) : (
                <button className="btn btn-primary" onClick={fetchDiscovery}>Fetch Discovery Profile</button>
              )}
            </div>
          )}

          {/* Tab 1: Products */}
          {activeTab === 1 && (
            <div className="fade-in">
              <h2 className="section-title">🛍️ Product Catalog</h2>
              <p className="section-desc">
                Step 1: Browse the merchant&apos;s product catalog. Click products to add them to your cart.
              </p>

              <div className="products-grid">
                {products.map((p) => {
                  const inCart = cart.find((ci) => ci.product.id === p.id);
                  return (
                    <div key={p.id} className={`product-card ${inCart ? 'in-cart' : ''}`} onClick={() => addToCart(p)}>
                      <div className="product-image">{PRODUCT_EMOJIS[p.id] || '🌺'}</div>
                      <div className="product-info">
                        <div className="product-title">{p.title}</div>
                        <div className="product-desc">{p.description}</div>
                        <div className="product-footer">
                          <div className="product-price">{p.price.display}</div>
                          {inCart && (
                            <div className="product-qty" onClick={(e) => e.stopPropagation()}>
                              <button className="qty-btn" onClick={() => removeFromCart(p.id)}>−</button>
                              <span className="qty-value">{inCart.quantity}</span>
                              <button className="qty-btn" onClick={() => addToCart(p)}>+</button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {cart.length > 0 && (
                <div style={{ marginTop: 24, display: 'flex', gap: 12, alignItems: 'center' }}>
                  <button className="btn btn-primary" onClick={() => setActiveTab(2)}>
                    View Cart ({cart.reduce((s, c) => s + c.quantity, 0)} items) →
                  </button>
                  <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                    Total: <strong style={{ color: 'var(--accent-cyan)' }}>${(cartTotal / 100).toFixed(2)}</strong>
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Cart */}
          {activeTab === 2 && (
            <div className="fade-in">
              <h2 className="section-title">🛒 Shopping Cart</h2>
              <p className="section-desc">
                Step 2: Review your cart and enter buyer information before creating a UCP checkout session.
              </p>

              {cart.length === 0 ? (
                <div className="glass-card" style={{ textAlign: 'center', padding: 40 }}>
                  <div style={{ fontSize: 48, marginBottom: 12 }}>🛒</div>
                  <div style={{ color: 'var(--text-secondary)' }}>Your cart is empty. Go back and add some flowers!</div>
                  <button className="btn btn-secondary" style={{ marginTop: 16 }} onClick={() => setActiveTab(1)}>← Browse Products</button>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: 24 }}>
                  <div>
                    {cart.map((ci) => (
                      <div key={ci.product.id} className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 12 }}>
                        <div style={{ fontSize: 36 }}>{PRODUCT_EMOJIS[ci.product.id] || '🌺'}</div>
                        <div style={{ flex: 1 }}>
                          <div className="product-title">{ci.product.title}</div>
                          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{ci.product.price.display} each</div>
                        </div>
                        <div className="product-qty">
                          <button className="qty-btn" onClick={() => removeFromCart(ci.product.id)}>−</button>
                          <span className="qty-value">{ci.quantity}</span>
                          <button className="qty-btn" onClick={() => addToCart(ci.product)}>+</button>
                        </div>
                        <div style={{ fontWeight: 700, minWidth: 70, textAlign: 'right', color: 'var(--accent-cyan)' }}>
                          ${(ci.product.price.amount * ci.quantity / 100).toFixed(2)}
                        </div>
                      </div>
                    ))}

                    {/* Buyer Info */}
                    <div className="glass-card" style={{ marginTop: 16 }}>
                      <div className="glass-card-title" style={{ marginBottom: 16 }}>
                        <span className="icon" style={{ background: 'rgba(139,92,246,0.15)' }}>👤</span>
                        Buyer Information
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div className="form-group">
                          <label className="form-label">Full Name</label>
                          <input className="form-input" value={buyerInfo.full_name} onChange={(e) => setBuyerInfo({ ...buyerInfo, full_name: e.target.value })} />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Email</label>
                          <input className="form-input" value={buyerInfo.email} onChange={(e) => setBuyerInfo({ ...buyerInfo, email: e.target.value })} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Summary */}
                  <div>
                    <div className="checkout-summary">
                      <div className="glass-card-title" style={{ marginBottom: 16 }}>Order Summary</div>
                      {cart.map((ci) => (
                        <div key={ci.product.id} className="summary-row">
                          <span style={{ color: 'var(--text-secondary)' }}>{ci.product.title} × {ci.quantity}</span>
                          <span>${(ci.product.price.amount * ci.quantity / 100).toFixed(2)}</span>
                        </div>
                      ))}
                      <div className="summary-row total">
                        <span>Total</span>
                        <span style={{ color: 'var(--accent-cyan)' }}>${(cartTotal / 100).toFixed(2)}</span>
                      </div>
                      <button className="btn btn-primary" style={{ width: '100%', marginTop: 16, justifyContent: 'center' }} onClick={createCheckout} disabled={loading}>
                        {loading ? <><div className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }}></div> Creating...</> : '🚀 Create Checkout Session'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Checkout */}
          {activeTab === 3 && (
            <div className="fade-in">
              <h2 className="section-title">💳 Checkout Session</h2>
              <p className="section-desc">
                Step 3: Manage the UCP checkout session — apply discounts, configure fulfillment, and complete payment.
              </p>

              {!checkoutData ? (
                <div className="glass-card" style={{ textAlign: 'center', padding: 40 }}>
                  <div style={{ color: 'var(--text-secondary)' }}>No active checkout. Go back and create one!</div>
                  <button className="btn btn-secondary" style={{ marginTop: 16 }} onClick={() => setActiveTab(2)}>← Back to Cart</button>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 24 }}>
                  <div>
                    {/* Session Info */}
                    <div className="glass-card" style={{ marginBottom: 16 }}>
                      <div className="glass-card-header">
                        <span className="glass-card-title">Session Details</span>
                        <span className={`status-badge ${checkoutData.status}`}>{checkoutData.status.replace(/_/g, ' ')}</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13 }}>
                        <div><span style={{ color: 'var(--text-muted)' }}>Session ID:</span></div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>{checkoutData.id}</div>
                        <div><span style={{ color: 'var(--text-muted)' }}>Currency:</span></div>
                        <div>{checkoutData.currency}</div>
                        <div><span style={{ color: 'var(--text-muted)' }}>Items:</span></div>
                        <div>{checkoutData.line_items.length}</div>
                      </div>
                    </div>

                    {/* Discount */}
                    {checkoutData.status !== 'completed' && (
                      <div className="glass-card" style={{ marginBottom: 16 }}>
                        <div className="glass-card-title" style={{ marginBottom: 12 }}>
                          <span className="icon" style={{ background: 'rgba(16,185,129,0.15)' }}>🏷️</span>
                          Apply Discount Code
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <input className="form-input" placeholder="Enter code (try: 10OFF, 20OFF, WELCOME)" value={discountCode} onChange={(e) => setDiscountCode(e.target.value)} style={{ flex: 1 }} />
                          <button className="btn btn-primary" onClick={applyDiscount} disabled={loading || !discountCode}>Apply</button>
                        </div>
                        {checkoutData.discounts?.applied && checkoutData.discounts.applied.length > 0 && (
                          <div style={{ marginTop: 8, fontSize: 13, color: 'var(--accent-green)' }}>
                            ✓ Applied: {checkoutData.discounts.applied.map((d) => d.label).join(', ')}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Fulfillment */}
                    {checkoutData.status !== 'completed' && (
                      <div className="glass-card" style={{ marginBottom: 16 }}>
                        <div className="glass-card-title" style={{ marginBottom: 12 }}>
                          <span className="icon" style={{ background: 'rgba(245,158,11,0.15)' }}>🚚</span>
                          Fulfillment
                        </div>
                        {!checkoutData.fulfillment ? (
                          <button className="btn btn-secondary" onClick={requestFulfillment} disabled={loading}>
                            Request Shipping Options
                          </button>
                        ) : (
                          <div style={{ fontSize: 13 }}>
                            <div style={{ color: 'var(--accent-green)', marginBottom: 8 }}>✓ Fulfillment configured</div>
                            <div dangerouslySetInnerHTML={{ __html: highlightJson(checkoutData.fulfillment) }} className="log-json" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Payment */}
                    {checkoutData.status !== 'completed' && (
                      <div className="glass-card" style={{ marginBottom: 16 }}>
                        <div className="glass-card-title" style={{ marginBottom: 16 }}>
                          <span className="icon" style={{ background: 'rgba(6,182,212,0.15)' }}>💳</span>
                          Payment
                        </div>
                        <div className="payment-card">
                          <div className="payment-card-brand">
                            <span style={{ fontWeight: 700 }}>VISA</span>
                            <span style={{ fontSize: 24 }}>💳</span>
                          </div>
                          <div className="payment-card-number">•••• •••• •••• 4242</div>
                          <div className="payment-card-details">
                            <div><span>JOHN DOE</span></div>
                            <div><span>12/26</span></div>
                          </div>
                        </div>
                        <div style={{ marginTop: 12, fontSize: 11, color: 'var(--text-muted)' }}>
                          Using mock_payment_handler with success_token
                        </div>
                        <button className="btn btn-primary" style={{ marginTop: 16, width: '100%', justifyContent: 'center' }} onClick={completeCheckout} disabled={loading}>
                          {loading ? <><div className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }}></div> Processing...</> : '🔒 Complete Checkout & Pay'}
                        </button>
                      </div>
                    )}

                    {/* Messages */}
                    {checkoutData.messages.length > 0 && (
                      <div className="glass-card">
                        <div className="glass-card-title" style={{ marginBottom: 12 }}>Messages</div>
                        {checkoutData.messages.map((msg, i) => (
                          <div key={i} style={{ padding: '8px 12px', background: msg.type === 'error' ? 'rgba(239,68,68,0.1)' : 'rgba(6,182,212,0.05)', borderRadius: 6, marginBottom: 6, fontSize: 13, color: msg.type === 'error' ? 'var(--accent-red)' : 'var(--text-secondary)' }}>
                            {msg.type === 'error' ? '✖' : 'ℹ'} {msg.message}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Totals sidebar */}
                  <div>
                    <div className="checkout-summary">
                      <div className="glass-card-title" style={{ marginBottom: 16 }}>Checkout Totals</div>
                      {checkoutData.totals.map((t, i) => (
                        <div key={i} className={`summary-row ${t.type === 'total' ? 'total' : ''} ${t.type === 'discount' ? 'discount' : ''}`}>
                          <span style={{ color: t.type === 'total' ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{t.label}</span>
                          <span style={{ color: t.type === 'total' ? 'var(--accent-cyan)' : t.type === 'discount' ? 'var(--accent-green)' : 'inherit' }}>
                            {t.type === 'discount' ? '−' : ''}${(Math.abs(t.amount) / 100).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Line Items */}
                    <div className="glass-card" style={{ marginTop: 16 }}>
                      <div className="glass-card-title" style={{ marginBottom: 12 }}>Line Items</div>
                      {checkoutData.line_items.map((li) => (
                        <div key={li.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 13, borderBottom: '1px solid var(--border-subtle)' }}>
                          <span>{PRODUCT_EMOJIS[li.item.id] || '🌺'} {li.item.title} × {li.quantity}</span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{li.item.price ? `$${(li.item.price.amount / 100).toFixed(2)}` : ''}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Order */}
          {activeTab === 4 && (
            <div className="fade-in">
              {checkoutData?.order ? (
                <div>
                  <div className="order-success">
                    <div className="order-success-icon">✓</div>
                    <h2 className="section-title" style={{ marginBottom: 8 }}>Order Placed Successfully!</h2>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: 4 }}>
                      Order ID: <code style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>{checkoutData.order.id}</code>
                    </p>
                  </div>

                  {orderData !== null && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginTop: 20 }}>
                      <div className="glass-card">
                        <div className="glass-card-header">
                          <span className="glass-card-title">
                            <span className="icon" style={{ background: 'rgba(139,92,246,0.15)' }}>📦</span>
                            Order Details
                          </span>
                          <span className={`status-badge ${orderData.status}`}>
                            {orderData.status}
                          </span>
                        </div>
                        <div className="log-json" dangerouslySetInnerHTML={{ __html: highlightJson(orderData) }} />
                      </div>

                      <div>
                        <div className="glass-card" style={{ marginBottom: 16 }}>
                          <div className="glass-card-title" style={{ marginBottom: 12 }}>Actions</div>
                          <button className="btn btn-primary" onClick={simulateShipping} disabled={loading || orderData.status === 'shipped'}>
                            {orderData.status === 'shipped' ? '✓ Already Shipped' : '🚚 Simulate Shipping'}
                          </button>
                          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
                            This triggers a simulated shipping webhook event.
                          </p>
                        </div>

                        {orderData.shipping && (
                          <div className="glass-card">
                            <div className="glass-card-title" style={{ marginBottom: 12 }}>
                              <span className="icon" style={{ background: 'rgba(16,185,129,0.15)' }}>🚚</span>
                              Shipping Info
                            </div>
                            <div className="log-json" dangerouslySetInnerHTML={{ __html: highlightJson(orderData.shipping) }} />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="glass-card" style={{ textAlign: 'center', padding: 40 }}>
                  <div style={{ color: 'var(--text-secondary)' }}>No order yet. Complete a checkout first!</div>
                  <button className="btn btn-secondary" style={{ marginTop: 16 }} onClick={() => setActiveTab(3)}>← Back to Checkout</button>
                </div>
              )}
            </div>
          )}

          {/* Tab 5: Server Logs */}
          {activeTab === 5 && (
            <div className="fade-in">
              <h2 className="section-title">📋 Server Logs</h2>
              <p className="section-desc">
                Live view of the server log file (<code style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>server/logs/ucp-server.log</code>). This is what you&apos;d show the customer as proof of protocol interactions.
              </p>
              <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
                <button className="btn btn-primary" onClick={fetchServerLogs}>↻ Refresh Logs</button>
                <button className="btn btn-secondary" onClick={() => setServerLogs('')}>Clear View</button>
              </div>
              <div className="server-log-viewer">
                {serverLogs || '(Click "Refresh Logs" to load server logs)'}
              </div>
            </div>
          )}

          {/* Tab 6: AI Agent */}
          {activeTab === 6 && (
            <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 280px)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div>
                  <h2 className="section-title" style={{ marginBottom: 4 }}>🤖 AI Shopping Agent</h2>
                  <p className="section-desc" style={{ margin: 0 }}>
                    Chat with an AI agent powered by <strong>Ollama (qwen3:8b)</strong> that can browse, shop, and checkout using UCP APIs.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '4px 12px',
                    borderRadius: 20, background: ollamaStatus === 'connected' ? 'rgba(16,185,129,0.15)' : ollamaStatus === 'error' ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)',
                    color: ollamaStatus === 'connected' ? 'var(--accent-green)' : ollamaStatus === 'error' ? 'var(--accent-red)' : 'var(--text-muted)',
                  }}>
                    <span className="dot" style={{ background: ollamaStatus === 'connected' ? 'var(--accent-green)' : ollamaStatus === 'error' ? 'var(--accent-red)' : 'gray' }} />
                    {ollamaStatus === 'connected' ? 'Ollama Connected' : ollamaStatus === 'error' ? 'Ollama Offline' : 'Checking...'}
                  </span>
                  <button className="btn btn-secondary" style={{ padding: '4px 12px', fontSize: 12 }} onClick={resetAgent}>Reset Chat</button>
                </div>
              </div>

              {/* Chat Messages */}
              <div ref={agentChatRef} style={{
                flex: 1, overflowY: 'auto', padding: '16px 0',
                display: 'flex', flexDirection: 'column', gap: 12,
              }}>
                {agentMessages.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
                    <div style={{ fontSize: 48, marginBottom: 12 }}>🤖</div>
                    <div style={{ fontSize: 14, marginBottom: 8 }}>AI Shopping Agent Ready</div>
                    <div style={{ fontSize: 12, maxWidth: 400, margin: '0 auto', lineHeight: 1.6 }}>
                      Try: &quot;Show me your flowers&quot;, &quot;I want to buy roses&quot;, or &quot;Help me find a gift&quot;
                    </div>
                  </div>
                )}

                {agentMessages.map((msg, i) => (
                  <div key={i} style={{
                    display: 'flex',
                    justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
                    maxWidth: '100%',
                  }}>
                    <div style={{
                      maxWidth: msg.role === 'action' ? '90%' : '75%',
                      padding: msg.role === 'action' ? '12px 16px' : '10px 16px',
                      borderRadius: msg.role === 'user' ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                      background: msg.role === 'user'
                        ? 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))'
                        : msg.role === 'action'
                          ? 'rgba(6,182,212,0.08)'
                          : 'var(--glass-bg)',
                      border: msg.role === 'action' ? '1px solid rgba(6,182,212,0.2)' : msg.role === 'user' ? 'none' : '1px solid var(--border-subtle)',
                      fontSize: 13,
                      lineHeight: 1.6,
                      color: msg.role === 'user' ? 'white' : 'var(--text-primary)',
                      wordBreak: 'break-word' as const,
                    }}>
                      {msg.role === 'action' ? (
                        <details>
                          <summary style={{ cursor: 'pointer', color: 'var(--accent-cyan)', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                            ⚡ UCP Action Executed — click to expand
                          </summary>
                          <pre style={{ margin: '8px 0 0', fontSize: 11, fontFamily: 'var(--font-mono)', whiteSpace: 'pre-wrap', color: 'var(--text-secondary)', maxHeight: 300, overflowY: 'auto' }}>
                            {msg.content}
                          </pre>
                        </details>
                      ) : (
                        <>{msg.content}</>
                      )}
                      <div style={{ fontSize: 10, color: msg.role === 'user' ? 'rgba(255,255,255,0.6)' : 'var(--text-muted)', marginTop: 4, textAlign: 'right' as const }}>
                        {new Date(msg.timestamp).toLocaleTimeString()}
                      </div>
                    </div>
                  </div>
                ))}

                {agentLoading && (
                  <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                    <div style={{ padding: '12px 20px', borderRadius: '16px 16px 16px 4px', background: 'var(--glass-bg)', border: '1px solid var(--border-subtle)' }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Agent is thinking...</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Chat Input */}
              <div style={{
                display: 'flex', gap: 8, padding: '16px 0 0',
                borderTop: '1px solid var(--border-subtle)',
              }}>
                <input
                  className="form-input"
                  style={{ flex: 1, borderRadius: 24, padding: '12px 20px' }}
                  placeholder={ollamaStatus === 'error' ? 'Ollama is not running — start it first' : 'Ask the AI agent to help you shop...'}
                  value={agentInput}
                  onChange={(e) => setAgentInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAgentMessage(); } }}
                  disabled={agentLoading || ollamaStatus === 'error'}
                />
                <button
                  className="btn btn-primary"
                  style={{ borderRadius: 24, padding: '12px 24px' }}
                  onClick={sendAgentMessage}
                  disabled={agentLoading || !agentInput.trim() || ollamaStatus === 'error'}
                >
                  {agentLoading ? '...' : 'Send'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Protocol Log Panel (side) */}
        <div className="log-panel">
          <div className="log-header">
            <span className="log-title">
              <span>📡</span>
              Protocol Log
            </span>
            <button className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => setProtocolLogs([])}>Clear</button>
          </div>
          <div className="log-content" ref={logPanelRef}>
            {protocolLogs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)', fontSize: 13 }}>
                <div style={{ fontSize: 28, marginBottom: 8 }}>📡</div>
                Protocol interactions will appear here as you navigate through the UCP flow.
              </div>
            ) : (
              protocolLogs.map((log) => (
                <div key={log.id} className="log-entry">
                  <div className="log-entry-header">
                    <span className={`log-method ${log.method}`}>{log.method}</span>
                    <span className="log-url">{log.url}</span>
                    <span className={`log-status ${log.status >= 200 && log.status < 300 ? 'success' : 'error'}`}>
                      {log.status || 'ERR'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                    {log.step} — {new Date(log.timestamp).toLocaleTimeString()}
                  </div>
                  {log.request !== null && (
                    <details style={{ marginBottom: 4 }}>
                      <summary style={{ fontSize: 11, color: 'var(--accent-amber)', cursor: 'pointer', marginBottom: 4 }}>▸ Request Body</summary>
                      <div className="log-json" dangerouslySetInnerHTML={{ __html: highlightJson(log.request) }} />
                    </details>
                  )}
                  <details>
                    <summary style={{ fontSize: 11, color: 'var(--accent-green)', cursor: 'pointer', marginBottom: 4 }}>▸ Response Body</summary>
                    <div className="log-json" dangerouslySetInnerHTML={{ __html: highlightJson(log.response) }} />
                  </details>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
