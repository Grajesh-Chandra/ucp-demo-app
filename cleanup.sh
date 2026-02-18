#!/bin/bash
# UCP Demo App — Cleanup Script

CYAN='\033[0;36m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'; BOLD='\033[1m'
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo -e "\n${YELLOW}🧹 UCP Demo App — Cleanup${NC}\n"

# Kill servers
echo "[1/5] Stopping servers..."
lsof -ti:4000 > /dev/null 2>&1 && kill $(lsof -ti:4000) 2>/dev/null && echo -e "  ${GREEN}✓${NC} Backend stopped" || echo "  — No backend on port 4000"
lsof -ti:3000 > /dev/null 2>&1 && kill $(lsof -ti:3000) 2>/dev/null && echo -e "  ${GREEN}✓${NC} Frontend stopped" || echo "  — No frontend on port 3000"

# Deep clean (optional)
if [ "$1" = "--deep" ]; then
  echo -e "\n[2/5] Removing node_modules..."
  [ -d "$DIR/server/node_modules" ] && rm -rf "$DIR/server/node_modules" && echo -e "  ${GREEN}✓${NC} server/node_modules removed"
  [ -d "$DIR/frontend/node_modules" ] && rm -rf "$DIR/frontend/node_modules" && echo -e "  ${GREEN}✓${NC} frontend/node_modules removed"
else
  echo -e "\n[2/5] Skipping node_modules (use --deep for full clean)"
fi

# Remove databases
echo -e "\n[3/5] Removing databases..."
[ -d "$DIR/server/databases" ] && rm -rf "$DIR/server/databases" && echo -e "  ${GREEN}✓${NC} Databases removed" || echo "  — No databases"

# Remove logs
echo -e "\n[4/5] Removing logs..."
[ -d "$DIR/server/logs" ] && rm -rf "$DIR/server/logs" && echo -e "  ${GREEN}✓${NC} Logs removed" || echo "  — No logs"

# Remove build cache
echo -e "\n[5/5] Removing build cache..."
[ -d "$DIR/frontend/.next" ] && rm -rf "$DIR/frontend/.next" && echo -e "  ${GREEN}✓${NC} .next cache removed" || echo "  — No cache"

echo -e "\n${GREEN}✓ Cleanup complete! Run ./setup.sh to start fresh.${NC}\n"
