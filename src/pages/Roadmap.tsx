import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useRoadmap } from "@/hooks/useRoadmap";
import { 
  Map, RefreshCw, CheckCircle2, Clock, AlertCircle, Ban,
  Target, Users, Shield, Link, Zap
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";

export default function Roadmap() {
  const { loading, error, items, loadItems, updateItemStatus } = useRoadmap();
  const [phaseFilter, setPhaseFilter] = useState('ALL');

  const getPhaseBadge = (phase: string) => {
    const phaseMap: any = {
      'PHASE_1_RELIABILITY': { label: 'Phase 1: Fiabilité', icon: Zap, color: 'bg-blue-500' },
      'PHASE_2_PATIENT': { label: 'Phase 2: Patient', icon: Users, color: 'bg-green-500' },
      'PHASE_3_OPERATOR': { label: 'Phase 3: Opérateur', icon: Target, color: 'bg-purple-500' },
      'PHASE_4_SECURITY': { label: 'Phase 4: Sécurité', icon: Shield, color: 'bg-red-500' },
      'PHASE_5_INTEGRATIONS': { label: 'Phase 5: Intégrations', icon: Link, color: 'bg-yellow-500' }
    };
    const info = phaseMap[phase] || { label: phase, icon: Map, color: 'bg-gray-500' };
    const Icon = info.icon;
    return (
      <Badge className={`${info.color} text-white flex items-center gap-1`}>
        <Icon className="h-3 w-3" />
        {info.label}
      </Badge>
    );
  };

  const getPriorityBadge = (priority: string) => {
    switch (priority) {
      case 'MUST_HAVE':
        return <Badge variant="destructive">Must Have</Badge>;
      case 'SHOULD_HAVE':
        return <Badge className="bg-orange-500">Should Have</Badge>;
      case 'COULD_HAVE':
        return <Badge className="bg-blue-500">Could Have</Badge>;
      case 'WONT_HAVE':
        return <Badge variant="outline">Won't Have</Badge>;
      default:
        return <Badge>{priority}</Badge>;
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'DONE':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'IN_PROGRESS':
        return <Clock className="h-5 w-5 text-blue-500" />;
      case 'TESTING':
        return <AlertCircle className="h-5 w-5 text-yellow-500" />;
      case 'BLOCKED':
        return <Ban className="h-5 w-5 text-red-500" />;
      default:
        return <Clock className="h-5 w-5 text-gray-400" />;
    }
  };

  const getComplexityBadge = (complexity: string) => {
    switch (complexity) {
      case 'LOW':
        return <Badge variant="outline" className="text-green-600">Low</Badge>;
      case 'MEDIUM':
        return <Badge variant="outline" className="text-yellow-600">Medium</Badge>;
      case 'HIGH':
        return <Badge variant="outline" className="text-red-600">High</Badge>;
      default:
        return null;
    }
  };

  const groupByStatus = (items: any[]) => {
    return {
      BACKLOG: items.filter(i => i.status === 'BACKLOG'),
      IN_PROGRESS: items.filter(i => i.status === 'IN_PROGRESS'),
      TESTING: items.filter(i => i.status === 'TESTING'),
      DONE: items.filter(i => i.status === 'DONE'),
      BLOCKED: items.filter(i => i.status === 'BLOCKED')
    };
  };

  const filteredItems = items;
  const grouped = groupByStatus(filteredItems);

  const handleStatusChange = async (itemId: string, newStatus: string) => {
    try {
      await updateItemStatus(itemId, newStatus);
    } catch (err) {
      console.error('Error updating status:', err);
    }
  };

  const totalItems = items.length;
  const doneItems = items.filter(i => i.status === 'DONE').length;
  const overallProgress = totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0;

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Map className="h-8 w-8" />
            Roadmap v2
          </h1>
          <p className="text-muted-foreground mt-2">
            Vision produit 3 mois - Features priorisées et backlog exécutif
          </p>
        </div>
        <Button
          onClick={() => loadItems(phaseFilter)}
          disabled={loading}
          variant="outline"
          size="sm"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Overall Progress */}
      <Card>
        <CardHeader>
          <CardTitle>Progression Globale</CardTitle>
          <CardDescription>
            {doneItems} / {totalItems} features complétées
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Progress value={overallProgress} className="h-3" />
          <p className="text-sm text-muted-foreground mt-2">
            {overallProgress}% complété
          </p>
        </CardContent>
      </Card>

      {/* Phase Filter */}
      <Card>
        <CardHeader>
          <CardTitle>Filtrer par phase</CardTitle>
        </CardHeader>
        <CardContent>
          <Select value={phaseFilter} onValueChange={(val) => {
            setPhaseFilter(val);
            loadItems(val === 'ALL' ? undefined : val);
          }}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Toutes les phases</SelectItem>
              <SelectItem value="PHASE_1_RELIABILITY">Phase 1: Fiabilité & Performance</SelectItem>
              <SelectItem value="PHASE_2_PATIENT">Phase 2: Expérience Patient</SelectItem>
              <SelectItem value="PHASE_3_OPERATOR">Phase 3: Expérience Opérateur</SelectItem>
              <SelectItem value="PHASE_4_SECURITY">Phase 4: Sécurité & Compliance</SelectItem>
              <SelectItem value="PHASE_5_INTEGRATIONS">Phase 5: Intégrations Externes</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Kanban Board */}
      <div className="grid grid-cols-5 gap-4">
        {/* BACKLOG Column */}
        <Card className="bg-muted/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center justify-between">
              <span>BACKLOG</span>
              <Badge variant="outline">{grouped.BACKLOG.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {grouped.BACKLOG.map((item) => (
              <Card key={item.item_id} className="cursor-pointer hover:shadow-lg transition-shadow">
                <CardContent className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    {getStatusIcon(item.status)}
                    {getPriorityBadge(item.priority)}
                  </div>
                  {getPhaseBadge(item.phase)}
                  <h4 className="font-semibold text-sm">{item.title}</h4>
                  <p className="text-xs text-muted-foreground line-clamp-2">{item.description}</p>
                  <div className="flex items-center justify-between text-xs">
                    {getComplexityBadge(item.complexity)}
                    {item.estimated_date && (
                      <span className="text-muted-foreground">
                        {new Date(item.estimated_date).toLocaleDateString('fr-FR')}
                      </span>
                    )}
                  </div>
                  <Select value={item.status} onValueChange={(val) => handleStatusChange(item.item_id, val)}>
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="BACKLOG">Backlog</SelectItem>
                      <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                      <SelectItem value="TESTING">Testing</SelectItem>
                      <SelectItem value="DONE">Done</SelectItem>
                      <SelectItem value="BLOCKED">Blocked</SelectItem>
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>
            ))}
          </CardContent>
        </Card>

        {/* IN_PROGRESS Column */}
        <Card className="bg-blue-50 dark:bg-blue-950">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center justify-between">
              <span>IN PROGRESS</span>
              <Badge variant="outline">{grouped.IN_PROGRESS.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {grouped.IN_PROGRESS.map((item) => (
              <Card key={item.item_id} className="cursor-pointer hover:shadow-lg transition-shadow">
                <CardContent className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    {getStatusIcon(item.status)}
                    {getPriorityBadge(item.priority)}
                  </div>
                  {getPhaseBadge(item.phase)}
                  <h4 className="font-semibold text-sm">{item.title}</h4>
                  <p className="text-xs text-muted-foreground line-clamp-2">{item.description}</p>
                  <Progress value={item.progress_pct || 0} className="h-2" />
                  <div className="flex items-center justify-between text-xs">
                    {getComplexityBadge(item.complexity)}
                    {item.estimated_date && (
                      <span className="text-muted-foreground">
                        {new Date(item.estimated_date).toLocaleDateString('fr-FR')}
                      </span>
                    )}
                  </div>
                  <Select value={item.status} onValueChange={(val) => handleStatusChange(item.item_id, val)}>
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="BACKLOG">Backlog</SelectItem>
                      <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                      <SelectItem value="TESTING">Testing</SelectItem>
                      <SelectItem value="DONE">Done</SelectItem>
                      <SelectItem value="BLOCKED">Blocked</SelectItem>
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>
            ))}
          </CardContent>
        </Card>

        {/* TESTING Column */}
        <Card className="bg-yellow-50 dark:bg-yellow-950">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center justify-between">
              <span>TESTING</span>
              <Badge variant="outline">{grouped.TESTING.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {grouped.TESTING.map((item) => (
              <Card key={item.item_id} className="cursor-pointer hover:shadow-lg transition-shadow">
                <CardContent className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    {getStatusIcon(item.status)}
                    {getPriorityBadge(item.priority)}
                  </div>
                  {getPhaseBadge(item.phase)}
                  <h4 className="font-semibold text-sm">{item.title}</h4>
                  <p className="text-xs text-muted-foreground line-clamp-2">{item.description}</p>
                  <Progress value={item.progress_pct || 0} className="h-2" />
                  <div className="flex items-center justify-between text-xs">
                    {getComplexityBadge(item.complexity)}
                    {item.estimated_date && (
                      <span className="text-muted-foreground">
                        {new Date(item.estimated_date).toLocaleDateString('fr-FR')}
                      </span>
                    )}
                  </div>
                  <Select value={item.status} onValueChange={(val) => handleStatusChange(item.item_id, val)}>
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="BACKLOG">Backlog</SelectItem>
                      <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                      <SelectItem value="TESTING">Testing</SelectItem>
                      <SelectItem value="DONE">Done</SelectItem>
                      <SelectItem value="BLOCKED">Blocked</SelectItem>
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>
            ))}
          </CardContent>
        </Card>

        {/* DONE Column */}
        <Card className="bg-green-50 dark:bg-green-950">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center justify-between">
              <span>DONE</span>
              <Badge variant="outline">{grouped.DONE.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {grouped.DONE.map((item) => (
              <Card key={item.item_id} className="cursor-pointer hover:shadow-lg transition-shadow">
                <CardContent className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    {getStatusIcon(item.status)}
                    {getPriorityBadge(item.priority)}
                  </div>
                  {getPhaseBadge(item.phase)}
                  <h4 className="font-semibold text-sm">{item.title}</h4>
                  <p className="text-xs text-muted-foreground line-clamp-2">{item.description}</p>
                  <Progress value={100} className="h-2" />
                  <div className="flex items-center justify-between text-xs">
                    {getComplexityBadge(item.complexity)}
                    {item.estimated_date && (
                      <span className="text-muted-foreground">
                        {new Date(item.estimated_date).toLocaleDateString('fr-FR')}
                      </span>
                    )}
                  </div>
                  <Select value={item.status} onValueChange={(val) => handleStatusChange(item.item_id, val)}>
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="BACKLOG">Backlog</SelectItem>
                      <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                      <SelectItem value="TESTING">Testing</SelectItem>
                      <SelectItem value="DONE">Done</SelectItem>
                      <SelectItem value="BLOCKED">Blocked</SelectItem>
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>
            ))}
          </CardContent>
        </Card>

        {/* BLOCKED Column */}
        <Card className="bg-red-50 dark:bg-red-950">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center justify-between">
              <span>BLOCKED</span>
              <Badge variant="outline">{grouped.BLOCKED.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {grouped.BLOCKED.map((item) => (
              <Card key={item.item_id} className="cursor-pointer hover:shadow-lg transition-shadow">
                <CardContent className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    {getStatusIcon(item.status)}
                    {getPriorityBadge(item.priority)}
                  </div>
                  {getPhaseBadge(item.phase)}
                  <h4 className="font-semibold text-sm">{item.title}</h4>
                  <p className="text-xs text-muted-foreground line-clamp-2">{item.description}</p>
                  <div className="flex items-center justify-between text-xs">
                    {getComplexityBadge(item.complexity)}
                    {item.estimated_date && (
                      <span className="text-muted-foreground">
                        {new Date(item.estimated_date).toLocaleDateString('fr-FR')}
                      </span>
                    )}
                  </div>
                  <Select value={item.status} onValueChange={(val) => handleStatusChange(item.item_id, val)}>
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="BACKLOG">Backlog</SelectItem>
                      <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                      <SelectItem value="TESTING">Testing</SelectItem>
                      <SelectItem value="DONE">Done</SelectItem>
                      <SelectItem value="BLOCKED">Blocked</SelectItem>
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Vision Summary */}
      <Card>
        <CardHeader>
          <CardTitle>Vision v2 - 3 mois</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-5 gap-4">
            <div className="text-center p-4 bg-blue-50 dark:bg-blue-950 rounded">
              <Zap className="h-8 w-8 mx-auto mb-2 text-blue-500" />
              <h4 className="font-semibold text-sm">Fiabilité</h4>
              <p className="text-xs text-muted-foreground mt-1">
                {items.filter(i => i.phase === 'PHASE_1_RELIABILITY').length} features
              </p>
            </div>
            <div className="text-center p-4 bg-green-50 dark:bg-green-950 rounded">
              <Users className="h-8 w-8 mx-auto mb-2 text-green-500" />
              <h4 className="font-semibold text-sm">Patient</h4>
              <p className="text-xs text-muted-foreground mt-1">
                {items.filter(i => i.phase === 'PHASE_2_PATIENT').length} features
              </p>
            </div>
            <div className="text-center p-4 bg-purple-50 dark:bg-purple-950 rounded">
              <Target className="h-8 w-8 mx-auto mb-2 text-purple-500" />
              <h4 className="font-semibold text-sm">Opérateur</h4>
              <p className="text-xs text-muted-foreground mt-1">
                {items.filter(i => i.phase === 'PHASE_3_OPERATOR').length} features
              </p>
            </div>
            <div className="text-center p-4 bg-red-50 dark:bg-red-950 rounded">
              <Shield className="h-8 w-8 mx-auto mb-2 text-red-500" />
              <h4 className="font-semibold text-sm">Sécurité</h4>
              <p className="text-xs text-muted-foreground mt-1">
                {items.filter(i => i.phase === 'PHASE_4_SECURITY').length} features
              </p>
            </div>
            <div className="text-center p-4 bg-yellow-50 dark:bg-yellow-950 rounded">
              <Link className="h-8 w-8 mx-auto mb-2 text-yellow-500" />
              <h4 className="font-semibold text-sm">Intégrations</h4>
              <p className="text-xs text-muted-foreground mt-1">
                {items.filter(i => i.phase === 'PHASE_5_INTEGRATIONS').length} features
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
