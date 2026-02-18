const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { requestLoggerMiddleware, logEvent, LOG_FILE } = require('./logger');

// Initialize DB (creates tables)
require('./db');

const app = express();
const PORT = process.env.PORT || 4000;

// Middleware
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:3001'],
  credentials: true,
}));
app.use(express.json());
app.use(requestLoggerMiddleware);

// Routes
app.use(require('./routes/discovery'));
app.use(require('./routes/products'));
app.use(require('./routes/checkout'));
app.use(require('./routes/orders'));
app.use(require('./routes/agent'));

// Server log file endpoint (for frontend log viewer)
app.get('/api/logs', (req, res) => {
  try {
    if (fs.existsSync(LOG_FILE)) {
      const content = fs.readFileSync(LOG_FILE, 'utf8');
      // Return last 200 lines
      const lines = content.split('\n');
      const tail = lines.slice(Math.max(0, lines.length - 200)).join('\n');
      res.json({ logs: tail });
    } else {
      res.json({ logs: '(No logs yet)' });
    }
  } catch {
    res.json({ logs: '(Error reading log file)' });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', server: 'UCP Demo Merchant Server', version: '1.0.0' });
});

app.listen(PORT, () => {
  logEvent('SERVER_START', `UCP Demo Merchant Server started on port ${PORT}`);
  console.log('');
  console.log('  ╔══════════════════════════════════════════════════════════╗');
  console.log('  ║           🌸 UCP Demo — Bloom & Petal Flower Shop       ║');
  console.log('  ╠══════════════════════════════════════════════════════════╣');
  console.log(`  ║  Server:    http://localhost:${PORT}                       ║`);
  console.log(`  ║  Discovery: http://localhost:${PORT}/.well-known/ucp       ║`);
  console.log(`  ║  Products:  http://localhost:${PORT}/products              ║`);
  console.log(`  ║  Log File:  ${path.relative(process.cwd(), LOG_FILE).padEnd(43)}║`);
  console.log('  ╚══════════════════════════════════════════════════════════╝');
  console.log('');
});
