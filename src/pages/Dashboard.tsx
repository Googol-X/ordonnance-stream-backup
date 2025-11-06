import { MonitoringDashboard } from "@/components/MonitoringDashboard";
import { Activity } from "lucide-react";

const Dashboard = () => {
  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background">
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Activity className="h-8 w-8 text-primary" />
              <div>
                <h1 className="text-2xl font-bold">Monitoring & Qualité</h1>
                <p className="text-sm text-muted-foreground">
                  Dashboard de suivi qualité et performance
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <a 
                href="/" 
                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
              >
                Accueil
              </a>
              <a 
                href="/gdpr-compliance" 
                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
              >
                RGPD
              </a>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <MonitoringDashboard />
      </main>
    </div>
  );
};

export default Dashboard;
