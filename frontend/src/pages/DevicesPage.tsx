import { ShieldOff, Sliders, Smartphone } from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  LoadingState,
  Modal,
  Switch,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient } from '../services/apiClient';
import type { DeviceRecord } from '../types/domain';

export function DevicesPage() {
  const { devices, isLoadingData, accessToken, refreshBackendState } = useAppState();
  const { addToast } = useToast();
  const [editingDevice, setEditingDevice] = useState<DeviceRecord | null>(null);

  if (isLoadingData) {
    return <LoadingState label="Loading device records..." />;
  }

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
      <div className="flex items-start gap-3 rounded-2xl border border-violet-500/35 bg-violet-500/10 px-4 py-3 text-xs">
        <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-neon)]" />
        <div>
          <span className="font-semibold text-[var(--text-primary)]">
            Future Capability — Website Preparation Only:{' '}
          </span>
          <span className="text-[var(--text-secondary)]">
            This module prepares the database schema and control UI for future Flutter device management. The existing Flutter app is NOT connected and remains untouched.
          </span>
        </div>
      </div>

      {devices.length === 0 ? (
        <EmptyState
          title="No Registered Devices"
          description="Flutter mobile pairing is not connected yet. Device slots will appear here in a future integration phase."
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
                    <span>{device.lastSyncAt ?? 'Never (Not Connected)'}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Remote Task Sync:</span>{' '}
                    <span>{device.allowRemoteTasks ? 'Allowed' : 'Disabled'}</span>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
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
                      onClick={() => revokeDevice(device.id)}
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
        open={Boolean(editingDevice)}
        onClose={() => setEditingDevice(null)}
        title={editingDevice?.deviceName ?? 'Device Settings'}
        subtitle="Future capability settings (no live Flutter sync active)"
      >
        {editingDevice && (
          <div className="space-y-4">
            <Switch
              checked={editingDevice.syncNotifications}
              onChange={(val) => updateDeviceSetting(editingDevice, { syncNotifications: val })}
              label="Sync Notifications (Future)"
              description="Forward provider and task alerts when device pairing is enabled."
            />
            <Switch
              checked={editingDevice.allowRemoteTasks}
              onChange={(val) => updateDeviceSetting(editingDevice, { allowRemoteTasks: val })}
              label="Allow Remote Task Sync (Future)"
              description="Permit authorized mobile client to view non-secret task lists."
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
