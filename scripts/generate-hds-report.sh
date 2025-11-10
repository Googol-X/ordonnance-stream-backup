#!/bin/bash

# ============================================================================
# Generate HDS GO LIVE Report
# ============================================================================
# This script generates the final HDS certification report
# Usage: ./scripts/generate-hds-report.sh [--auto-validate]

set -e

AUTO_VALIDATE=false

# Parse arguments
while [[ $# -gt 0 ]]; do
  case $1 in
    --auto-validate)
      AUTO_VALIDATE=true
      shift
      ;;
    *)
      echo "Unknown option: $1"
      exit 1
      ;;
  esac
done

echo "🏥 Generating HDS GO LIVE Report"
echo "================================="
echo ""

# Load environment variables
if [ -f .env ]; then
  export $(cat .env | grep -v '^#' | xargs)
fi

# Check required variables
if [ -z "$VITE_SUPABASE_URL" ]; then
  echo "❌ Error: VITE_SUPABASE_URL not set"
  exit 1
fi

if [ -z "$SUPABASE_SERVICE_ROLE_KEY" ]; then
  echo "❌ Error: SUPABASE_SERVICE_ROLE_KEY not set"
  exit 1
fi

# Get user token (assumes user is logged in)
# For service-to-service, use SUPABASE_SERVICE_ROLE_KEY directly
TOKEN="${SUPABASE_SERVICE_ROLE_KEY}"

echo "📊 Generating report..."
echo "Auto-validate: $AUTO_VALIDATE"
echo ""

# Call the generate-hds-go-live-report function
RESPONSE=$(curl -s -X POST \
  "${VITE_SUPABASE_URL}/functions/v1/generate-hds-go-live-report" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d "{\"archive\": true, \"auto_validate\": $AUTO_VALIDATE}")

# Check if curl succeeded
if [ $? -ne 0 ]; then
  echo "❌ Error: Failed to generate report"
  exit 1
fi

# Parse response
SUCCESS=$(echo "$RESPONSE" | jq -r '.success')
SCORE=$(echo "$RESPONSE" | jq -r '.report.compliance_score.overall')
STATUS=$(echo "$RESPONSE" | jq -r '.report.certification.status')
BLOCKERS=$(echo "$RESPONSE" | jq -r '.report.blockers | length')
WARNINGS=$(echo "$RESPONSE" | jq -r '.report.warnings | length')

# Display results
echo ""
echo "Results:"
echo "--------"
echo "Status: $STATUS"
echo "Score: $SCORE/100"
echo "Blockers: $BLOCKERS"
echo "Warnings: $WARNINGS"
echo ""

# Save report to file
DATE=$(date +%Y%m%d)
OUTPUT_FILE="docs/security/HDS_GO_LIVE_REPORT_${DATE}.json"

echo "$RESPONSE" | jq '.report' > "$OUTPUT_FILE"
echo "📄 Report saved to: $OUTPUT_FILE"
echo ""

# Display blockers
if [ "$BLOCKERS" -gt 0 ]; then
  echo "🚫 Blockers:"
  echo "$RESPONSE" | jq -r '.report.blockers[]' | while read line; do
    echo "  - $line"
  done
  echo ""
fi

# Display warnings
if [ "$WARNINGS" -gt 0 ]; then
  echo "⚠️  Warnings:"
  echo "$RESPONSE" | jq -r '.report.warnings[]' | while read line; do
    echo "  - $line"
  done
  echo ""
fi

# Check if certified
if [ "$STATUS" == "CERTIFIED" ]; then
  echo "✅ HDS Certification VALIDATED"
  echo ""
  
  if [ "$AUTO_VALIDATE" == "true" ]; then
    echo "System configured as HDS_COMPLIANT_PRODUCTION=true"
    echo ""
    echo "Next steps:"
    echo "  1. Create git tag: git tag -a \"v-HDS_PRODUCTION-${DATE}\" -m \"chore(hds): certification validée - Score: ${SCORE}/100\""
    echo "  2. Commit: git add $OUTPUT_FILE && git commit -m \"chore(hds): certification HDS validée et passage en production\""
    echo "  3. Push: git push origin main --tags"
  else
    echo "To enable production, run with --auto-validate:"
    echo "  ./scripts/generate-hds-report.sh --auto-validate"
  fi
  
  exit 0
else
  echo "❌ HDS Certification NOT VALIDATED"
  echo ""
  echo "Score ${SCORE}/100 is below threshold (90 required)"
  echo ""
  echo "Actions required:"
  echo "  1. Fix the blockers listed above"
  echo "  2. Re-run: ./scripts/generate-hds-report.sh"
  exit 1
fi
