#!/bin/bash

# Pre-Go-Live Validator Script
# Execute all validation checks and display formatted report

# Colors for terminal output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
MAGENTA='\033[0;35m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m' # No Color
BOLD='\033[1m'

# Configuration
SUPABASE_URL="https://wdkfxozfdegviwkynjag.supabase.co"
INTERNAL_API_KEY="${INTERNAL_API_KEY:-}"

# Check if INTERNAL_API_KEY is set
if [ -z "$INTERNAL_API_KEY" ]; then
  echo -e "${RED}❌ Error: INTERNAL_API_KEY environment variable is not set${NC}"
  echo -e "${YELLOW}Usage: INTERNAL_API_KEY=your_key ./scripts/pre-go-live-check.sh${NC}"
  exit 1
fi

# Check if jq is installed
if ! command -v jq &> /dev/null; then
  echo -e "${RED}❌ Error: jq is not installed${NC}"
  echo -e "${YELLOW}Install it with: brew install jq (macOS) or apt-get install jq (Linux)${NC}"
  exit 1
fi

# Print header
echo ""
echo -e "${BOLD}${CYAN}╔═══════════════════════════════════════════════════════════╗${NC}"
echo -e "${BOLD}${CYAN}║        PRE-GO-LIVE VALIDATION REPORT                      ║${NC}"
echo -e "${BOLD}${CYAN}╚═══════════════════════════════════════════════════════════╝${NC}"
echo ""
echo -e "${BLUE}🚀 Starting validation checks...${NC}"
echo ""

# Make API call
RESPONSE=$(curl -s -X POST \
  "$SUPABASE_URL/functions/v1/pre-go-live-validator" \
  -H "x-api-key: $INTERNAL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{}')

# Check if request was successful
if [ -z "$RESPONSE" ]; then
  echo -e "${RED}❌ Error: Failed to connect to validator service${NC}"
  exit 1
fi

# Parse response
if echo "$RESPONSE" | jq -e . >/dev/null 2>&1; then
  # Valid JSON response
  SUCCESS=$(echo "$RESPONSE" | jq -r '.success')
  
  if [ "$SUCCESS" != "true" ]; then
    ERROR_MSG=$(echo "$RESPONSE" | jq -r '.error // "Unknown error"')
    echo -e "${RED}❌ Validation failed: $ERROR_MSG${NC}"
    exit 1
  fi
else
  echo -e "${RED}❌ Error: Invalid JSON response${NC}"
  echo "$RESPONSE"
  exit 1
fi

# Extract check results
CONFIG_STATUS=$(echo "$RESPONSE" | jq -r '.report.config_status')
OCR_STATUS=$(echo "$RESPONSE" | jq -r '.report.ocr_status')
TWILIO_STATUS=$(echo "$RESPONSE" | jq -r '.report.twilio_status')
HDS_STATUS=$(echo "$RESPONSE" | jq -r '.report.hds_status')
ALERTS_STATUS=$(echo "$RESPONSE" | jq -r '.report.alerts_status')
MONITORING_STATUS=$(echo "$RESPONSE" | jq -r '.report.monitoring_status')
ROLLBACK_STATUS=$(echo "$RESPONSE" | jq -r '.report.rollback_status')
GO_LIVE_READY=$(echo "$RESPONSE" | jq -r '.report.go_live_ready')

# Function to display check status
display_check() {
  local name=$1
  local status=$2
  local details=$3
  
  if [ "$status" = "PASS" ]; then
    echo -e "${GREEN}✅ $name: PASS${NC}"
  else
    echo -e "${RED}❌ $name: FAIL${NC}"
  fi
  
  if [ ! -z "$details" ] && [ "$details" != "null" ]; then
    echo -e "${CYAN}   └─ $details${NC}"
  fi
  echo ""
}

# Display all checks
echo -e "${BOLD}${WHITE}📋 VALIDATION CHECKS:${NC}"
echo ""

# 1. Configuration
CONFIG_DETAILS=$(echo "$RESPONSE" | jq -r '.report.config_details.missing_secrets // empty | join(", ")')
if [ -z "$CONFIG_DETAILS" ]; then
  CONFIG_DETAILS="All secrets configured"
fi
display_check "1/8 Configuration" "$CONFIG_STATUS" "$CONFIG_DETAILS"

# 2. OCR Test
OCR_CONFIDENCE=$(echo "$RESPONSE" | jq -r '.report.ocr_details.confidence // "N/A"')
OCR_DETAILS="Confidence: $OCR_CONFIDENCE"
display_check "2/8 OCR Test" "$OCR_STATUS" "$OCR_DETAILS"

# 3. Twilio Test
TWILIO_DETAILS=$(echo "$RESPONSE" | jq -r '.report.twilio_details.message // "Connectivity verified"')
display_check "3/8 Twilio Test" "$TWILIO_STATUS" "$TWILIO_DETAILS"

# 4. HDS Validation
HDS_SCORE=$(echo "$RESPONSE" | jq -r '.report.hds_score // "N/A"')
HDS_DETAILS="Score: $HDS_SCORE%"
display_check "4/8 HDS Validation" "$HDS_STATUS" "$HDS_DETAILS"

# 5. Critical Alerts
ALERT_COUNT=$(echo "$RESPONSE" | jq -r '.report.alerts_details.critical_count // 0')
ALERT_DETAILS="Critical alerts: $ALERT_COUNT"
display_check "5/8 Critical Alerts" "$ALERTS_STATUS" "$ALERT_DETAILS"

# 6. Monitoring Status
MONITORING_DOCS=$(echo "$RESPONSE" | jq -r '.report.monitoring_details.documents_count // 0')
MONITORING_COST=$(echo "$RESPONSE" | jq -r '.report.monitoring_details.cost_usd // 0')
MONITORING_DETAILS="Documents: $MONITORING_DOCS, Cost: \$$MONITORING_COST"
display_check "6/8 Monitoring Status" "$MONITORING_STATUS" "$MONITORING_DETAILS"

# 7. Rollback Test
ROLLBACK_DETAILS=$(echo "$RESPONSE" | jq -r '.report.rollback_details.message // "Rollback capability verified"')
display_check "7/8 Rollback Test" "$ROLLBACK_STATUS" "$ROLLBACK_DETAILS"

# 8. Summary
SUMMARY_MSG=$(echo "$RESPONSE" | jq -r '.report.summary.message // "All checks completed"')
echo -e "${CYAN}📊 Summary: $SUMMARY_MSG${NC}"
echo ""

# Display final result
echo -e "${BOLD}${WHITE}═══════════════════════════════════════════════════════════${NC}"
echo ""

if [ "$GO_LIVE_READY" = "true" ]; then
  echo -e "${BOLD}${GREEN}✅ GO LIVE READY${NC}"
  echo -e "${GREEN}All systems PASS — System eligible for HDS Production Go Live${NC}"
  EXIT_CODE=0
else
  echo -e "${BOLD}${RED}❌ NOT READY FOR GO LIVE${NC}"
  echo -e "${RED}Some checks failed — Please resolve issues before going live${NC}"
  EXIT_CODE=1
fi

echo ""
echo -e "${BOLD}${CYAN}╚═══════════════════════════════════════════════════════════╝${NC}"
echo ""

# Display execution time
EXECUTION_TIME=$(echo "$RESPONSE" | jq -r '.execution_time_ms // 0')
echo -e "${BLUE}⏱️  Total execution time: ${EXECUTION_TIME}ms${NC}"
echo ""

exit $EXIT_CODE
