#!/bin/bash
# ──────────────────────────────────────────────────────────────
# UCP Demo App — Setup Script
# ──────────────────────────────────────────────────────────────

set -e

CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color
BOLD='\033[1m'

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo ""
echo -e "${CYAN}╔══════════════════════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║${NC}   ${BOLD}🌸 UCP Demo App — Setup${NC}                                    ${CYAN}║${NC}"
echo -e "${CYAN}║${NC}   Universal Commerce Protocol Demo                          ${CYAN}║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════════════════════╝${NC}"
echo ""

# ─── Check Prerequisites ─────────────────────────────────────────────────────

echo -e "${YELLOW}[1/6]${NC} Checking prerequisites..."

if ! command -v node &> /dev/null; then
  echo -e "${RED}✖ Node.js is not installed.${NC}"
  echo "  👉 Install Node.js v20+: https://nodejs.org/"
  exit 1
fi

NODE_VERSION=$(node -v | sed 's/v//' | cut -d. -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
  echo -e "${RED}✖ Node.js v18+ is required (found v$(node -v)).${NC}"
  exit 1
fi

echo -e "  ${GREEN}✓${NC} Node.js $(node -v)"
echo -e "  ${GREEN}✓${NC} npm $(npm -v)"

# ─── Install Backend Dependencies ────────────────────────────────────────────

echo ""
echo -e "${YELLOW}[2/6]${NC} Installing backend dependencies..."

cd "$DIR/server"
npm install --silent
echo -e "  ${GREEN}✓${NC} Backend dependencies installed"

# ─── Create Required Directories ─────────────────────────────────────────────

echo ""
echo -e "${YELLOW}[3/6]${NC} Creating required directories..."

mkdir -p "$DIR/server/logs"
mkdir -p "$DIR/server/databases"
echo -e "  ${GREEN}✓${NC} server/logs/"
echo -e "  ${GREEN}✓${NC} server/databases/"

# ─── Seed Database ────────────────────────────────────────────────────────────

echo ""
echo -e "${YELLOW}[4/6]${NC} Seeding product database..."

node src/seed.js
echo -e "  ${GREEN}✓${NC} Database seeded with flower shop products"

# ─── Install Frontend Dependencies ───────────────────────────────────────────

echo ""
echo -e "${YELLOW}[5/6]${NC} Installing frontend dependencies..."

cd "$DIR/frontend"
npm install --silent
echo -e "  ${GREEN}✓${NC} Frontend dependencies installed"

# ─── Start Servers ────────────────────────────────────────────────────────────

echo ""
echo -e "${YELLOW}[6/6]${NC} Starting servers..."

# Start backend
cd "$DIR/server"
node src/index.js &
BACKEND_PID=$!
echo -e "  ${GREEN}✓${NC} Backend server started (PID: $BACKEND_PID)"

# Wait a moment for backend to initialize
sleep 2

# Start frontend
cd "$DIR/frontend"
npm run dev &
FRONTEND_PID=$!
echo -e "  ${GREEN}✓${NC} Frontend dev server started (PID: $FRONTEND_PID)"

# Wait for frontend to start
sleep 3

# ─── Done ─────────────────────────────────────────────────────────────────────

echo ""
echo -e "${GREEN}╔══════════════════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║${NC}   ${BOLD}🌸 Setup Complete!${NC}                                         ${GREEN}║${NC}"
echo -e "${GREEN}╠══════════════════════════════════════════════════════════════╣${NC}"
echo -e "${GREEN}║${NC}                                                              ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}   Frontend:   ${CYAN}http://localhost:3000${NC}                         ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}   Backend:    ${CYAN}http://localhost:4000${NC}                         ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}   Discovery:  ${CYAN}http://localhost:4000/.well-known/ucp${NC}         ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}   Server Log: ${CYAN}server/logs/ucp-server.log${NC}                   ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}                                                              ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}   ${YELLOW}Backend PID:  $BACKEND_PID${NC}                                      ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}   ${YELLOW}Frontend PID: $FRONTEND_PID${NC}                                      ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}                                                              ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}   To stop:  ${BOLD}./cleanup.sh${NC}                                     ${GREEN}║${NC}"
echo -e "${GREEN}╚══════════════════════════════════════════════════════════════╝${NC}"
echo ""
echo -e "${CYAN}Demo Flow:${NC}"
echo "  1. Open http://localhost:3000"
echo "  2. Discovery → Products → Cart → Checkout → Payment → Order"
echo "  3. Check server/logs/ucp-server.log for detailed protocol logs"
echo ""
echo -e "${YELLOW}Discount codes:${NC} 10OFF, 20OFF, WELCOME"
echo ""

# Keep script running so servers stay alive
wait
