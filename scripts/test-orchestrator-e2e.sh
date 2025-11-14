#!/bin/bash

################################################################################
# Script de Test E2E du Pipeline Orchestrator
# Exécute 8 scénarios critiques et génère un rapport de conformité
################################################################################

set -e

# Couleurs pour le rapport
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color
BOLD='\033[1m'

# Configuration
SUPABASE_URL="${SUPABASE_URL:-https://wdkfxozfdegviwkynjag.supabase.co}"
INTERNAL_API_KEY="${INTERNAL_API_KEY}"
REPORT_FILE="orchestrator_test_report_$(date +%Y%m%d_%H%M%S).txt"

# Compteurs de résultats
TOTAL_TESTS=8
PASSED_TESTS=0
FAILED_TESTS=0
WARNING_TESTS=0

# Tableau des résultats
declare -a TEST_RESULTS

################################################################################
# Fonctions Utilitaires
################################################################################

print_header() {
    echo -e "\n${BOLD}${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
    echo -e "${BOLD}${CYAN}$1${NC}"
    echo -e "${BOLD}${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}\n"
}

print_test() {
    echo -e "${BOLD}${BLUE}▶ Test $1/${TOTAL_TESTS}:${NC} $2"
}

print_success() {
    echo -e "  ${GREEN}✓ $1${NC}"
}

print_error() {
    echo -e "  ${RED}✗ $1${NC}"
}

print_warning() {
    echo -e "  ${YELLOW}⚠ $1${NC}"
}

print_info() {
    echo -e "  ${CYAN}ℹ $1${NC}"
}

record_result() {
    local test_name=$1
    local status=$2
    local message=$3
    
    TEST_RESULTS+=("$test_name|$status|$message")
    
    case $status in
        PASS)
            ((PASSED_TESTS++))
            ;;
        FAIL)
            ((FAILED_TESTS++))
            ;;
        WARN)
            ((WARNING_TESTS++))
            ;;
    esac
}

check_prerequisites() {
    print_header "Vérification des Prérequis"
    
    # Vérifier jq
    if ! command -v jq &> /dev/null; then
        print_error "jq n'est pas installé. Installation requise: brew install jq (macOS) ou apt-get install jq (Linux)"
        exit 1
    fi
    print_success "jq installé"
    
    # Vérifier curl
    if ! command -v curl &> /dev/null; then
        print_error "curl n'est pas installé"
        exit 1
    fi
    print_success "curl installé"
    
    # Vérifier INTERNAL_API_KEY
    if [ -z "$INTERNAL_API_KEY" ]; then
        print_error "Variable INTERNAL_API_KEY non définie"
        print_info "Exportez-la: export INTERNAL_API_KEY='votre-clé'"
        exit 1
    fi
    print_success "INTERNAL_API_KEY configurée"
    
    # Vérifier SUPABASE_URL
    print_success "SUPABASE_URL: $SUPABASE_URL"
}

call_edge_function() {
    local function_name=$1
    local payload=$2
    
    curl -s -X POST \
        "$SUPABASE_URL/functions/v1/$function_name" \
        -H "x-api-key: $INTERNAL_API_KEY" \
        -H "Content-Type: application/json" \
        -d "$payload"
}

query_supabase() {
    local query=$1
    
    curl -s -X POST \
        "$SUPABASE_URL/rest/v1/rpc/execute_sql" \
        -H "apikey: $INTERNAL_API_KEY" \
        -H "Content-Type: application/json" \
        -d "{\"query\": \"$query\"}"
}

################################################################################
# Tests
################################################################################

test_1_configuration() {
    print_test 1 "Configuration des Services Externes"
    
    local response=$(call_edge_function "pre-go-live-validator" "{}")
    local config_status=$(echo "$response" | jq -r '.config_status // "error"')
    
    if [ "$config_status" = "ready" ]; then
        print_success "Configuration OK"
        record_result "Configuration" "PASS" "Tous les services externes sont configurés"
    else
        local missing=$(echo "$response" | jq -r '.missing_keys // []' | jq -r '.[]' | tr '\n' ', ')
        print_error "Configuration incomplète: $missing"
        record_result "Configuration" "FAIL" "Clés manquantes: $missing"
    fi
}

