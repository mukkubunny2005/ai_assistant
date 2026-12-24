import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, LoadingState, Select, Switch } from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient } from '../services/apiClient';

export function NotificationsPage() {
  const {
    notifications,
    userSettings,
    setUserSettings,
    isLoadingData,
    accessToken,
    refreshBackendState,
  } = useAppState();
  const { addToast } = useToast();
  const [categoryFilter, setCategoryFilter] = useState('all');

  if (isLoadingData) {
    return <LoadingState label="Loading notifications..." />;
  }

  const filtered = notifications.filter(
    (n) => categoryFilter === 'all' || n.category === categoryFilter,
  );

  const markAllRead = async () => {
    if (!accessToken) return;
    await apiClient.post('/notifications/read-all', {}, accessToken);
    await refreshBackendState();
    addToast({ title: 'All notifications marked as read', type: 'info' });
  };

  const updatePref = async (patch: Partial<typeof userSettings>) => {
    const next = { ...userSettings, ...patch };
    setUserSettings(next);
    if (accessToken) {
      await apiClient.patch(
        '/settings',
        {
          notification_prefs: {
            provider: next.notifyProviderAlerts,
            api_key: next.notifyKeyErrors,
            task: next.notifyTasks,
            security: next.notifySecurity,
          },
        },
        accessToken,
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Select
              aria-label="Filter notifications by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-auto py-1.5 text-xs"
            >
              <option value="all">All Categories</option>
              <option value="provider">AI Provider Alerts</option>
              <option value="api_key">API Key Errors</option>
              <option value="task">Tasks</option>
              <option value="automation">Automations</option>
              <option value="security">Security Alerts</option>
              <option value="system">System</option>
            </Select>
            <Button
              variant="secondary"
              size="sm"
              icon={<CheckCheck className="h-4 w-4" />}
              onClick={markAllRead}
            >
              Mark All Read
            </Button>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No notifications"
              description="No alerts match the selected category filter."
              icon={<Bell className="h-5 w-5" />}
            />
          ) : (
            <div className="space-y-3">
              {filtered.map((n) => (
                <Card key={n.id} className={!n.isRead ? 'border-[var(--border-strong)]' : ''}>
                  <CardBody className="flex flex-wrap items-start justify-between gap-3 py-4 text-xs">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {n.title}
                        </span>
                        <Badge
                          variant={
                            n.severity === 'error'
                              ? 'danger'
                              : n.severity === 'warning'
                                ? 'warning'
                                : n.severity === 'success'
                                  ? 'success'
                                  : 'info'
                          }
                        >
                          {n.category}
                        </Badge>
                        {!n.isRead && <Badge variant="violet">Unread</Badge>}
                      </div>
                      <p className="text-[var(--text-secondary)]">{n.message}</p>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {new Date(n.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        if (!accessToken) return;
                        await apiClient.patch(
                          `/notifications/${n.id}/read?is_read=${String(!n.isRead)}`,
                          {},
                          accessToken,
                        );
                        await refreshBackendState();
                      }}
                    >
                      {n.isRead ? 'Mark Unread' : 'Mark Read'}
                    </Button>
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </div>

        <Card className="h-fit">
          <CardHeader title="Notification Preferences" subtitle="Choose which alerts to surface" />
          <CardBody className="space-y-4">
            <Switch
              checked={userSettings.notifyProviderAlerts}
              onChange={(notifyProviderAlerts) => updatePref({ notifyProviderAlerts })}
              label="Provider Status Alerts"
              description="Outages, rate limits, and failures"
            />
            <Switch
              checked={userSettings.notifyKeyErrors}
              onChange={(notifyKeyErrors) => updatePref({ notifyKeyErrors })}
              label="API Key Errors"
              description="Validation and quota warnings"
            />
            <Switch
              checked={userSettings.notifyTasks}
              onChange={(notifyTasks) => updatePref({ notifyTasks })}
              label="Task & Automation Notices"
              description="Due dates and rule completions"
            />
            <Switch
              checked={userSettings.notifySecurity}
              onChange={(notifySecurity) => updatePref({ notifySecurity })}
              label="Security Alerts"
              description="Logins, session revocations, MFA changes"
            />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
