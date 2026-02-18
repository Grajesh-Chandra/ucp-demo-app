# 🌸 UCP Demo — Bloom & Petal Flower Shop

Interactive demo showcasing the **Universal Commerce Protocol (UCP)** — a standardized protocol for commerce interactions between platforms and merchants.

## Screenshots

| Checkout Flow | Order Confirmation |
|---|---|
| ![Checkout](docs/checkout.png) | ![Order](docs/order.png) |

## Quick Start

```bash
chmod +x setup.sh cleanup.sh
./setup.sh
```

Open **http://localhost:3000** and walk through the UCP flow.

## Demo Flow

| Step | Tab | UCP Operation |
|------|-----|---------------|
| 0 | Discovery | `GET /.well-known/ucp` — capabilities, payment handlers |
| 1 | Products | Browse flower shop catalog |
| 2 | Cart | Build cart, enter buyer info |
| 3 | Checkout | `POST /checkout-sessions` → Apply discounts → Fulfillment → Complete |
| 4 | Order | View placed order, simulate shipping |
| 4 | Order | View placed order, simulate shipping |
| — | Server Logs | View raw protocol log file |
| — | AI Agent | Chat with Ollama-powered shopping assistant |

## 🤖 AI Agent Mode

An integrated AI Shopping Agent is available on the **AI Agent** tab. It uses a local LLM to help customers browse products and check out using natural language.

### Prerequisites
1. Install [Ollama](https://ollama.com/)
2. Pull the model:
   ```bash
   ollama pull qwen3:8b
   ```
3. Start Ollama: `ollama serve`

The agent listens on `http://localhost:11434` and uses the `qwen3:8b` model by default. You can customize this with `OLLAMA_URL` and `OLLAMA_MODEL` environment variables.

## Discount Codes

- `10OFF` — 10% discount
- `20OFF` — 20% discount
- `WELCOME` — 15% welcome discount

## Architecture

```
Frontend (Next.js :3000)     Backend (Express :4000)
  ┌────────────────┐         ┌──────────────────────┐
  │ Discovery Panel│────────▶│ /.well-known/ucp     │
  │ Product Grid   │────────▶│ /products            │
  │ Checkout Flow  │────────▶│ /checkout-sessions   │
  │ Order View     │────────▶│ /orders              │
  │ Protocol Log   │         │                      │
  │ Server Log View│────────▶│ /api/logs            │
  └────────────────┘         └──────────┬───────────┘
                                        │
                              SQLite (products.db,
                              transactions.db)
                              Log file (ucp-server.log)
```

## Cleanup

```bash
./cleanup.sh         # Stop servers, remove DB/logs
./cleanup.sh --deep  # Also remove node_modules
```

## Tech Stack

- **Backend**: Node.js, Express, better-sqlite3, uuid
- **Frontend**: Next.js 15, React, TypeScript, Tailwind CSS
- **UCP Version**: 2026-01-11