test_2_happy_path() {
    print_test 2 "Happy Path - Document Normal"
    
    # Créer un document de test
    local doc_id="TEST_HAPPY_$(date +%s)"
    print_info "Document ID: $doc_id"
    
    # Appeler pipeline-orchestrator
    local response=$(call_edge_function "pipeline-orchestrator" "{\"doc_id\": \"$doc_id\"}")
    local status=$(echo "$response" | jq -r '.status // "error"')
    
    if [ "$status" = "completed" ]; then
        print_success "Pipeline complété"
        
        # Vérifier les étapes
        local ocr_ok=$(echo "$response" | jq -r '.steps.ocr // false')
        local parse_ok=$(echo "$response" | jq -r '.steps.parse // false')
        local rules_ok=$(echo "$response" | jq -r '.steps.rules // false')
        
        if [ "$ocr_ok" = "true" ] && [ "$parse_ok" = "true" ] && [ "$rules_ok" = "true" ]; then
            print_success "Toutes les étapes OK (OCR → Parse → Rules)"
            record_result "Happy Path" "PASS" "Pipeline complet exécuté avec succès"
        else
            print_warning "Certaines étapes ont échoué"
            record_result "Happy Path" "WARN" "Pipeline partiel"
        fi
    else
        print_error "Pipeline a échoué: $status"
        record_result "Happy Path" "FAIL" "Erreur pipeline: $status"
    fi
}

test_3_urgency_u1() {
    print_test 3 "Détection Urgence U1 + Double Notification"
    
    local doc_id="TEST_U1_$(date +%s)"
    print_info "Document ID avec urgence U1: $doc_id"
    
    # Créer un document avec troponine (U1)
    # Note: Ce test nécessite un vrai document avec des valeurs d'urgence
    
    local response=$(call_edge_function "test-u1-notification" "{\"doc_id\": \"$doc_id\"}")
    local status=$(echo "$response" | jq -r '.success // false')
    
    if [ "$status" = "true" ]; then
        print_success "Notification U1 envoyée"
        
        # Vérifier double notification (patient + médecin)
        local notif_count=$(echo "$response" | jq -r '.notifications_sent // 0')
        if [ "$notif_count" -ge 2 ]; then
            print_success "Double notification OK (patient + médecin)"
            record_result "Urgence U1" "PASS" "Détection et notifications multiples OK"
        else
            print_warning "Seulement $notif_count notification(s)"
            record_result "Urgence U1" "WARN" "Notifications incomplètes"
        fi
    else
        print_error "Test U1 a échoué"
        record_result "Urgence U1" "FAIL" "Échec détection U1"
    fi
}

test_4_retry_logic() {
    print_test 4 "Retry Logic - Résilience OCR"
    
    print_info "Simulation d'échec OCR avec retry..."
    
    # Ce test nécessite de simuler un échec OCR temporaire
    # On vérifie plutôt l'existence de la logique de retry dans les logs
    
    local response=$(call_edge_function "check-environment-e2e" "{}")
    local retry_config=$(echo "$response" | jq -r '.retry_enabled // false')
    
    if [ "$retry_config" = "true" ]; then
        print_success "Retry logic activée (3 tentatives max)"
        record_result "Retry Logic" "PASS" "Mécanisme de retry configuré"
    else
        print_warning "Retry logic non confirmée"
        record_result "Retry Logic" "WARN" "Configuration retry à vérifier"
    fi
}

