import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { SocketProvider } from "./contexts/SocketContext";
import { AppShell } from "./layouts/AppShell";
import { AiOperationsCentrePage } from "./pages/AiOperationsCentrePage";
import { AnomalyCentrePage } from "./pages/AnomalyCentrePage";
import { DataSourceManagerPage } from "./pages/DataSourceManagerPage";
import { DigitalTwinPage } from "./pages/DigitalTwinPage";
import { ExecutiveDashboardPage } from "./pages/ExecutiveDashboardPage";
import { FederatedLabPage } from "./pages/FederatedLabPage";
import { LiveMonitoringPage } from "./pages/LiveMonitoringPage";
import { LoginPage } from "./pages/LoginPage";
import { MaintenanceCentrePage } from "./pages/MaintenanceCentrePage";
import { ModelCentrePage } from "./pages/ModelCentrePage";
import { PerformanceAnalyticsPage } from "./pages/PerformanceAnalyticsPage";
import { RegionalEnergyIntelligence } from "./pages/RegionalEnergyIntelligence";
import { WeatherIntelligencePage } from "./pages/WeatherIntelligencePage";
import { WindFarmExplorerPage } from "./pages/WindFarmExplorerPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoutes() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-retro-canvas font-mono text-sm font-semibold text-retro-ink">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <LoginPage />;
  }
  return (
    <SocketProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<ExecutiveDashboardPage />} />
          <Route path="/farms" element={<WindFarmExplorerPage />} />
          <Route path="/monitoring" element={<LiveMonitoringPage />} />
          <Route path="/weather" element={<WeatherIntelligencePage />} />
          <Route path="/regional-energy" element={<RegionalEnergyIntelligence />} />
          <Route path="/performance" element={<PerformanceAnalyticsPage />} />
          <Route path="/anomalies" element={<AnomalyCentrePage />} />
          <Route path="/digital-twin" element={<DigitalTwinPage />} />
          <Route path="/federated" element={<FederatedLabPage />} />
          <Route path="/ai-ops" element={<AiOperationsCentrePage />} />
          <Route path="/maintenance" element={<MaintenanceCentrePage />} />
          <Route path="/models" element={<ModelCentrePage />} />
          <Route path="/sources" element={<DataSourceManagerPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </SocketProvider>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <ProtectedRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
