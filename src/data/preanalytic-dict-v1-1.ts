import { PREANALYTIC_DICT_V1 } from "./preanalytic-dict-v1";

// Dictionnaire pré-analytique v1.1
// Extension de v1.0 avec 90 tests supplémentaires
// Format: { test_key: "consignes" }
// Total: 460 tests biologiques

export const PREANALYTIC_DICT_V1_1: Record<string, string> = {
  // Reprendre tous les tests de v1.0 (370 tests)
  ...PREANALYTIC_DICT_V1,
  
  // === GÉNÉTIQUE (15 nouveaux tests) ===
  "brca1": "Consultation génétique pré-test obligatoire. Consentement éclairé signé. Tube EDTA. Conservation 7 jours à température ambiante.",
  "brca2": "Consultation génétique pré-test obligatoire. Consentement éclairé signé. Tube EDTA. Conservation 7 jours à température ambiante.",
  "cftr": "Consultation génétique recommandée. Consentement éclairé. Tube EDTA.",
  "factor_v_leiden": "Aucune contrainte particulière. Tube citrate. Pas d'anticoagulant héparine.",
  "prothrombin_g20210a": "Aucune contrainte particulière. Tube citrate.",
  "mthfr_c677t": "Aucune contrainte particulière. Tube EDTA.",
  "jak2_v617f": "Aucune contrainte particulière. Tube EDTA. Transport rapide.",
  "bcr_abl": "Aucune contrainte particulière. Tube EDTA. Quantification par PCR.",
  "flt3_itd": "Aucune contrainte particulière. Tube EDTA. Pour leucémie aiguë myéloïde.",
  "npm1_mutation": "Aucune contrainte particulière. Tube EDTA.",
  "kit_mutation": "Aucune contrainte particulière. Tube EDTA ou tissu frais.",
  "egfr_mutation": "Aucune contrainte particulière. Biopsie ou sang circulant.",
  "kras_mutation": "Aucune contrainte particulière. Biopsie tumorale ou sang.",
  "braf_v600e": "Aucune contrainte particulière. Biopsie ou sang circulant.",
  "nras_mutation": "Aucune contrainte particulière. Biopsie tumorale.",

  // === ALLERGOLOGIE (20 nouveaux tests) ===
  "ige_totales": "Aucune contrainte particulière. Jeûne non requis.",
  "ige_acariens": "Aucune contrainte particulière. Arrêt antihistaminiques 5 jours avant si dosage quantitatif.",
  "ige_pollens_graminees": "Aucune contrainte particulière. Arrêt antihistaminiques 5 jours avant.",
  "ige_pollens_arbres": "Aucune contrainte particulière. Arrêt antihistaminiques 5 jours avant.",
  "ige_arachide": "Aucune contrainte particulière. Préciser si allergie connue.",
  "ige_lait": "Aucune contrainte particulière. Préciser âge de l'enfant.",
  "ige_oeuf": "Aucune contrainte particulière.",
  "ige_poissons": "Aucune contrainte particulière.",
  "ige_crustaces": "Aucune contrainte particulière.",
  "ige_ble": "Aucune contrainte particulière.",
  "ige_soja": "Aucune contrainte particulière.",
  "ige_latex": "Aucune contrainte particulière. Préciser contexte professionnel.",
  "ige_chat": "Aucune contrainte particulière.",
  "ige_chien": "Aucune contrainte particulière.",
  "ige_hymenopteres": "Aucune contrainte particulière. Préciser type de piqûre si connue.",
  "prick_tests": "Arrêt antihistaminiques 7 jours avant. Arrêt corticoïdes locaux 48h avant. Pas de bêta-bloquants.",
  "patch_tests": "Arrêt corticoïdes locaux 7 jours avant. Peau saine sans eczéma actif.",
  "test_provocation_orale": "Jeûne de 2h. Arrêt antihistaminiques 5 jours. Surveillance hospitalière obligatoire.",
  "tryptase": "Prélèvement entre 1h et 4h après réaction anaphylactique. Tube sec.",
  "eosinophiles_sanguins": "Aucune contrainte particulière.",

  // === AUTO-IMMUNITÉ AVANCÉE (15 nouveaux tests) ===
  "anti_sm": "Aucune contrainte particulière. Marqueur spécifique du lupus.",
  "anti_rnp": "Aucune contrainte particulière. Associé aux connectivites mixtes.",
  "anti_scl70": "Aucune contrainte particulière. Marqueur de la sclérodermie systémique.",
  "anti_jo1": "Aucune contrainte particulière. Marqueur de polymyosite.",
  "anti_centromere": "Aucune contrainte particulière. CREST syndrome.",
  "anti_ssa_ro": "Aucune contrainte particulière. Syndrome de Sjögren et lupus néonatal.",
  "anti_ssb_la": "Aucune contrainte particulière. Syndrome de Sjögren.",
  "anti_histones": "Aucune contrainte particulière. Lupus induit médicamenteux.",
  "anti_ribosomes": "Aucune contrainte particulière. Lupus avec atteinte neuropsychiatrique.",
  "anti_nucleosomes": "Aucune contrainte particulière. Lupus érythémateux systémique.",
  "anti_phospholipides": "Aucune contrainte particulière. Syndrome des antiphospholipides.",
  "anti_beta2_glycoproteine": "Aucune contrainte particulière. 2 prélèvements à 12 semaines d'intervalle.",
  "anti_proteinase_3": "Aucune contrainte particulière. Granulomatose avec polyangéite.",
  "anti_myeloperoxydase": "Aucune contrainte particulière. Polyangéite microscopique.",
  "anti_gbm": "Aucune contrainte particulière. Syndrome de Goodpasture.",

  // === MICROBIOLOGIE AVANCÉE (15 nouveaux tests) ===
  "procalcitonine_sepsis": "Aucune contrainte particulière. Tube EDTA. Transport rapide. Marqueur de sepsis bactérien.",
  "galactomannane": "Aucune contrainte particulière. Sérum. Diagnostic aspergillose invasive.",
  "beta_d_glucane": "Aucune contrainte particulière. Tube sans endotoxine. Infections fongiques invasives.",
  "pcr_multiplex_respiratoire": "Écouvillonnage nasopharyngé. Transport milieu viral. Conservation 4°C.",
  "pcr_multiplex_gastro": "Selles fraîches. Transport milieu Cary-Blair. Conservation 4°C.",
  "pcr_meningite": "LCR. Transport immédiat à température ambiante. Ne pas congeler.",
  "gene_xpert_tuberculose": "Expectorations ou LCR. Transport immédiat. Détection rapide MTB et rifampicine.",
  "biofire_sepsis": "Hémoculture positive ou sang total. Transport rapide.",
  "pneumocystis_jirovecii": "LBA ou expectorations induites. Transport rapide. Coloration immunofluorescence.",
  "toxoplasmose_pcr": "Sang, LCR ou liquide amniotique. Tube EDTA. Transport rapide.",
  "cmv_pcr_quantitative": "Sang total EDTA. Suivi virologique des immunodéprimés.",
  "ebv_pcr_quantitative": "Sang total EDTA. Suivi syndrome lymphoprolifératif.",
  "hhv6_pcr": "Sang total EDTA ou LCR. Encéphalite post-greffe.",
  "adenovirus_pcr": "Sang, selles ou lavage broncho-alvéolaire. Infections chez immunodéprimés.",
  "norovirus_pcr": "Selles fraîches. Gastro-entérites aiguës.",

  // === MÉTABOLISME (10 nouveaux tests) ===
  "acides_amines_plasmatiques": "Jeûne de 12 heures. Prélèvement matin. Tube sur glace. Transport immédiat.",
  "acides_organiques_urinaires": "Recueil urines 24h. Conservation au frais. Acidification si délai >4h.",
  "carnitine_libre": "Jeûne de 8 heures. Tube sec ou EDTA.",
  "carnitine_totale": "Jeûne de 8 heures. Tube sec ou EDTA.",
  "acylcarnitines": "Jeûne de 8 heures. Tube EDTA. Transport rapide. Dépistage troubles oxydation acides gras.",
  "tres_longue_chaine_acides_gras": "Jeûne de 8 heures. Tube EDTA. Maladie de Refsum, adrénoleucodystrophie.",
  "phenylalanine": "Aucune contrainte particulière. Dépistage phénylcétonurie.",
  "tyrosine": "Aucune contrainte particulière. Tyrosinémie.",
  "methionine": "Aucune contrainte particulière. Homocystinurie.",
  "galactose_1_phosphate": "Aucune contrainte particulière. Galactosémie.",

  // === ENDOCRINOLOGIE RARE (10 nouveaux tests) ===
  "test_stimulation_acth": "À jeun. Perfusion ACTH 250µg. Prélèvements sériés T0-T30-T60 min. Insuffisance surrénale.",
  "test_freination_dexamethasone": "Prise de dexaméthasone 1mg à 23h. Prélèvement cortisol 8h le lendemain. Hypercortisolisme.",
  "test_synacthene_minute": "Cortisol basal puis après 250µg ACTH IM. Prélèvement à T0 et T60 min.",
  "test_hypoglycemie_insulinique": "Hospitalisation obligatoire. Jeûne strict. Surveillance glycémie/cortisol/GH. Insuffisance hypophysaire.",
  "test_gnrh": "Prélèvements LH/FSH à T0-T30-T60 après injection GnRH 100µg. Hypogonadisme.",
  "test_tsh": "Prélèvements TSH/T4L à T0-T30-T60 après injection TRH. Insuffisance thyréotrope.",
  "test_charge_eau": "Jeûne strict. Ingestion 20ml/kg eau. Mesure osmolalité urinaire et ADH. Diabète insipide.",
  "clamp_euglycemique": "Hospitalisation. Perfusion glucose+insuline. Mesure sensibilité insuline.",
  "aldosterone_orthostatisme": "Prélèvement aldostérone et rénine en décubitus puis debout 2h. Hyperaldostéronisme.",
  "metanephrines_plasmatiques": "Repos strict 30 min en décubitus. Tube sur glace. Phéochromocytome.",

  // === HÉMATOLOGIE SPÉCIALISÉE (5 nouveaux tests) ===
  "cytogenetique_caryotype": "Tube héparine sodique. Transport température ambiante. Hémopathies malignes.",
  "fish_leucemie": "Tube héparine ou EDTA. Recherche translocations spécifiques.",
  "cytometrie_flux_phenotypage": "Tube EDTA ou héparine. Transport rapide <24h. Caractérisation leucémie/lymphome.",
  "recherche_cellules_reed_sternberg": "Biopsie ganglionnaire. Fixation formol. Maladie de Hodgkin.",
  "mutation_calr": "Tube EDTA. Myélofibrose primitive et thrombocytémie essentielle.",
};

export const DICT_V1_1_VERSION = "v1.1";
export const DICT_V1_1_TEST_COUNT = Object.keys(PREANALYTIC_DICT_V1_1).length;