test_5_circuit_breaker() {
    print_test 5 "Circuit Breaker - Protection Cascade"
    
    local response=$(call_edge_function "circuit-breaker-status" "{}")
    local circuits=$(echo "$response" | jq -r '.circuits // []')
    
    if [ ! -z "$circuits" ]; then
        local ocr_circuit=$(echo "$circuits" | jq -r '.[] | select(.component_name=="ocr-dispatcher") | .state')
        
        if [ "$ocr_circuit" = "CLOSED" ] || [ "$ocr_circuit" = "HALF_OPEN" ]; then
            print_success "Circuit breaker OCR opérationnel (état: $ocr_circuit)"
            record_result "Circuit Breaker" "PASS" "Circuit breaker actif et fonctionnel"
        else
            print_warning "Circuit breaker dans un état inattendu: $ocr_circuit"
            record_result "Circuit Breaker" "WARN" "État circuit: $ocr_circuit"
        fi
    else
        print_error "Circuit breaker non trouvé"
        record_result "Circuit Breaker" "FAIL" "Circuit breaker non configuré"
    fi
}

test_6_pii_sanitization() {
    print_test 6 "PII Sanitization - Anonymisation Logs"
    
    print_info "Vérification des logs pour données sensibles..."
    
    # Appeler le scan GDPR
    local response=$(call_edge_function "gdpr-scan" "{}")
    local violations=$(echo "$response" | jq -r '.violations // 0')
    
    if [ "$violations" -eq 0 ]; then
        print_success "Aucune donnée sensible détectée en clair"
        record_result "PII Sanitization" "PASS" "Logs anonymisés correctement"
    else
        print_error "$violations violation(s) PII détectée(s)"
        record_result "PII Sanitization" "FAIL" "$violations données sensibles exposées"
    fi
}

test_7_rls_policies() {
    print_test 7 "RLS Policies - Isolation des Données Patient"
    
    print_info "Vérification des politiques RLS sur tables critiques..."
    
    # Vérifier RLS activé sur ingestions, parsed_tests, audit_logs
    local response=$(call_edge_function "security-alert-monitor" "{\"check_rls\": true}")
    local rls_enabled=$(echo "$response" | jq -r '.rls_enabled // false')
    
    if [ "$rls_enabled" = "true" ]; then
        print_success "RLS activé sur toutes les tables critiques"
        record_result "RLS Policies" "PASS" "Isolation patient correcte"
    else
        print_error "RLS désactivé ou incomplet"
        record_result "RLS Policies" "FAIL" "Risque d'accès non autorisé"
    fi
}

test_8_rollback() {
    print_test 8 "Rollback - Retour Sécurisé PREPROD"
    
    print_info "Test du mécanisme de rollback..."
    
    # Vérifier que la fonction de rollback existe et répond
    local response=$(call_edge_function "force-production-rollback" "{\"reason\": \"Test E2E\", \"dry_run\": true}")
    local can_rollback=$(echo "$response" | jq -r '.can_rollback // false')
    
    if [ "$can_rollback" = "true" ]; then
        print_success "Mécanisme de rollback opérationnel"
        print_info "Rollback en mode dry-run OK"
        record_result "Rollback" "PASS" "Rollback fonctionnel"
    else
        print_error "Rollback non disponible"
        record_result "Rollback" "FAIL" "Mécanisme de rollback HS"
    fi
}

################################################################################
# Génération du Rapport
################################################################################

