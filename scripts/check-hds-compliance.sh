#!/bin/bash

# ============================================================================
# HDS Compliance Gate - Local Check Script
# ============================================================================
# This script validates HDS compliance before deployment
# Usage: ./scripts/check-hds-compliance.sh

set -e

echo "🚦 HDS Compliance Gate - Local Check"
echo "====================================="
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
  echo "   Set it via: export SUPABASE_SERVICE_ROLE_KEY='your-key'"
  exit 1
fi

# Call the HDS compliance gate function
echo "📊 Checking HDS compliance..."
RESPONSE=$(curl -s -X POST \
  "${VITE_SUPABASE_URL}/functions/v1/hds-compliance-gate" \
  -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}" \
  -H "Content-Type: application/json")

# Check if curl succeeded
if [ $? -ne 0 ]; then
  echo "❌ Error: Failed to call HDS compliance gate"
  exit 1
fi

# Parse response
PASSED=$(echo "$RESPONSE" | jq -r '.passed')
CAN_DEPLOY=$(echo "$RESPONSE" | jq -r '.can_deploy')
SCORE=$(echo "$RESPONSE" | jq -r '.score')
GATE_STATUS=$(echo "$RESPONSE" | jq -r '.gate_status')
BLOCKERS=$(echo "$RESPONSE" | jq -r '.blockers | length')
WARNINGS=$(echo "$RESPONSE" | jq -r '.warnings | length')

# Display results
echo ""
echo "Results:"
echo "--------"
echo "Gate Status: $GATE_STATUS"
echo "Score: $SCORE/100"
echo "Passed: $PASSED"
echo "Can Deploy: $CAN_DEPLOY"
echo "Blockers: $BLOCKERS"
echo "Warnings: $WARNINGS"
echo ""

# Display details
if [ "$BLOCKERS" -gt 0 ]; then
  echo "🚫 Blockers:"
  echo "$RESPONSE" | jq -r '.blockers[]' | while read line; do
    echo "  - $line"
  done
  echo ""
fi

if [ "$WARNINGS" -gt 0 ]; then
  echo "⚠️  Warnings:"
  echo "$RESPONSE" | jq -r '.warnings[]' | while read line; do
    echo "  - $line"
  done
  echo ""
fi

# Check individual checks
echo "Detailed Checks:"
echo "----------------"
echo "$RESPONSE" | jq -r '.checks | to_entries[] | "  \(.key): \(.value.passed)"'
echo ""

# Exit based on gate status
if [ "$PASSED" == "true" ]; then
  echo "✅ HDS Compliance Gate PASSED"
  echo ""
  echo "Deployment to production is AUTHORIZED"
  echo ""
  echo "Next steps:"
  echo "  1. Create tag: git tag -a \"v-HDS_PRODUCTION-$(date +%Y%m%d)\" -m \"chore(hds): certification validée\""
  echo "  2. Push tag: git push origin --tags"
  echo "  3. Deploy to production"
  exit 0
else
  echo "❌ HDS Compliance Gate BLOCKED"
  echo ""
  echo "Deployment to production is NOT AUTHORIZED"
  echo ""
  echo "Actions required:"
  echo "  1. Fix the blockers listed above"
  echo "  2. Run certification: Visit /hds-certification"
  echo "  3. Re-run this check"
  exit 1
fi
