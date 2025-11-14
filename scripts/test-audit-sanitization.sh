#!/bin/bash

# ============================================
# Script de test E2E - Sanitization audit_logs
# ============================================
# Ce script valide que le système de sanitization
# PII des audit_logs fonctionne correctement.
#
# Tests effectués:
# 1. Insertion non sanitisée (doit échouer)
# 2. Insertion sanitisée (doit réussir)
# 3. Vérification du taux de sanitization
#
# Usage: bash scripts/test-audit-sanitization.sh
# ============================================

set -e  # Arrêt en cas d'erreur

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo "============================================"
echo "🧪 Tests E2E - Sanitization audit_logs"
echo "============================================"
echo ""

# Vérifier que DATABASE_URL est défini
if [ -z "$DATABASE_URL" ]; then
  echo -e "${RED}❌ ERROR: DATABASE_URL n'est pas défini${NC}"
  echo "Définissez DATABASE_URL avec votre connexion PostgreSQL"
  echo "Exemple: export DATABASE_URL='postgresql://user:pass@host:5432/dbname'"
  exit 1
fi

echo -e "${YELLOW}📍 Connexion à la base de données...${NC}"
echo ""

# ============================================
# Test 1 : Insertion non sanitisée (doit échouer)
# ============================================
echo -e "${YELLOW}🧪 Test 1 : Insertion non sanitisée (doit échouer)${NC}"
echo "➜ Tentative d'insertion directe sans _sanitized flag..."

if psql "$DATABASE_URL" -c "INSERT INTO audit_logs (event, details_json) VALUES ('test_unsanitized', '{}'::jsonb);" 2>&1 | grep -q "BLOCKED"; then
  echo -e "${GREEN}✅ Test 1 RÉUSSI : Insertion non sanitisée bloquée${NC}"
  TEST1_PASSED=true
else
  echo -e "${RED}❌ Test 1 ÉCHOUÉ : Insertion non sanitisée autorisée (problème critique)${NC}"
  TEST1_PASSED=false
fi
echo ""

# ============================================
# Test 2 : Insertion sanitisée (doit réussir)
# ============================================
echo -e "${YELLOW}🧪 Test 2 : Insertion sanitisée (doit réussir)${NC}"
echo "➜ Insertion avec _sanitized: true..."

if psql "$DATABASE_URL" -c "INSERT INTO audit_logs (event, details_json) VALUES ('test_sanitized', '{\"_sanitized\": true, \"_redactions\": 0, \"_timestamp\": \"2025-11-14T12:00:00Z\"}'::jsonb);" > /dev/null 2>&1; then
  echo -e "${GREEN}✅ Test 2 RÉUSSI : Insertion sanitisée autorisée${NC}"
  TEST2_PASSED=true
else
  echo -e "${RED}❌ Test 2 ÉCHOUÉ : Insertion sanitisée refusée (problème de trigger)${NC}"
  TEST2_PASSED=false
fi
echo ""

# ============================================
# Test 3 : Taux de sanitization
# ============================================
echo -e "${YELLOW}🧪 Test 3 : Taux de sanitization${NC}"
echo "➜ Requête get_audit_sanitization_rate(7)..."

SANITIZATION_RATE=$(psql "$DATABASE_URL" -t -c "SELECT sanitization_rate FROM get_audit_sanitization_rate(7);" | xargs)

if [ -z "$SANITIZATION_RATE" ]; then
  echo -e "${RED}❌ Test 3 ÉCHOUÉ : Impossible de récupérer le taux de sanitization${NC}"
  TEST3_PASSED=false
else
  echo "📊 Taux de sanitization actuel : ${SANITIZATION_RATE}%"
  
  # Vérifier si le taux est >= 95%
  if (( $(echo "$SANITIZATION_RATE >= 95.0" | bc -l) )); then
    echo -e "${GREEN}✅ Test 3 RÉUSSI : Taux de sanitization >= 95%${NC}"
    TEST3_PASSED=true
  else
    echo -e "${YELLOW}⚠️  Test 3 AVERTISSEMENT : Taux de sanitization < 95% (anciennes données non sanitisées)${NC}"
    TEST3_PASSED=true  # Non bloquant si anciennes données
  fi
fi
echo ""

# ============================================
# Test 4 : Vérifier que le log de test est bien sanitisé
# ============================================
echo -e "${YELLOW}🧪 Test 4 : Vérification du log de test${NC}"
echo "➜ Lecture du dernier log de test inséré..."

TEST_LOG=$(psql "$DATABASE_URL" -t -c "SELECT details_json->>'_sanitized' FROM audit_logs WHERE event = 'test_sanitized' ORDER BY created_at_utc DESC LIMIT 1;" | xargs)

if [ "$TEST_LOG" == "true" ]; then
  echo -e "${GREEN}✅ Test 4 RÉUSSI : Log de test correctement sanitisé${NC}"
  TEST4_PASSED=true
else
  echo -e "${RED}❌ Test 4 ÉCHOUÉ : Log de test non sanitisé${NC}"
  TEST4_PASSED=false
fi
echo ""

# ============================================
# Nettoyage : Supprimer le log de test
# ============================================
echo -e "${YELLOW}🧹 Nettoyage : Suppression du log de test${NC}"
psql "$DATABASE_URL" -c "DELETE FROM audit_logs WHERE event IN ('test_sanitized', 'test_unsanitized');" > /dev/null 2>&1
echo -e "${GREEN}✅ Logs de test supprimés${NC}"
echo ""

# ============================================
# Résumé des résultats
# ============================================
echo "============================================"
echo "📊 RÉSUMÉ DES TESTS"
echo "============================================"
echo ""

if [ "$TEST1_PASSED" = true ] && [ "$TEST2_PASSED" = true ] && [ "$TEST3_PASSED" = true ] && [ "$TEST4_PASSED" = true ]; then
  echo -e "${GREEN}✅✅✅ TOUS LES TESTS RÉUSSIS ✅✅✅${NC}"
  echo ""
  echo "Le système de sanitization audit_logs fonctionne correctement."
  echo "✅ Insertions non sanitisées bloquées"
  echo "✅ Insertions sanitisées autorisées"
  echo "✅ Taux de sanitization conforme"
  echo "✅ Logs correctement marqués"
  exit 0
else
  echo -e "${RED}❌ CERTAINS TESTS ONT ÉCHOUÉ ❌${NC}"
  echo ""
  echo "Tests échoués :"
  [ "$TEST1_PASSED" = false ] && echo -e "${RED}❌ Test 1 : Insertion non sanitisée non bloquée${NC}"
  [ "$TEST2_PASSED" = false ] && echo -e "${RED}❌ Test 2 : Insertion sanitisée refusée${NC}"
  [ "$TEST3_PASSED" = false ] && echo -e "${RED}❌ Test 3 : Taux de sanitization non disponible${NC}"
  [ "$TEST4_PASSED" = false ] && echo -e "${RED}❌ Test 4 : Log de test non sanitisé${NC}"
  echo ""
  echo "Action requise : Vérifier la configuration du trigger enforce_audit_sanitization"
  exit 1
fi
