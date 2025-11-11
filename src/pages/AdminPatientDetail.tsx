import { useParams, useNavigate } from "react-router-dom";
import { usePatientDetail } from "@/hooks/usePatientDetail";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, User, Mail, Phone, Bell, CheckCircle, XCircle, AlertTriangle, FileText, Calendar } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

export default function AdminPatientDetail() {
  const { patientId } = useParams<{ patientId: string }>();
  const navigate = useNavigate();
  const { patientInfo, documents, stats, isLoading } = usePatientDetail(patientId || "");

  if (isLoading) {
    return (
      <div className="container mx-auto p-6 space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-6 md:grid-cols-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (!patientInfo) {
    return (
      <div className="container mx-auto p-6">
        <Card>
          <CardContent className="pt-6">
            <div className="text-center">
              <AlertTriangle className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
              <h2 className="text-xl font-semibold mb-2">Patient non trouvé</h2>
              <p className="text-muted-foreground mb-4">Aucun patient ne correspond à cet identifiant.</p>
              <Button onClick={() => navigate("/admin/patients")}>
                <ArrowLeft className="h-4 w-4 mr-2" />
                Retour à la liste
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      SUCCESS: "default",
      PENDING: "secondary",
      ERROR: "destructive",
      REJECTED: "outline",
    };
    return <Badge variant={variants[status] || "outline"}>{status}</Badge>;
  };

  const getUrgenceBadge = (niveau?: string) => {
    if (!niveau) return <Badge variant="outline">-</Badge>;
    
    const variants: Record<string, "destructive" | "default" | "secondary" | "outline"> = {
      U1: "destructive",
      U2: "default",
      U3: "secondary",
      U0: "outline",
    };
    return <Badge variant={variants[niveau] || "outline"}>{niveau}</Badge>;
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="icon" onClick={() => navigate("/admin/patients")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold">
              {patientInfo.full_name || "Patient"}
            </h1>
            <p className="text-muted-foreground">
              Membre depuis {format(new Date(patientInfo.created_at), "MMMM yyyy", { locale: fr })}
            </p>
          </div>
        </div>
        <Badge variant="secondary">
          <User className="h-3 w-3 mr-1" />
          Patient
        </Badge>
      </div>

      {/* Informations personnelles */}
      <Card>
        <CardHeader>
          <CardTitle>Informations personnelles</CardTitle>
          <CardDescription>Coordonnées et préférences du patient</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex items-center gap-3">
              <Mail className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm text-muted-foreground">Email</p>
                <p className="font-medium">{patientInfo.email || "Non renseigné"}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Phone className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm text-muted-foreground">Téléphone</p>
                <p className="font-medium">{patientInfo.telephone || "Non renseigné"}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Bell className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm text-muted-foreground">Notifications</p>
                <div className="flex items-center gap-2">
                  {patientInfo.consentement_notification ? (
                    <>
                      <CheckCircle className="h-4 w-4 text-green-500" />
                      <span className="font-medium">Activées</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 text-destructive" />
                      <span className="font-medium">Désactivées</span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <FileText className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm text-muted-foreground">Canal préféré</p>
                <p className="font-medium">{patientInfo.canal_prefere || "Non défini"}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Statistiques */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Prescriptions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{stats.totalDocuments}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {stats.successfulDocuments} traitées avec succès
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">Confidence Moyenne</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{(stats.avgConfidence * 100).toFixed(1)}%</div>
            <p className="text-xs text-muted-foreground mt-1">
              Qualité de l'OCR
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">Urgences</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2 flex-wrap">
              {stats.u1Count > 0 && <Badge variant="destructive">U1: {stats.u1Count}</Badge>}
              {stats.u2Count > 0 && <Badge variant="default">U2: {stats.u2Count}</Badge>}
              {stats.u3Count > 0 && <Badge variant="secondary">U3: {stats.u3Count}</Badge>}
              {stats.u0Count > 0 && <Badge variant="outline">U0: {stats.u0Count}</Badge>}
              {stats.totalDocuments === 0 && <span className="text-sm text-muted-foreground">Aucune</span>}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground">En attente de révision</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{stats.pendingReview}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Documents à revoir
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Historique des prescriptions */}
      <Card>
        <CardHeader>
          <CardTitle>Historique des prescriptions</CardTitle>
          <CardDescription>Liste complète des documents uploadés par le patient</CardDescription>
        </CardHeader>
        <CardContent>
          {documents.length === 0 ? (
            <div className="text-center py-12">
              <FileText className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
              <p className="text-muted-foreground">Aucune prescription enregistrée</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Document ID</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Confidence</TableHead>
                  <TableHead>Tests</TableHead>
                  <TableHead>Urgence</TableHead>
                  <TableHead>Révision</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {documents.map((doc) => (
                  <TableRow key={doc.doc_id}>
                    <TableCell className="font-mono text-xs">{doc.doc_id.slice(0, 8)}...</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        {format(new Date(doc.created_at_utc), "dd/MM/yyyy HH:mm", { locale: fr })}
                      </div>
                    </TableCell>
                    <TableCell>{getStatusBadge(doc.status)}</TableCell>
                    <TableCell>
                      {doc.confidence_global !== null 
                        ? `${(doc.confidence_global * 100).toFixed(1)}%` 
                        : "-"}
                    </TableCell>
                    <TableCell>{doc.nb_tests || 0}</TableCell>
                    <TableCell>{getUrgenceBadge(doc.urgence_niveau)}</TableCell>
                    <TableCell>
                      <Badge variant={doc.review_status === "PENDING" ? "secondary" : "outline"}>
                        {doc.review_status || "N/A"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={() => navigate(`/review/${doc.doc_id}`)}
                      >
                        Voir
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
