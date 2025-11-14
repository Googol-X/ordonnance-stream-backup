import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface MessageRequest {
  intake_id?: string;
  urgency_evaluation_id?: string;
  parsing_result_id?: string;
  urgency_level?: 'U1' | 'U2' | 'U3' | 'NORMAL';
  tests?: Array<{ canonical_name?: string; test_key?: string }>;
  patient_name?: string;
}

interface MessageTemplate {
  greeting: string;
  urgency_intro: string;
  instructions: string;
  timeline: string;
  closing: string;
}

const MESSAGE_TEMPLATES: Record<string, MessageTemplate> = {
  U1: {
    greeting: "Bonjour {patient_name},",
    urgency_intro: "🚨 URGENT - Votre analyse nécessite une attention immédiate.",
    instructions: "Veuillez contacter immédiatement votre médecin ou vous rendre aux urgences.",
    timeline: "Action requise : IMMÉDIATEMENT",
    closing: "Ne tardez pas. Votre santé est prioritaire."
  },
  U2: {
    greeting: "Bonjour {patient_name},",
    urgency_intro: "⚠️ IMPORTANT - Votre analyse nécessite une attention rapide.",
    instructions: "Veuillez prendre rendez-vous avec votre médecin dans les prochains jours.",
    timeline: "Action recommandée : sous 48-72 heures",
    closing: "Prenez soin de votre santé."
  },
  U3: {
    greeting: "Bonjour {patient_name},",
    urgency_intro: "📋 Votre analyse est disponible.",
    instructions: "Nous vous recommandons de consulter votre médecin pour discuter des résultats.",
    timeline: "Action recommandée : dans la semaine",
    closing: "Cordialement, votre laboratoire."
  },
  NORMAL: {
    greeting: "Bonjour {patient_name},",
    urgency_intro: "✅ Votre analyse est disponible.",
    instructions: "Les résultats sont disponibles. Consultez votre médecin selon votre convenance.",
    timeline: "Aucune urgence détectée",
    closing: "Merci de votre confiance."
  }
};

function generateMessage(
  urgencyLevel: string,
  patientName: string = "Madame/Monsieur",
  tests?: Array<{ canonical_name?: string; test_key?: string }>,
  categorizedInstructions?: Record<string, string[]>
): string {
  const template = MESSAGE_TEMPLATES[urgencyLevel] || MESSAGE_TEMPLATES.NORMAL;
  
  let message = `${template.greeting.replace('{patient_name}', patientName)}\n\n`;
  message += `${template.urgency_intro}\n\n`;
  
  // Add test summary if available
  if (tests && tests.length > 0) {
    message += `Analyses effectuées (${tests.length}):\n`;
    const testNames = tests.slice(0, 5).map(t => 
      `- ${t.canonical_name || t.test_key || 'Test'}`
    ).join('\n');
    message += testNames;
    if (tests.length > 5) {
      message += `\n- ... et ${tests.length - 5} autres analyses`;
    }
    message += '\n\n';
  }
  
  message += `${template.instructions}\n\n`;
  
  // Add categorized instructions if available
  if (categorizedInstructions && Object.keys(categorizedInstructions).length > 0) {
    message += `Instructions préanalytiques:\n`;
    for (const [category, instructions] of Object.entries(categorizedInstructions)) {
      if (instructions.length > 0) {
        message += `\n${category}:\n`;
        instructions.slice(0, 3).forEach(instruction => {
          message += `- ${instruction}\n`;
        });
      }
    }
    message += '\n';
  }
  
  message += `⏱️ ${template.timeline}\n\n`;
  message += `${template.closing}`;
  
  return message;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const body: MessageRequest = await req.json();
    const { 
      intake_id, 
      urgency_evaluation_id, 
      parsing_result_id,
      urgency_level, 
      tests,
      patient_name 
    } = body;

    console.log('[generate-patient-message-v2] Request:', { 
      intake_id, 
      urgency_evaluation_id,
      urgency_level 
    });

    let finalUrgencyLevel: string = urgency_level || 'NORMAL';
    let finalTests: Array<{ canonical_name?: string; test_key?: string }> = tests || [];
    let categorizedInstructions: Record<string, string[]> | undefined;
    let finalIntakeId = intake_id;
    let finalParsingResultId = parsing_result_id;

    // Load urgency evaluation if needed
    if (urgency_evaluation_id) {
      const { data: evaluation, error: evalError } = await supabase
        .from('urgency_evaluations')
        .select('urgency_level, intake_id, parsing_result_id, evaluation_details')
        .eq('id', urgency_evaluation_id)
        .single();

      if (evalError) {
        throw new Error(`Failed to load urgency evaluation: ${evalError.message}`);
      }

      finalUrgencyLevel = evaluation.urgency_level;
      finalIntakeId = evaluation.intake_id;
      finalParsingResultId = evaluation.parsing_result_id;

      console.log('[generate-patient-message-v2] Loaded evaluation:', finalUrgencyLevel);
    }

    // Load tests from parsing results if needed
    if ((!tests || tests.length === 0) && (finalIntakeId || finalParsingResultId)) {
      let query = supabase
        .from('parsing_results')
        .select('tests_extracted, intake_id');

      if (finalParsingResultId) {
        query = query.eq('id', finalParsingResultId);
      } else if (finalIntakeId) {
        query = query.eq('intake_id', finalIntakeId);
      }

      const { data: parsingData, error: parsingError } = await query.maybeSingle();

      if (!parsingError && parsingData) {
        finalTests = Array.isArray(parsingData.tests_extracted) 
          ? parsingData.tests_extracted 
          : [];
        finalIntakeId = finalIntakeId || parsingData.intake_id;

        console.log('[generate-patient-message-v2] Loaded tests:', finalTests.length);
      }
    }

    // Generate message
    const messageContent = generateMessage(
      finalUrgencyLevel,
      patient_name,
      finalTests,
      categorizedInstructions
    );

    console.log('[generate-patient-message-v2] Generated message length:', messageContent.length);

    // Save message if intake_id is provided
    if (finalIntakeId) {
      const { data: message, error: messageError } = await supabase
        .from('patient_messages')
        .insert({
          intake_id: finalIntakeId,
          parsing_result_id: finalParsingResultId || null,
          urgency_evaluation_id: urgency_evaluation_id || null,
          message_type: 'instructions',
          message_content: messageContent,
          categorized_instructions: categorizedInstructions || {},
          delivery_status: 'PENDING'
        })
        .select()
        .single();

      if (messageError) {
        console.error('[generate-patient-message-v2] Failed to save message:', messageError);
        throw new Error(`Failed to save message: ${messageError.message}`);
      }

      console.log('[generate-patient-message-v2] Message saved:', message.id);

      return new Response(
        JSON.stringify({
          success: true,
          message_id: message.id,
          message_content: messageContent,
          urgency_level: finalUrgencyLevel,
          tests_count: finalTests.length
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Return message without saving
    return new Response(
      JSON.stringify({
        success: true,
        message_content: messageContent,
        urgency_level: finalUrgencyLevel,
        tests_count: finalTests.length
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('[generate-patient-message-v2] Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage
      }),
      { 
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
