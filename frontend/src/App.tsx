import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBanner, LoadingState } from './components/ui';
import { AppStateProvider } from './contexts/AppStateContext';
import { useAppState } from './contexts/appStateStore';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppShell } from './layouts/AppShell';
import { AuthPage } from './pages/AuthPage';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const ChatPage = lazy(() => import('./pages/ChatPage').then((m) => ({ default: m.ChatPage })));
const ProvidersPage = lazy(() =>
  import('./pages/ProvidersPage').then((m) => ({ default: m.ProvidersPage })),
);
const PlaygroundPage = lazy(() =>
  import('./pages/PlaygroundPage').then((m) => ({ default: m.PlaygroundPage })),
);
const ModelsPage = lazy(() =>
  import('./pages/ModelsPage').then((m) => ({ default: m.ModelsPage })),
);
const AiConfigPage = lazy(() =>
  import('./pages/AiConfigPage').then((m) => ({ default: m.AiConfigPage })),
);
const TasksPage = lazy(() => import('./pages/TasksPage').then((m) => ({ default: m.TasksPage })));
const AutomationsPage = lazy(() =>
  import('./pages/AutomationsPage').then((m) => ({ default: m.AutomationsPage })),
);
const ExcelPage = lazy(() => import('./pages/ExcelPage').then((m) => ({ default: m.ExcelPage })));
const FileAnalysisPage = lazy(() =>
  import('./pages/FileAnalysisPage').then((m) => ({ default: m.FileAnalysisPage })),
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
);
const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
const SecurityPage = lazy(() =>
  import('./pages/SecurityPage').then((m) => ({ default: m.SecurityPage })),
);
const DevicesPage = lazy(() =>
  import('./pages/DevicesPage').then((m) => ({ default: m.DevicesPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const SubscriptionPage = lazy(() =>
  import('./pages/SubscriptionPage').then((m) => ({ default: m.SubscriptionPage })),
);
const MemoryPage = lazy(() =>
  import('./pages/MemoryPage').then((m) => ({ default: m.MemoryPage })),
);
const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminUsersPage = lazy(() =>
  import('./pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })),
);
const AdminSubscriptionsPage = lazy(() =>
  import('./pages/admin/AdminSubscriptionsPage').then((m) => ({
    default: m.AdminSubscriptionsPage,
  })),
);
const AdminProvidersPage = lazy(() =>
  import('./pages/admin/AdminProvidersPage').then((m) => ({ default: m.AdminProvidersPage })),
);
const AdminAppControlsPage = lazy(() =>
  import('./pages/admin/AdminAppControlsPage').then((m) => ({ default: m.AdminAppControlsPage })),
);

function RouteSuspense({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LoadingState label="Loading workspace..." />}>{children}</Suspense>;
}

function ProtectedShell({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAppState();
  if (!isAuthenticated) {
    return <Navigate to="/auth" replace />;
  }
  return (
    <AppShell>
      <RouteSuspense>{children}</RouteSuspense>
    </AppShell>
  );
}

function AdminRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, entitlements, backendError } = useAppState();
  if (!isAuthenticated) {
    return <Navigate to="/auth" replace />;
  }
  if (!entitlements) {
    if (backendError) {
      return (
        <AppShell>
          <ErrorBanner title="Permission Verification Failed" message={backendError} />
        </AppShell>
      );
    }
    return (
      <AppShell>
        <LoadingState label="Verifying administrator permissions..." />
      </AppShell>
    );
  }
  if (entitlements.user.role !== 'admin') {
    return (
      <AppShell>
        <ErrorBanner
          title="Administrator Access Required"
          message="Access denied (403): Administrator role is required to access the Admin Control Center."
        />
      </AppShell>
    );
  }
  return (
    <AppShell>
      <RouteSuspense>{children}</RouteSuspense>
    </AppShell>
  );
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
        path="/files"
        element={
          <ProtectedShell>
            <FileAnalysisPage />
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