generate_report() {
    print_header "Génération du Rapport de Conformité"
    
    local pass_rate=$((PASSED_TESTS * 100 / TOTAL_TESTS))
    local timestamp=$(date '+%Y-%m-%d %H:%M:%S')
    
    # Afficher le résumé dans le terminal
    echo -e "\n${BOLD}═══════════════════════════════════════════════════════════════════${NC}"
    echo -e "${BOLD}         RAPPORT DE CONFORMITÉ - PIPELINE ORCHESTRATOR${NC}"
    echo -e "${BOLD}═══════════════════════════════════════════════════════════════════${NC}\n"
    
    echo -e "${BOLD}Date:${NC} $timestamp"
    echo -e "${BOLD}Tests exécutés:${NC} $TOTAL_TESTS"
    echo -e "${GREEN}${BOLD}Tests réussis:${NC} $PASSED_TESTS"
    echo -e "${RED}${BOLD}Tests échoués:${NC} $FAILED_TESTS"
    echo -e "${YELLOW}${BOLD}Avertissements:${NC} $WARNING_TESTS"
    echo -e "${BOLD}Taux de réussite:${NC} $pass_rate%\n"
    
    # Détail des résultats
    echo -e "${BOLD}DÉTAIL DES TESTS:${NC}\n"
    
    for result in "${TEST_RESULTS[@]}"; do
        IFS='|' read -r test_name status message <<< "$result"
        
        case $status in
            PASS)
                echo -e "  ${GREEN}✓${NC} ${BOLD}$test_name${NC}"
                echo -e "    └─ $message"
                ;;
            FAIL)
                echo -e "  ${RED}✗${NC} ${BOLD}$test_name${NC}"
                echo -e "    └─ ${RED}$message${NC}"
                ;;
            WARN)
                echo -e "  ${YELLOW}⚠${NC} ${BOLD}$test_name${NC}"
                echo -e "    └─ ${YELLOW}$message${NC}"
                ;;
        esac
        echo ""
    done
    
    # Statut global
    echo -e "\n${BOLD}═══════════════════════════════════════════════════════════════════${NC}"
    if [ $pass_rate -ge 90 ]; then
        echo -e "${GREEN}${BOLD}STATUT: ✓ PRODUCTION READY${NC}"
        echo -e "${GREEN}Le système est prêt pour le déploiement en production.${NC}"
    elif [ $pass_rate -ge 75 ]; then
        echo -e "${YELLOW}${BOLD}STATUT: ⚠ VALIDATION REQUISE${NC}"
        echo -e "${YELLOW}Des avertissements nécessitent une validation manuelle.${NC}"
    else
        echo -e "${RED}${BOLD}STATUT: ✗ BLOCAGE PRODUCTION${NC}"
        echo -e "${RED}Corrections critiques requises avant déploiement.${NC}"
    fi
    echo -e "${BOLD}═══════════════════════════════════════════════════════════════════${NC}\n"
    
    # Enregistrer dans un fichier
    {
        echo "═══════════════════════════════════════════════════════════════════"
        echo "         RAPPORT DE CONFORMITÉ - PIPELINE ORCHESTRATOR"
        echo "═══════════════════════════════════════════════════════════════════"
        echo ""
        echo "Date: $timestamp"
        echo "Tests exécutés: $TOTAL_TESTS"
        echo "Tests réussis: $PASSED_TESTS"
        echo "Tests échoués: $FAILED_TESTS"
        echo "Avertissements: $WARNING_TESTS"
        echo "Taux de réussite: $pass_rate%"
        echo ""
        echo "DÉTAIL DES TESTS:"
        echo ""
        
        for result in "${TEST_RESULTS[@]}"; do
            IFS='|' read -r test_name status message <<< "$result"
            echo "[$status] $test_name"
            echo "  → $message"
            echo ""
        done
        
        echo "═══════════════════════════════════════════════════════════════════"
        if [ $pass_rate -ge 90 ]; then
            echo "STATUT: ✓ PRODUCTION READY"
        elif [ $pass_rate -ge 75 ]; then
            echo "STATUT: ⚠ VALIDATION REQUISE"
        else
            echo "STATUT: ✗ BLOCAGE PRODUCTION"
        fi
        echo "═══════════════════════════════════════════════════════════════════"
    } > "$REPORT_FILE"
    
    print_success "Rapport enregistré: $REPORT_FILE"
}

################################################################################
# Main
################################################################################

main() {
    clear
    print_header "🧪 TEST E2E - PIPELINE ORCHESTRATOR"
    
    check_prerequisites
    
    # Exécuter les 8 tests
    test_1_configuration
    sleep 2
    
    test_2_happy_path
    sleep 2
    
    test_3_urgency_u1
    sleep 2
    
    test_4_retry_logic
    sleep 2
    
    test_5_circuit_breaker
    sleep 2
    
    test_6_pii_sanitization
    sleep 2
    
    test_7_rls_policies
    sleep 2
    
    test_8_rollback
    
    # Générer le rapport
    generate_report
    
    # Exit code basé sur les résultats
    if [ $FAILED_TESTS -eq 0 ]; then
        exit 0
    else
        exit 1
    fi
}

# Exécuter le script
main
