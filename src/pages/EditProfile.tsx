import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Loader2, Save, ArrowLeft } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

const profileSchema = z.object({
  full_name: z.string().min(2, "Le nom doit contenir au moins 2 caractères"),
  notification_urgence_u1: z.boolean().default(true),
  notification_urgence_u2: z.boolean().default(true),
  notification_pipeline_errors: z.boolean().default(true),
  notification_email: z.boolean().default(true),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

export default function EditProfile() {
  const navigate = useNavigate();

  const { data: user } = useQuery({
    queryKey: ["current-user"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      return user;
    },
  });

  const { data: profile, isLoading } = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      full_name: profile?.full_name || "",
      notification_urgence_u1: true,
      notification_urgence_u2: true,
      notification_pipeline_errors: true,
      notification_email: true,
    },
    values: profile ? {
      full_name: profile.full_name || "",
      notification_urgence_u1: (profile as any).notification_urgence_u1 ?? true,
      notification_urgence_u2: (profile as any).notification_urgence_u2 ?? true,
      notification_pipeline_errors: (profile as any).notification_pipeline_errors ?? true,
      notification_email: (profile as any).notification_email ?? true,
    } : undefined,
  });

  const onSubmit = async (values: ProfileFormValues) => {
    if (!user?.id) return;

    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: values.full_name,
          notification_urgence_u1: values.notification_urgence_u1,
          notification_urgence_u2: values.notification_urgence_u2,
          notification_pipeline_errors: values.notification_pipeline_errors,
          notification_email: values.notification_email,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id);

      if (error) throw error;

      toast.success("Profil mis à jour avec succès");
      navigate("/profile");
    } catch (error) {
      console.error("Error updating profile:", error);
      toast.error("Erreur lors de la mise à jour du profil");
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 max-w-2xl">
      <Button 
        variant="ghost" 
        onClick={() => navigate("/profile")}
        className="mb-4"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        Retour au profil
      </Button>

      <Card>
        <CardHeader>
          <CardTitle>Modifier mon profil</CardTitle>
          <CardDescription>
            Mettez à jour vos informations personnelles et vos préférences de notification
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              {/* Personal Information */}
              <div className="space-y-4">
                <div>
                  <h3 className="text-lg font-medium">Informations personnelles</h3>
                  <p className="text-sm text-muted-foreground">
                    Vos informations d'identification
                  </p>
                </div>

                <FormField
                  control={form.control}
                  name="full_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Nom complet</FormLabel>
                      <FormControl>
                        <Input placeholder="Jean Dupont" {...field} />
                      </FormControl>
                      <FormDescription>
                        Votre nom tel qu'il apparaîtra dans l'application
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="space-y-2">
                  <FormLabel>Adresse email</FormLabel>
                  <Input 
                    value={user?.email || ""} 
                    disabled 
                    className="bg-muted"
                  />
                  <FormDescription>
                    L'email ne peut pas être modifié pour des raisons de sécurité
                  </FormDescription>
                </div>
              </div>

              <Separator />

              {/* Notification Preferences */}
              <div className="space-y-4">
                <div>
                  <h3 className="text-lg font-medium">Préférences de notification</h3>
                  <p className="text-sm text-muted-foreground">
                    Choisissez les notifications que vous souhaitez recevoir
                  </p>
                </div>

                <FormField
                  control={form.control}
                  name="notification_email"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">
                          Notifications par email
                        </FormLabel>
                        <FormDescription>
                          Recevoir toutes les notifications par email
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="notification_urgence_u1"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">
                          Urgences critiques (U1)
                        </FormLabel>
                        <FormDescription>
                          Alertes pour les résultats nécessitant une action immédiate
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="notification_urgence_u2"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">
                          Urgences modérées (U2)
                        </FormLabel>
                        <FormDescription>
                          Alertes pour les résultats à traiter rapidement
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="notification_pipeline_errors"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">
                          Erreurs de traitement
                        </FormLabel>
                        <FormDescription>
                          Notifications en cas d'échec du traitement d'un document
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </div>

              <Separator />

              <div className="flex justify-end gap-4">
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={() => navigate("/profile")}
                >
                  Annuler
                </Button>
                <Button 
                  type="submit" 
                  disabled={form.formState.isSubmitting}
                >
                  {form.formState.isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Enregistrement...
                    </>
                  ) : (
                    <>
                      <Save className="mr-2 h-4 w-4" />
                      Enregistrer les modifications
                    </>
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
