import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { Bell, Mail, MessageSquare, Plus, X, Save, AlertTriangle, TestTube2 } from "lucide-react";
import { Label } from "@/components/ui/label";

export default function NotificationSettings() {
  const [emails, setEmails] = useState<string[]>([]);
  const [phones, setPhones] = useState<string[]>([]);
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const { data: emailConfig } = await supabase
        .from("system_config")
        .select("config_value")
        .eq("config_key", "URGENCY_NOTIFICATION_EMAILS")
        .maybeSingle();

      const { data: phoneConfig } = await supabase
        .from("system_config")
        .select("config_value")
        .eq("config_key", "URGENCY_NOTIFICATION_PHONES")
        .maybeSingle();

      if (emailConfig?.config_value) {
        setEmails(emailConfig.config_value.split(",").map(e => e.trim()).filter(Boolean));
      }

      if (phoneConfig?.config_value) {
        setPhones(phoneConfig.config_value.split(",").map(p => p.trim()).filter(Boolean));
      }
    } catch (error) {
      console.error("Erreur chargement config:", error);
      toast.error("Erreur lors du chargement de la configuration");
    } finally {
      setLoading(false);
    }
  };

  const saveSettings = async () => {
    setSaving(true);
    try {
      const emailValue = emails.filter(Boolean).join(",");
      const phoneValue = phones.filter(Boolean).join(",");

      // Upsert email config
      const { error: emailError } = await supabase
        .from("system_config")
        .upsert({
          config_key: "URGENCY_NOTIFICATION_EMAILS",
          config_value: emailValue,
          description: "Emails pour notifications urgences U1",
          environment: "PREPROD",
          config_type: "string",
        }, { onConflict: "config_key" });

      if (emailError) throw emailError;

      // Upsert phone config
      const { error: phoneError } = await supabase
        .from("system_config")
        .upsert({
          config_key: "URGENCY_NOTIFICATION_PHONES",
          config_value: phoneValue,
          description: "Téléphones pour notifications urgences U1",
          environment: "PREPROD",
          config_type: "string",
        }, { onConflict: "config_key" });

      if (phoneError) throw phoneError;

      toast.success("Configuration sauvegardée", {
        description: `${emails.length} emails et ${phones.length} téléphones configurés`,
      });
    } catch (error) {
      console.error("Erreur sauvegarde:", error);
      toast.error("Erreur lors de la sauvegarde");
    } finally {
      setSaving(false);
    }
  };

  const addEmail = () => {
    if (!newEmail.trim()) return;
    
    // Validation basique d'email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(newEmail)) {
      toast.error("Format d'email invalide");
      return;
    }

    if (emails.includes(newEmail)) {
      toast.error("Cet email est déjà dans la liste");
      return;
    }

    setEmails([...emails, newEmail]);
    setNewEmail("");
  };

  const addPhone = () => {
    if (!newPhone.trim()) return;
    
    // Validation basique de téléphone (format international)
    if (!newPhone.startsWith("+")) {
      toast.error("Le numéro doit commencer par + (format international)");
      return;
    }

    if (phones.includes(newPhone)) {
      toast.error("Ce numéro est déjà dans la liste");
      return;
    }

    setPhones([...phones, newPhone]);
    setNewPhone("");
  };

  const removeEmail = (email: string) => {
    setEmails(emails.filter(e => e !== email));
  };

  const removePhone = (phone: string) => {
    setPhones(phones.filter(p => p !== phone));
  };

  const runTestU1 = async () => {
    if (emails.length === 0 && phones.length === 0) {
      toast.error("Configurez au moins un destinataire avant de tester");
      return;
    }

    setTesting(true);
    try {
      toast.info("Génération d'une urgence U1 de test...");
      
      const { data, error } = await supabase.functions.invoke('test-u1-notification');
      
      if (error) throw error;

      toast.success("Test U1 généré avec succès !", {
        description: `Document: ${data.doc_id}. Vérifiez vos emails/SMS.`,
        duration: 5000,
      });

      // Rediriger vers le dashboard des notifications après 2 secondes
      setTimeout(() => {
        window.location.href = '/notifications-dashboard';
      }, 2000);

    } catch (error: any) {
      console.error("Erreur test U1:", error);
      toast.error("Erreur lors du test", {
        description: error.message,
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Bell className="h-8 w-8" />
            Configuration Notifications Urgences
          </h1>
          <p className="text-muted-foreground mt-2">
            Gérez les destinataires des notifications automatiques pour les urgences U1
          </p>
        </div>
        <Button 
          onClick={saveSettings} 
          disabled={saving || loading}
          size="lg"
        >
          <Save className="h-4 w-4 mr-2" />
          {saving ? "Sauvegarde..." : "Enregistrer"}
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-orange-500 border-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-orange-600">
              <AlertTriangle className="h-5 w-5" />
              Important
            </CardTitle>
            <CardDescription>
              Les notifications sont envoyées automatiquement lorsqu'une urgence vitale (U1) est détectée.
              Assurez-vous que les destinataires configurés sont disponibles 24/7.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="border-blue-500 border-2 bg-blue-50 dark:bg-blue-950/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
              <TestTube2 className="h-5 w-5" />
              Test du système
            </CardTitle>
            <CardDescription>
              Générez une urgence U1 de test pour vérifier que les notifications fonctionnent
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              onClick={runTestU1}
              disabled={testing || (emails.length === 0 && phones.length === 0)}
              variant="default"
              className="w-full bg-blue-600 hover:bg-blue-700"
            >
              <TestTube2 className="h-4 w-4 mr-2" />
              {testing ? "Génération en cours..." : "Générer une urgence U1 de test"}
            </Button>
            {emails.length === 0 && phones.length === 0 && (
              <p className="text-xs text-muted-foreground mt-2 text-center">
                Configurez au moins un destinataire pour tester
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Section Emails */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5" />
              Notifications Email
            </CardTitle>
            <CardDescription>
              Emails recevant les alertes d'urgence U1
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input
                type="email"
                placeholder="email@exemple.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                onKeyPress={(e) => e.key === "Enter" && addEmail()}
              />
              <Button onClick={addEmail} size="icon">
                <Plus className="h-4 w-4" />
              </Button>
            </div>

            <Separator />

            <div className="space-y-2">
              <Label className="text-sm font-medium">
                Destinataires configurés ({emails.length})
              </Label>
              {emails.length === 0 ? (
                <div className="text-sm text-muted-foreground text-center py-4">
                  Aucun email configuré
                </div>
              ) : (
                <div className="space-y-2">
                  {emails.map((email, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between bg-secondary/50 p-2 rounded"
                    >
                      <span className="text-sm font-mono">{email}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => removeEmail(email)}
                        className="h-8 w-8"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Section SMS */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5" />
              Notifications SMS
            </CardTitle>
            <CardDescription>
              Numéros recevant les alertes d'urgence U1 (format international)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input
                type="tel"
                placeholder="+33612345678"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                onKeyPress={(e) => e.key === "Enter" && addPhone()}
              />
              <Button onClick={addPhone} size="icon">
                <Plus className="h-4 w-4" />
              </Button>
            </div>

            <Separator />

            <div className="space-y-2">
              <Label className="text-sm font-medium">
                Numéros configurés ({phones.length})
              </Label>
              {phones.length === 0 ? (
                <div className="text-sm text-muted-foreground text-center py-4">
                  Aucun numéro configuré
                </div>
              ) : (
                <div className="space-y-2">
                  {phones.map((phone, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between bg-secondary/50 p-2 rounded"
                    >
                      <span className="text-sm font-mono">{phone}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => removePhone(phone)}
                        className="h-8 w-8"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Statistiques */}
      <Card>
        <CardHeader>
          <CardTitle>Résumé de la configuration</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <div className="text-2xl font-bold">{emails.length}</div>
              <div className="text-sm text-muted-foreground">Email(s) configuré(s)</div>
            </div>
            <div className="space-y-1">
              <div className="text-2xl font-bold">{phones.length}</div>
              <div className="text-sm text-muted-foreground">Téléphone(s) configuré(s)</div>
            </div>
          </div>
          
          {(emails.length > 0 || phones.length > 0) && (
            <div className="mt-4 p-3 bg-green-50 dark:bg-green-950/30 rounded border border-green-200 dark:border-green-800">
              <p className="text-sm text-green-800 dark:text-green-200">
                ✅ Les notifications d'urgence U1 sont actives et seront envoyées automatiquement
              </p>
            </div>
          )}
          
          {emails.length === 0 && phones.length === 0 && (
            <div className="mt-4 p-3 bg-orange-50 dark:bg-orange-950/30 rounded border border-orange-200 dark:border-orange-800">
              <p className="text-sm text-orange-800 dark:text-orange-200">
                ⚠️ Aucun destinataire configuré - les urgences U1 ne seront pas notifiées
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
