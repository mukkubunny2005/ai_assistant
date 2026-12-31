import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBanner, LoadingState } from './components/ui';
import { AppStateProvider } from './contexts/AppStateContext';
import { useAppState } from './contexts/appStateStore';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppShell } from './layouts/AppShell';
import { AuthPage } from './pages/AuthPage';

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
const AdminBillingPage = lazy(() =>
  import('./pages/admin/AdminBillingPage').then((m) => ({ default: m.AdminBillingPage })),
);
const AdminSecurityPage = lazy(() =>
  import('./pages/admin/AdminSecurityPage').then((m) => ({ default: m.AdminSecurityPage })),
);
const AdminTasksPage = lazy(() =>
  import('./pages/admin/AdminTasksPage').then((m) => ({ default: m.AdminTasksPage })),
);
const AdminAnalyticsPage = lazy(() =>
  import('./pages/admin/AdminAnalyticsPage').then((m) => ({ default: m.AdminAnalyticsPage })),
);
const AdminNotificationsPage = lazy(() =>
  import('./pages/admin/AdminNotificationsPage').then((m) => ({
    default: m.AdminNotificationsPage,
  })),
);
const AdminSupportPage = lazy(() =>
  import('./pages/admin/AdminSupportPage').then((m) => ({ default: m.AdminSupportPage })),
);
const AdminProfilePage = lazy(() =>
  import('./pages/admin/AdminProfilePage').then((m) => ({ default: m.AdminProfilePage })),
);
const AdminAuditPage = lazy(() =>
  import('./pages/admin/AdminAuditPage').then((m) => ({ default: m.AdminAuditPage })),
);
const AdminIntegrationsPage = lazy(() =>
  import('./pages/admin/AdminIntegrationsPage').then((m) => ({
    default: m.AdminIntegrationsPage,
  })),
);
const AdminDocsPage = lazy(() =>
  import('./pages/admin/AdminDocsPage').then((m) => ({ default: m.AdminDocsPage })),
);
const AdminHealthPage = lazy(() =>
  import('./pages/admin/AdminHealthPage').then((m) => ({ default: m.AdminHealthPage })),
);
const AdminChatbotPage = lazy(() =>
  import('./pages/admin/AdminChatbotPage').then((m) => ({ default: m.AdminChatbotPage })),
);

function RouteSuspense({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LoadingState label="Loading Super Admin console..." />}>{children}</Suspense>;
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
        <LoadingState label="Verifying Super Admin permissions & MFA policy..." />
      </AppShell>
    );
  }
  if (entitlements.user.role !== 'admin') {
    return (
      <AppShell>
        <ErrorBanner
          title="Single Super Admin Access Required"
          message="Access denied (403): This console is strictly for the single Super Admin account. Personal AI chats, files, and device agents are available in the AI Controller Flutter mobile app."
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
      <Route path="/" element={<Navigate to="/admin" replace />} />
      <Route path="/admin" element={<AdminRoute><AdminDashboardPage /></AdminRoute>} />
      <Route path="/admin/chatbot" element={<AdminRoute><AdminChatbotPage /></AdminRoute>} />
      <Route path="/admin/users" element={<AdminRoute><AdminUsersPage /></AdminRoute>} />
      <Route path="/admin/providers" element={<AdminRoute><AdminProvidersPage /></AdminRoute>} />
      <Route path="/admin/ai-engine" element={<AdminRoute><AdminProvidersPage /></AdminRoute>} />
      <Route path="/admin/subscriptions" element={<AdminRoute><AdminSubscriptionsPage /></AdminRoute>} />
      <Route path="/admin/billing" element={<AdminRoute><AdminBillingPage /></AdminRoute>} />
      <Route path="/admin/security" element={<AdminRoute><AdminSecurityPage /></AdminRoute>} />
      <Route path="/admin/tasks" element={<AdminRoute><AdminTasksPage /></AdminRoute>} />
      <Route path="/admin/analytics" element={<AdminRoute><AdminAnalyticsPage /></AdminRoute>} />
      <Route path="/admin/notifications" element={<AdminRoute><AdminNotificationsPage /></AdminRoute>} />
      <Route path="/admin/support" element={<AdminRoute><AdminSupportPage /></AdminRoute>} />
      <Route path="/admin/controls" element={<AdminRoute><AdminAppControlsPage /></AdminRoute>} />
      <Route path="/admin/settings" element={<AdminRoute><AdminAppControlsPage /></AdminRoute>} />
      <Route path="/admin/profile" element={<AdminRoute><AdminProfilePage /></AdminRoute>} />
      <Route path="/admin/audit" element={<AdminRoute><AdminAuditPage /></AdminRoute>} />
      <Route path="/admin/integrations" element={<AdminRoute><AdminIntegrationsPage /></AdminRoute>} />
      <Route path="/admin/docs" element={<AdminRoute><AdminDocsPage /></AdminRoute>} />
      <Route path="/admin/health" element={<AdminRoute><AdminHealthPage /></AdminRoute>} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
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
