import { useNavigate } from "react-router-dom";
import { useUserProfile } from "@/hooks/useUserProfile";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, FileText, TrendingUp, AlertCircle, CheckCircle, Clock, LogOut, User, LineChart, Edit } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { LineChart as RechartsLineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";

export default function UserProfile() {
  const navigate = useNavigate();
  const { user, profile, documents, stats, confidenceEvolution, isLoading } = useUserProfile();

  const handleLogout = async () => {
    await supabase.auth.signOut();
    toast.success("Déconnexion réussie");
    navigate("/login");
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "SUCCESS":
        return <Badge variant="default" className="bg-green-500/10 text-green-700 dark:text-green-400">Traité</Badge>;
      case "FAILED":
        return <Badge variant="destructive">Échec</Badge>;
      case "PENDING":
        return <Badge variant="secondary">En cours</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getUrgenceBadge = (niveau?: string) => {
    if (!niveau) return null;
    
    const variants = {
      U1: "destructive",
      U2: "default",
      U3: "secondary",
      U0: "outline",
    } as const;

    return <Badge variant={variants[niveau as keyof typeof variants] || "outline"}>{niveau}</Badge>;
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header Profile */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div className="flex items-center space-x-4">
            <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center">
              <User className="h-8 w-8 text-primary" />
            </div>
            <div>
              <CardTitle className="text-2xl">{profile?.full_name || "Utilisateur"}</CardTitle>
              <CardDescription>{profile?.email || user?.email}</CardDescription>
              <p className="text-sm text-muted-foreground mt-1">
                Membre depuis {profile?.created_at && format(new Date(profile.created_at), "MMMM yyyy", { locale: fr })}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => navigate("/profile/edit")}>
              <Edit className="mr-2 h-4 w-4" />
              Modifier
            </Button>
            <Button variant="outline" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              Déconnexion
            </Button>
          </div>
        </CardHeader>
      </Card>

      {/* Statistics */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Documents Total</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalDocuments}</div>
            <p className="text-xs text-muted-foreground">
              {stats.successfulDocuments} traités avec succès
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Confiance Moyenne OCR</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{(stats.avgConfidence * 100).toFixed(1)}%</div>
            <p className="text-xs text-muted-foreground">
              Qualité d'extraction
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Urgences Critiques</CardTitle>
            <AlertCircle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{stats.u1Count}</div>
            <p className="text-xs text-muted-foreground">
              {stats.u2Count} U2 · {stats.u3Count} U3 · {stats.u0Count} U0
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Taux de Réussite</CardTitle>
            <CheckCircle className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {stats.totalDocuments > 0 
                ? ((stats.successfulDocuments / stats.totalDocuments) * 100).toFixed(0)
                : 0}%
            </div>
            <p className="text-xs text-muted-foreground">
              Pipeline de traitement
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Confidence Evolution Chart */}
      {confidenceEvolution.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <LineChart className="h-5 w-5 text-primary" />
              <CardTitle>Évolution de la Confiance OCR</CardTitle>
            </div>
            <CardDescription>
              Qualité d'extraction au fil du temps sur vos {confidenceEvolution.length} documents
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <RechartsLineChart data={confidenceEvolution}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis 
                  dataKey="date" 
                  tickFormatter={(date) => format(new Date(date), "dd MMM", { locale: fr })}
                  className="text-xs"
                />
                <YAxis 
                  domain={[0, 100]}
                  tickFormatter={(value) => `${value}%`}
                  className="text-xs"
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="bg-card border border-border p-3 rounded-lg shadow-lg">
                          <p className="text-sm font-medium">
                            {format(new Date(data.date), "dd MMMM yyyy", { locale: fr })}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            <code className="text-xs bg-muted px-1 py-0.5 rounded">{data.docId}</code>
                          </p>
                          <p className="text-sm font-bold text-primary mt-1">
                            Confiance: {data.confidence.toFixed(1)}%
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Legend />
                <Line 
                  type="monotone" 
                  dataKey="confidence" 
                  stroke="hsl(var(--primary))" 
                  strokeWidth={2}
                  dot={{ fill: "hsl(var(--primary))", strokeWidth: 2, r: 4 }}
                  activeDot={{ r: 6 }}
                  name="Confiance OCR (%)"
                />
                {/* Reference line at 75% */}
                <line
                  y1="25%"
                  y2="25%"
                  x1="0"
                  x2="100%"
                  stroke="hsl(var(--destructive))"
                  strokeDasharray="5 5"
                  strokeWidth={1}
                />
              </RechartsLineChart>
            </ResponsiveContainer>
            <div className="flex items-center justify-between mt-4 text-sm text-muted-foreground">
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 bg-primary rounded-full" />
                <span>Confiance OCR</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-px w-8 bg-destructive border-t-2 border-dashed border-destructive" />
                <span>Seuil minimum (75%)</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Documents History */}
      <Card>
        <CardHeader>
          <CardTitle>Historique des Documents</CardTitle>
          <CardDescription>
            Vos {documents.length} ordonnances uploadées et traitées
          </CardDescription>
        </CardHeader>
        <CardContent>
          {documents.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>Aucun document uploadé pour le moment</p>
              <Button 
                className="mt-4" 
                onClick={() => navigate("/intake-all-in-one")}
              >
                Uploader une ordonnance
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {documents.map((doc) => (
                <Card key={doc.doc_id} className="hover:bg-accent/50 transition-colors">
                  <CardContent className="pt-6">
                    <div className="flex items-start justify-between">
                      <div className="space-y-2 flex-1">
                        <div className="flex items-center gap-2">
                          <FileText className="h-4 w-4 text-muted-foreground" />
                          <code className="text-xs bg-muted px-2 py-1 rounded">{doc.doc_id}</code>
                          {getStatusBadge(doc.status)}
                          {getUrgenceBadge(doc.urgence_niveau)}
                        </div>
                        
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <div className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {format(new Date(doc.created_at_utc), "dd MMM yyyy 'à' HH:mm", { locale: fr })}
                          </div>
                          {doc.confidence_global && (
                            <div>
                              Confiance: {(doc.confidence_global * 100).toFixed(0)}%
                            </div>
                          )}
                          {doc.nb_tests !== undefined && (
                            <div>
                              {doc.nb_tests} test{doc.nb_tests > 1 ? 's' : ''} détecté{doc.nb_tests > 1 ? 's' : ''}
                            </div>
                          )}
                        </div>
                      </div>

                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => navigate(`/review/${doc.doc_id}`)}
                      >
                        Voir le dossier
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
