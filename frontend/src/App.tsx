import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBanner, LoadingState } from './components/ui';
import { AppStateProvider } from './contexts/AppStateContext';
import { useAppState } from './contexts/appStateStore';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppShell } from './layouts/AppShell';
import { AdminAppControlsPage } from './pages/admin/AdminAppControlsPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminProvidersPage } from './pages/admin/AdminProvidersPage';
import { AdminSubscriptionsPage } from './pages/admin/AdminSubscriptionsPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AiConfigPage } from './pages/AiConfigPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AuthPage } from './pages/AuthPage';
import { AutomationsPage } from './pages/AutomationsPage';
import { ChatPage } from './pages/ChatPage';
import { DashboardPage } from './pages/DashboardPage';
import { DevicesPage } from './pages/DevicesPage';
import { ExcelPage } from './pages/ExcelPage';
import { MemoryPage } from './pages/MemoryPage';
import { ModelsPage } from './pages/ModelsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PlaygroundPage } from './pages/PlaygroundPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ProvidersPage } from './pages/ProvidersPage';
import { SecurityPage } from './pages/SecurityPage';
import { SettingsPage } from './pages/SettingsPage';
import { SubscriptionPage } from './pages/SubscriptionPage';
import { TasksPage } from './pages/TasksPage';

function ProtectedShell({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAppState();
  if (!isAuthenticated) {
    return <Navigate to="/auth" replace />;
  }
  return <AppShell>{children}</AppShell>;
}

function AdminRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, entitlements, isLoadingData } = useAppState();
  if (!isAuthenticated) {
    return <Navigate to="/auth" replace />;
  }
  if (!entitlements && isLoadingData) {
    return (
      <AppShell>
        <LoadingState label="Verifying administrator permissions..." />
      </AppShell>
    );
  }
  if (entitlements && entitlements.user.role !== 'admin') {
    return (
      <AppShell>
        <ErrorBanner
          title="Administrator Access Required"
          message="Access denied (403): Administrator role is required to access the Admin Control Center."
        />
      </AppShell>
    );
  }
  return <AppShell>{children}</AppShell>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/auth" element={<AuthPage />} />
      <Route
        path="/"
        element={
          <ProtectedShell>
            <DashboardPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/chat"
        element={
          <ProtectedShell>
            <ChatPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/providers"
        element={
          <ProtectedShell>
            <ProvidersPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/playground"
        element={
          <ProtectedShell>
            <PlaygroundPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/models"
        element={
          <ProtectedShell>
            <ModelsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/ai-config"
        element={
          <ProtectedShell>
            <AiConfigPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/tasks"
        element={
          <ProtectedShell>
            <TasksPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/automations"
        element={
          <ProtectedShell>
            <AutomationsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/excel"
        element={
          <ProtectedShell>
            <ExcelPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/analytics"
        element={
          <ProtectedShell>
            <AnalyticsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/notifications"
        element={
          <ProtectedShell>
            <NotificationsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/privacy"
        element={
          <ProtectedShell>
            <PrivacyPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/security"
        element={
          <ProtectedShell>
            <SecurityPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/devices"
        element={
          <ProtectedShell>
            <DevicesPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedShell>
            <SettingsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/subscription"
        element={
          <ProtectedShell>
            <SubscriptionPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/memory"
        element={
          <ProtectedShell>
            <MemoryPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/admin"
        element={
          <AdminRoute>
            <AdminDashboardPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/users"
        element={
          <AdminRoute>
            <AdminUsersPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/subscriptions"
        element={
          <AdminRoute>
            <AdminSubscriptionsPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/providers"
        element={
          <AdminRoute>
            <AdminProvidersPage />
          </AdminRoute>
        }
      />
      <Route
        path="/admin/controls"
        element={
          <AdminRoute>
            <AdminAppControlsPage />
          </AdminRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

interface AppProps {
  initialSession?: {
    isAuthenticated: boolean;
    accessToken: string | null;
  };
}

export function App({ initialSession }: AppProps) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AppStateProvider initialSession={initialSession}>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AppStateProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
