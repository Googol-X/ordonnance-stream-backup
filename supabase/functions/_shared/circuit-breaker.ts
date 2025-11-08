/**
 * Circuit Breaker Pattern Implementation
 * États: CLOSED (normal), OPEN (fail-fast), HALF_OPEN (test de récupération)
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitBreakerConfig {
  thresholdFailures: number; // Nombre d'échecs avant ouverture
  resetTimeoutSeconds: number; // Durée avant tentative de récupération
}

export interface CircuitStatus {
  breaker_name: string;
  status: CircuitState;
  failure_count: number;
  last_failure_at: string | null;
  last_success_at: string | null;
  opened_at: string | null;
  threshold_failures: number;
  reset_timeout_seconds: number;
}

/**
 * Initialise un circuit breaker pour un composant
 */
export async function initCircuitBreaker(
  supabase: any,
  componentName: string,
  config?: Partial<CircuitBreakerConfig>
): Promise<void> {
  const { error } = await supabase
    .from("circuit_breaker_state")
    .upsert({
      breaker_name: componentName,
      status: "CLOSED",
      failure_count: 0,
      threshold_failures: config?.thresholdFailures || 5,
      reset_timeout_seconds: config?.resetTimeoutSeconds || 300,
    }, {
      onConflict: "breaker_name",
      ignoreDuplicates: true
    });

  if (error) {
    console.error(`[circuit-breaker] Erreur init ${componentName}:`, error);
  }
}

/**
 * Vérifie si le circuit est ouvert (fail-fast)
 */
export async function isCircuitOpen(
  supabase: any,
  componentName: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("circuit_breaker_state")
    .select("status, opened_at, reset_timeout_seconds")
    .eq("breaker_name", componentName)
    .single();

  if (error || !data) return false;

  if (data.status === "OPEN") {
    // Vérifier si le timeout de reset est écoulé
    if (data.opened_at) {
      const openedAt = new Date(data.opened_at);
      const now = new Date();
      const elapsedSeconds = (now.getTime() - openedAt.getTime()) / 1000;
      
      if (elapsedSeconds >= data.reset_timeout_seconds) {
        // Timeout écoulé: passer en HALF_OPEN pour tenter une récupération
        await supabase
          .from("circuit_breaker_state")
          .update({ status: "HALF_OPEN" })
          .eq("breaker_name", componentName);
        
        console.log(`[circuit-breaker] ${componentName} passé en HALF_OPEN (tentative récupération)`);
        return false;
      }
    }
    return true;
  }

  return false;
}

/**
 * Enregistre un succès (réinitialise le compteur ou ferme le circuit)
 */
export async function recordSuccess(
  supabase: any,
  componentName: string
): Promise<void> {
  const { data: current } = await supabase
    .from("circuit_breaker_state")
    .select("status")
    .eq("breaker_name", componentName)
    .single();

  if (!current) return;

  if (current.status === "HALF_OPEN") {
    // Récupération réussie: fermer le circuit
    await supabase
      .from("circuit_breaker_state")
      .update({
        status: "CLOSED",
        failure_count: 0,
        last_success_at: new Date().toISOString(),
      })
      .eq("breaker_name", componentName);
    
    console.log(`[circuit-breaker] ✅ ${componentName} circuit FERMÉ (récupération réussie)`);
  } else if (current.status === "CLOSED") {
    // Réinitialiser le compteur d'échecs
    await supabase
      .from("circuit_breaker_state")
      .update({
        failure_count: 0,
        last_success_at: new Date().toISOString(),
      })
      .eq("breaker_name", componentName);
  }
}

/**
 * Enregistre un échec (incrémente compteur, ouvre le circuit si seuil atteint)
 */
export async function recordFailure(
  supabase: any,
  componentName: string,
  errorMessage?: string
): Promise<void> {
  const { data: current } = await supabase
    .from("circuit_breaker_state")
    .select("*")
    .eq("breaker_name", componentName)
    .single();

  if (!current) {
    console.error(`[circuit-breaker] Component ${componentName} not initialized`);
    return;
  }

  const newFailureCount = current.failure_count + 1;
  const now = new Date().toISOString();

  // Construire metadata avec l'erreur
  const metadata = {
    ...current.metadata_json,
    last_error: errorMessage || "Unknown error",
    last_error_at: now
  };

  if (newFailureCount >= current.threshold_failures && current.status === "CLOSED") {
    // Ouvrir le circuit
    await supabase
      .from("circuit_breaker_state")
      .update({
        status: "OPEN",
        failure_count: newFailureCount,
        last_failure_at: now,
        opened_at: now,
        metadata_json: metadata
      })
      .eq("breaker_name", componentName);
    
    console.error(
      `[circuit-breaker] 🔴 ${componentName} circuit OUVERT (${newFailureCount}/${current.threshold_failures} échecs)`
    );
  } else if (current.status === "HALF_OPEN") {
    // Échec pendant HALF_OPEN: réouvrir le circuit
    await supabase
      .from("circuit_breaker_state")
      .update({
        status: "OPEN",
        failure_count: newFailureCount,
        last_failure_at: now,
        opened_at: now,
        metadata_json: metadata
      })
      .eq("breaker_name", componentName);
    
    console.error(`[circuit-breaker] 🔴 ${componentName} ré-ouvert (échec pendant HALF_OPEN)`);
  } else {
    // Incrémenter le compteur
    await supabase
      .from("circuit_breaker_state")
      .update({
        failure_count: newFailureCount,
        last_failure_at: now,
        metadata_json: metadata
      })
      .eq("breaker_name", componentName);
    
    console.warn(
      `[circuit-breaker] ⚠️ ${componentName} échec ${newFailureCount}/${current.threshold_failures}`
    );
  }
}

/**
 * Réinitialise manuellement un circuit (force CLOSED)
 */
export async function resetCircuit(
  supabase: any,
  componentName: string
): Promise<void> {
  await supabase
    .from("circuit_breaker_state")
    .update({
      status: "CLOSED",
      failure_count: 0,
      opened_at: null,
    })
    .eq("breaker_name", componentName);
  
  console.log(`[circuit-breaker] ${componentName} réinitialisé manuellement`);
}

/**
 * Récupère l'état de tous les circuits
 */
export async function getAllCircuitStatus(
  supabase: any
): Promise<CircuitStatus[]> {
  const { data, error } = await supabase
    .from("circuit_breaker_state")
    .select("*")
    .order("breaker_name");

  if (error) {
    console.error("[circuit-breaker] Erreur récupération status:", error);
    return [];
  }

  return data || [];
}
