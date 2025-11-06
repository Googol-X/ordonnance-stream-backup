import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";

const TestEmail = () => {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("Test Email Resend");
  const [body, setBody] = useState("Ceci est un email de test envoyé via Resend.");
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<{ id?: string; created_at?: string; error?: string } | null>(null);

  const handleSendEmail = async () => {
    if (!to || !subject || !body) {
      toast.error("Tous les champs sont requis");
      return;
    }

    setIsLoading(true);
    setResult(null);

    try {
      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
          </head>
          <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; padding: 20px;">
            <div style="max-width: 600px; margin: 0 auto; background: #f9f9f9; padding: 20px; border-radius: 8px;">
              <h2 style="color: #2563eb;">Test Email</h2>
              <p style="white-space: pre-wrap;">${body.replace(/\n/g, '<br>')}</p>
              <hr style="margin: 20px 0; border: none; border-top: 1px solid #ddd;">
              <p style="font-size: 12px; color: #666;">
                Ceci est un email de test envoyé depuis la plateforme de notifications.
              </p>
            </div>
          </body>
        </html>
      `;

      const { data, error } = await supabase.functions.invoke('send-email-resend', {
        body: {
          to,
          subject,
          text: body,
          html,
        }
      });

      if (error) {
        console.error('Error calling edge function:', error);
        setResult({ error: error.message });
        toast.error("Erreur lors de l'envoi de l'email");
        return;
      }

      if (data?.error) {
        console.error('Error from edge function:', data.error);
        setResult({ error: data.error });
        toast.error(`Erreur: ${data.error}`);
        return;
      }

      setResult({
        id: data.id,
        created_at: data.created_at,
      });
      toast.success(`Email envoyé avec succès! ID: ${data.id}`);
    } catch (err) {
      console.error('Unexpected error:', err);
      setResult({ error: String(err) });
      toast.error("Erreur inattendue lors de l'envoi");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary/20 p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-4xl font-bold text-foreground mb-2">Test Email Resend</h1>
          <p className="text-muted-foreground">
            Testez l'envoi d'emails via l'intégration Resend
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Formulaire d'envoi</CardTitle>
            <CardDescription>
              Remplissez les champs ci-dessous pour envoyer un email de test
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="to">Destinataire (Email)</Label>
              <Input
                id="to"
                type="email"
                placeholder="exemple@domaine.com"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="subject">Sujet</Label>
              <Input
                id="subject"
                placeholder="Sujet de l'email"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="body">Corps du message</Label>
              <Textarea
                id="body"
                placeholder="Contenu de l'email..."
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={6}
              />
            </div>

            <Button 
              onClick={handleSendEmail} 
              disabled={isLoading}
              className="w-full"
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Envoi en cours...
                </>
              ) : (
                "Envoyer via Resend"
              )}
            </Button>
          </CardContent>
        </Card>

        {result && (
          <Card>
            <CardHeader>
              <CardTitle className={result.error ? "text-destructive" : "text-green-600"}>
                {result.error ? "Échec de l'envoi" : "Email envoyé avec succès"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {result.error ? (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">Erreur:</p>
                  <pre className="bg-destructive/10 p-3 rounded text-xs overflow-x-auto">
                    {result.error}
                  </pre>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-medium">ID Resend:</span>
                    <code className="bg-muted px-2 py-1 rounded text-xs">{result.id}</code>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-medium">Date de création:</span>
                    <span className="text-sm text-muted-foreground">{result.created_at}</span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};

export default TestEmail;
