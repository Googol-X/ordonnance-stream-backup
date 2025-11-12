import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle } from "lucide-react";

export default function Unauthorized() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background flex items-center justify-center p-4">
      <Card className="max-w-md w-full">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center">
            <AlertTriangle className="h-6 w-6 text-destructive" />
          </div>
          <CardTitle className="text-2xl">Accès non autorisé</CardTitle>
          <CardDescription>
            Votre compte n'a pas de rôle valide attribué. Veuillez contacter un administrateur.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground text-center">
            Si vous pensez qu'il s'agit d'une erreur, contactez l'équipe support à{" "}
            <a href="mailto:tabaouti@gmail.com" className="text-primary hover:underline">
              tabaouti@gmail.com
            </a>
          </p>
          <div className="flex gap-2">
            <Button 
              onClick={() => navigate("/login")} 
              variant="outline"
              className="flex-1"
            >
              Retour à la connexion
            </Button>
            <Button 
              onClick={() => window.location.reload()} 
              className="flex-1"
            >
              Réessayer
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
