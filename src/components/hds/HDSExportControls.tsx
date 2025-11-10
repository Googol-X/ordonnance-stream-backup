import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Download, FileJson, FileSpreadsheet, CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { useHDSExport } from "@/hooks/useHDSExport";
import { cn } from "@/lib/utils";

export const HDSExportControls = () => {
  const [startDate, setStartDate] = useState<Date | undefined>();
  const [endDate, setEndDate] = useState<Date | undefined>();
  const {
    exporting,
    exportAuditReportsCSV,
    exportAuditReportsJSON,
    exportHDSMetricsJSON,
    exportAlertsCSV,
  } = useHDSExport();

  const filters = {
    startDate: startDate || null,
    endDate: endDate || null,
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Download className="h-5 w-5" />
          Exports & Filtres
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Date Range Filters */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <label className="text-sm font-medium">Date de début</label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !startDate && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {startDate ? format(startDate, "dd/MM/yyyy") : "Sélectionner"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={startDate}
                  onSelect={setStartDate}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Date de fin</label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !endDate && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {endDate ? format(endDate, "dd/MM/yyyy") : "Sélectionner"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={endDate}
                  onSelect={setEndDate}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Quick Date Filters */}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setStartDate(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));
              setEndDate(new Date());
            }}
          >
            7 derniers jours
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setStartDate(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
              setEndDate(new Date());
            }}
          >
            30 derniers jours
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setStartDate(new Date(Date.now() - 90 * 24 * 60 * 60 * 1000));
              setEndDate(new Date());
            }}
          >
            90 derniers jours
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setStartDate(undefined);
              setEndDate(undefined);
            }}
          >
            Tout effacer
          </Button>
        </div>

        {/* Export Buttons */}
        <div className="space-y-3 pt-4 border-t">
          <h4 className="text-sm font-semibold">Exports des rapports d'audit</h4>
          <div className="grid gap-2 md:grid-cols-2">
            <Button
              onClick={() => exportAuditReportsCSV(filters)}
              disabled={exporting}
              variant="outline"
              className="w-full"
            >
              <FileSpreadsheet className="h-4 w-4 mr-2" />
              Export CSV
            </Button>
            <Button
              onClick={() => exportAuditReportsJSON(filters)}
              disabled={exporting}
              variant="outline"
              className="w-full"
            >
              <FileJson className="h-4 w-4 mr-2" />
              Export JSON
            </Button>
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t">
          <h4 className="text-sm font-semibold">Exports des alertes</h4>
          <Button
            onClick={() => exportAlertsCSV(filters)}
            disabled={exporting}
            variant="outline"
            className="w-full"
          >
            <FileSpreadsheet className="h-4 w-4 mr-2" />
            Export Alertes CSV
          </Button>
        </div>

        <div className="space-y-3 pt-4 border-t">
          <h4 className="text-sm font-semibold">Export complet HDS</h4>
          <Button
            onClick={() => exportHDSMetricsJSON(filters)}
            disabled={exporting}
            variant="default"
            className="w-full"
          >
            <FileJson className="h-4 w-4 mr-2" />
            Export Métriques HDS Complètes
          </Button>
          <p className="text-xs text-muted-foreground">
            Inclut configuration, audits, alertes et statistiques de conformité
          </p>
        </div>

        {exporting && (
          <div className="flex items-center justify-center py-4 text-sm text-muted-foreground">
            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary mr-2" />
            Export en cours...
          </div>
        )}
      </CardContent>
    </Card>
  );
};
