import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import { CheckCircle2, XCircle } from "lucide-react";

interface AuditReport {
  report_id: string;
  score: number;
  date_execution: string;
  points_forts: string[];
  points_faibles: string[];
  metadata_json: any;
}

interface AuditHistoryTableProps {
  audits: AuditReport[];
}

export const AuditHistoryTable = ({ audits }: AuditHistoryTableProps) => {
  const getScoreColor = (score: number) => {
    if (score >= 90) return "bg-green-500/10 text-green-500 border-green-500/20";
    if (score >= 70) return "bg-yellow-500/10 text-yellow-500 border-yellow-500/20";
    return "bg-red-500/10 text-red-500 border-red-500/20";
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Historique des audits</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Score</TableHead>
              <TableHead>Points forts</TableHead>
              <TableHead>Points faibles</TableHead>
              <TableHead>Type</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {audits.map((audit) => (
              <TableRow key={audit.report_id}>
                <TableCell className="font-medium">
                  {format(new Date(audit.date_execution), "dd/MM/yyyy HH:mm")}
                </TableCell>
                <TableCell>
                  <Badge className={getScoreColor(audit.score)}>
                    {audit.score}/100
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1 text-green-500">
                    <CheckCircle2 className="h-4 w-4" />
                    <span className="text-sm">{audit.points_forts?.length || 0}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1 text-yellow-500">
                    <XCircle className="h-4 w-4" />
                    <span className="text-sm">{audit.points_faibles?.length || 0}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <span className="text-xs text-muted-foreground">
                    {audit.metadata_json?.certification_type || "Standard"}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};
