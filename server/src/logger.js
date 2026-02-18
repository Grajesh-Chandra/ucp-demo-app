const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(__dirname, '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'ucp-server.log');

// Ensure log directory exists
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

function getTimestamp() {
  return new Date().toISOString();
}

function formatJson(obj) {
  try {
    return JSON.stringify(obj, null, 2);
  } catch {
    return String(obj);
  }
}

function writeLog(entry) {
  const line = entry + '\n';
  fs.appendFileSync(LOG_FILE, line, 'utf8');
}

function logSeparator() {
  writeLog('═'.repeat(100));
}

function logRequest(req) {
  const ts = getTimestamp();
  logSeparator();
  writeLog(`[${ts}] ➜ INCOMING REQUEST`);
  writeLog(`  Method:  ${req.method}`);
  writeLog(`  URL:     ${req.originalUrl}`);
  writeLog(`  Headers:`);

  const importantHeaders = ['ucp-agent', 'request-signature', 'idempotency-key', 'request-id', 'content-type'];
  for (const [key, value] of Object.entries(req.headers)) {
    if (importantHeaders.includes(key.toLowerCase()) || key.toLowerCase().startsWith('ucp')) {
      writeLog(`    ${key}: ${value}`);
    }
  }

  if (req.body && Object.keys(req.body).length > 0) {
    writeLog(`  Body:`);
    writeLog(formatJson(req.body).split('\n').map(l => '    ' + l).join('\n'));
  }
}

function logResponse(req, statusCode, body) {
  const ts = getTimestamp();
  writeLog(`[${ts}] ← OUTGOING RESPONSE`);
  writeLog(`  Status:  ${statusCode}`);
  writeLog(`  For:     ${req.method} ${req.originalUrl}`);
  if (body) {
    writeLog(`  Body:`);
    writeLog(formatJson(body).split('\n').map(l => '    ' + l).join('\n'));
  }
  logSeparator();
  writeLog('');
}

function logEvent(event, details) {
  const ts = getTimestamp();
  writeLog(`[${ts}] ★ EVENT: ${event}`);
  if (details) {
    writeLog(`  ${typeof details === 'string' ? details : formatJson(details)}`);
  }
}

function logError(message, error) {
  const ts = getTimestamp();
  writeLog(`[${ts}] ✖ ERROR: ${message}`);
  if (error) {
    writeLog(`  ${error.stack || error.message || String(error)}`);
  }
}

// Express middleware to log all requests/responses
function requestLoggerMiddleware(req, res, next) {
  logRequest(req);

  // Intercept res.json to capture response body
  const originalJson = res.json.bind(res);
  res.json = function (body) {
    logResponse(req, res.statusCode, body);
    return originalJson(body);
  };

  next();
}

module.exports = {
  logRequest,
  logResponse,
  logEvent,
  logError,
  requestLoggerMiddleware,
  LOG_FILE,
};
