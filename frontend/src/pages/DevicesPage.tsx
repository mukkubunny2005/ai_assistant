import { Plus, RefreshCw, ShieldOff, Sliders, Smartphone } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  Switch,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient } from '../services/apiClient';
import type { DeviceRecord } from '../types/domain';

interface SyncPreview {
  device_id: string;
  synced_at: string;
  plan_slug: string;
  subscription_status: string;
  allowed_models: Array<{ id: string; display_name: string; model_identifier: string }>;
}

export function DevicesPage() {
  const { devices, isLoadingData, accessToken, refreshBackendState } = useAppState();
  const { addToast } = useToast();
  const [editingDevice, setEditingDevice] = useState<DeviceRecord | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [deviceName, setDeviceName] = useState('');
  const [platform, setPlatform] = useState('android');
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [syncResult, setSyncResult] = useState<SyncPreview | null>(null);

  if (isLoadingData) {
    return <LoadingState label="Loading device records..." />;
  }

  const registerDevice = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !deviceName.trim()) return;
    await apiClient.post(
      '/devices/register',
      {
        device_name: deviceName.trim(),
        device_type: 'mobile',
        platform,
        app_version: appVersion.trim() || '1.0.0',
      },
      accessToken,
    );
    setDeviceName('');
    setRegisterOpen(false);
    await refreshBackendState();
    addToast({ title: 'Mobile device slot registered', type: 'success' });
  };

  const syncDevice = async (id: string) => {
    if (!accessToken) return;
    const res = await apiClient.post<SyncPreview>(`/devices/${id}/sync`, {}, accessToken);
    setSyncResult(res);
    await refreshBackendState();
    addToast({ title: 'Device entitlements & AI config synced', type: 'success' });
  };

  const revokeDevice = async (id: string) => {
    if (!accessToken) return;
    await apiClient.post(`/devices/${id}/revoke`, {}, accessToken);
    await refreshBackendState();
    addToast({ title: 'Device authorization revoked', type: 'warning' });
  };

  const updateDeviceSetting = async (device: DeviceRecord, patch: Partial<DeviceRecord>) => {
    if (!accessToken) return;
    const updated = { ...device, ...patch };
    setEditingDevice(updated);
    await apiClient.patch(
      `/devices/${device.id}`,
      {
        device_settings: {
          syncNotifications: updated.syncNotifications,
          allowRemoteTasks: updated.allowRemoteTasks,
        },
      },
      accessToken,
    );
    await refreshBackendState();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-500/35 bg-violet-500/10 px-4 py-3 text-xs">
        <div className="flex items-start gap-3">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-neon)]" />
          <div>
            <span className="font-semibold text-[var(--text-primary)]">
              Flutter Mobile Integration Preparation:{' '}
            </span>
            <span className="text-[var(--text-secondary)]">
              Prepares device registration, entitlement sync, and allowed model configuration APIs while keeping Android device-control execution strictly local inside the mobile client.
            </span>
          </div>
        </div>
        <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setRegisterOpen(true)}>
          Register Device Slot
        </Button>
      </div>

      {syncResult && (
        <Card>
          <CardHeader
            title="Latest Mobile Sync Snapshot"
            subtitle={`Synced at ${new Date(syncResult.synced_at).toLocaleString()} · Plan: ${syncResult.plan_slug} (${syncResult.subscription_status})`}
            action={<Badge variant="success">{syncResult.allowed_models.length} Allowed Models</Badge>}
          />
          <CardBody className="flex flex-wrap gap-2 text-xs">
            {syncResult.allowed_models.map((m) => (
              <Badge key={m.id} variant="violet">
                {m.display_name} ({m.model_identifier})
              </Badge>
            ))}
          </CardBody>
        </Card>
      )}

      {devices.length === 0 ? (
        <EmptyState
          title="No Registered Devices"
          description="Register a prepared mobile device slot or connect your Flutter client via /api/v1/devices/register."
          icon={<Smartphone className="h-5 w-5" />}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {devices.map((device) => (
            <Card key={device.id}>
              <CardHeader
                title={device.deviceName}
                subtitle={`${device.deviceType} · ${device.platform}`}
                icon={<Smartphone className="h-4 w-4" />}
                action={
                  <Badge
                    variant={
                      device.status === 'authorized'
                        ? 'success'
                        : device.status === 'revoked'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {device.status}
                  </Badge>
                }
              />
              <CardBody className="space-y-3 text-xs">
                <div className="space-y-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3">
                  <div>
                    <span className="text-[var(--text-muted)]">Last Synchronization:</span>{' '}
                    <span>{device.lastSyncAt ? new Date(device.lastSyncAt).toLocaleString() : 'Never'}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Remote Task Sync:</span>{' '}
                    <span>{device.allowRemoteTasks ? 'Allowed' : 'Disabled'}</span>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  {device.status !== 'revoked' && (
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<RefreshCw className="h-3.5 w-3.5" />}
                      onClick={() => void syncDevice(device.id)}
                    >
                      Sync Config
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Sliders className="h-3.5 w-3.5" />}
                    onClick={() => setEditingDevice(device)}
                  >
                    Device Settings
                  </Button>
                  {device.status !== 'revoked' && (
                    <Button
                      size="sm"
                      variant="danger"
                      icon={<ShieldOff className="h-3.5 w-3.5" />}
                      onClick={() => void revokeDevice(device.id)}
                    >
                      Revoke Device
                    </Button>
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        title="Register Mobile Device Slot"
        subtitle="Prepares secure authentication & entitlement sync for Flutter mobile"
      >
        <form onSubmit={registerDevice} className="space-y-4">
          <Input
            label="Device Name"
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            placeholder="e.g., Pixel 9 Pro"
          />
          <Input
            label="Platform"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            placeholder="android / ios"
          />
          <Input
            label="App Version"
            value={appVersion}
            onChange={(e) => setAppVersion(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRegisterOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!deviceName.trim()}>
              Register Slot
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editingDevice)}
        onClose={() => setEditingDevice(null)}
        title={editingDevice?.deviceName ?? 'Device Settings'}
        subtitle="Local mobile execution policy & notification sync preferences"
      >
        {editingDevice && (
          <div className="space-y-4">
            <Switch
              checked={editingDevice.syncNotifications}
              onChange={(syncNotifications) => updateDeviceSetting(editingDevice, { syncNotifications })}
              label="Sync Notifications"
              description="Push AI Engine and security alerts to mobile client"
            />
            <Switch
              checked={editingDevice.allowRemoteTasks}
              onChange={(allowRemoteTasks) => updateDeviceSetting(editingDevice, { allowRemoteTasks })}
              label="Allow Task Sync"
              description="Synchronize task lists (device actions stay inside the mobile app)"
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
