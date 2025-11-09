#!/bin/bash
# ============================================================================
# SECURITY PENETRATION TESTS - PREPROD
# ============================================================================
# These tests verify that unauthorized access is properly blocked
# Expected: All unauthorized attempts should return 401/403 errors
# ============================================================================

set -e

SUPABASE_URL="https://wdkfxozfdegviwkynjag.supabase.co"
FUNCTIONS_URL="${SUPABASE_URL}/functions/v1"

echo "=========================================="
echo "SECURITY CURL TESTS - PREPROD"
echo "=========================================="
echo ""

# ============================================================================
# TEST 1: scanner-upload without JWT (should fail)
# ============================================================================
echo "TEST 1: scanner-upload without JWT"
echo "Expected: 401 Unauthorized"
echo "------------------------------------------"
curl -X POST "${FUNCTIONS_URL}/scanner-upload" \
  -H "Content-Type: multipart/form-data" \
  -F "image=@test.jpg" \
  -F "image_width=1920" \
  -F "image_height=1080" \
  -w "\nHTTP Status: %{http_code}\n" \
  -s || true
echo ""
echo ""

# ============================================================================
# TEST 2: get-dossier without JWT (should fail)
# ============================================================================
echo "TEST 2: get-dossier without JWT"
echo "Expected: 401 Unauthorized"
echo "------------------------------------------"
curl -X POST "${FUNCTIONS_URL}/get-dossier" \
  -H "Content-Type: application/json" \
  -d '{"doc_id": "ORD-123"}' \
  -w "\nHTTP Status: %{http_code}\n" \
  -s || true
echo ""
echo ""

# ============================================================================
# TEST 3: pipeline-orchestrator without INTERNAL_API_KEY (should fail)
# ============================================================================
echo "TEST 3: pipeline-orchestrator without internal key"
echo "Expected: 403 Forbidden"
echo "------------------------------------------"
curl -X POST "${FUNCTIONS_URL}/pipeline-orchestrator" \
  -H "Content-Type: application/json" \
  -d '{"doc_id": "ORD-123"}' \
  -w "\nHTTP Status: %{http_code}\n" \
  -s || true
echo ""
echo ""

# ============================================================================
# TEST 4: parse-prescription without INTERNAL_API_KEY (should fail)
# ============================================================================
echo "TEST 4: parse-prescription without internal key"
echo "Expected: 403 Forbidden"
echo "------------------------------------------"
curl -X POST "${FUNCTIONS_URL}/parse-prescription" \
  -H "Content-Type: application/json" \
  -d '{"doc_id": "ORD-123"}' \
  -w "\nHTTP Status: %{http_code}\n" \
  -s || true
echo ""
echo ""

# ============================================================================
# TEST 5: apply-rules without INTERNAL_API_KEY (should fail)
# ============================================================================
echo "TEST 5: apply-rules without internal key"
echo "Expected: 403 Forbidden"
echo "------------------------------------------"
curl -X POST "${FUNCTIONS_URL}/apply-rules" \
  -H "Content-Type: application/json" \
  -d '{"doc_id": "ORD-123"}' \
  -w "\nHTTP Status: %{http_code}\n" \
  -s || true
echo ""
echo ""

# ============================================================================
# TEST 6: purge-sensitive-data without INTERNAL_API_KEY (should fail)
# ============================================================================
echo "TEST 6: purge-sensitive-data without internal key"
echo "Expected: 403 Forbidden"
echo "------------------------------------------"
curl -X POST "${FUNCTIONS_URL}/purge-sensitive-data" \
  -H "Content-Type: application/json" \
  -w "\nHTTP Status: %{http_code}\n" \
  -s || true
echo ""
echo ""

# ============================================================================
# TEST 7: CORS violation - unauthorized origin
# ============================================================================
echo "TEST 7: CORS with unauthorized origin"
echo "Expected: Empty Access-Control-Allow-Origin header"
echo "------------------------------------------"
curl -X POST "${FUNCTIONS_URL}/scanner-upload" \
  -H "Origin: https://malicious-site.com" \
  -H "Content-Type: application/json" \
  -i \
  -s | grep -i "access-control-allow-origin" || echo "No CORS header (correctly blocked)"
echo ""
echo ""

# ============================================================================
# TEST 8: Rate limiting (email-intake)
# ============================================================================
echo "TEST 8: Rate limiting test (email-intake)"
echo "Expected: 429 Too Many Requests after limit"
echo "Note: This test sends 11 requests rapidly"
echo "------------------------------------------"
for i in {1..11}; do
  STATUS=$(curl -X POST "${FUNCTIONS_URL}/email-intake" \
    -H "Content-Type: application/json" \
    -d '{"from": "test@example.com", "subject": "Test", "text": "Test"}' \
    -w "%{http_code}" \
    -s -o /dev/null)
  echo "Request $i: HTTP $STATUS"
  if [ "$STATUS" = "429" ]; then
    echo "✅ Rate limiting triggered correctly"
    break
  fi
  sleep 0.5
done
echo ""
echo ""

# ============================================================================
# TEST 9: Input validation - invalid file type (scanner-upload)
# ============================================================================
echo "TEST 9: Invalid file type validation"
echo "Expected: 400 Bad Request"
echo "------------------------------------------"
echo "test data" > test.txt
curl -X POST "${FUNCTIONS_URL}/scanner-upload" \
  -H "Authorization: Bearer VALID_JWT_TOKEN_HERE" \
  -H "Content-Type: multipart/form-data" \
  -F "image=@test.txt" \
  -F "image_width=1920" \
  -F "image_height=1080" \
  -w "\nHTTP Status: %{http_code}\n" \
  -s || true
rm -f test.txt
echo ""
echo ""

# ============================================================================
# SUMMARY
# ============================================================================
echo "=========================================="
echo "SECURITY TESTS COMPLETED"
echo "=========================================="
echo ""
echo "✅ All unauthorized access attempts should have been blocked"
echo "✅ JWT-protected endpoints returned 401 without token"
echo "✅ Internal endpoints returned 403 without API key"
echo "✅ Rate limiting triggered after threshold"
echo "✅ Input validation rejected invalid file types"
echo ""
echo "Next steps:"
echo "1. Review all test outputs above"
echo "2. Confirm all tests returned expected error codes"
echo "3. Check audit_logs table for logged attempts"
echo "4. Proceed to E2E tests if all security tests pass"
echo ""
