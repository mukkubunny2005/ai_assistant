import { KeyRound, Lock, RefreshCw, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorBanner, Input, LoadingState } from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient } from '../../services/apiClient';

interface AdminProfileResp {
  singleton_id: number;
  user_id: string;
  email: string;
  display_name: string;
  single_account_enforced: boolean;
  add_admin_disabled: boolean;
  mfa_enrolled: boolean;
  mfa_verified: boolean;
  mfa_enforced_policy: boolean;
}

interface AdminSessionRow { id: string; ip_address: string | null; user_agent: string | null; mfa_verified: boolean; last_seen_at: string; }

export function AdminProfilePage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();
  const [profile, setProfile] = useState<AdminProfileResp | null>(null);
  const [sessions, setSessions] = useState<AdminSessionRow[]>([]);
  const [displayName, setDisplayName] = useState('');
  const [enrollUri, setEnrollUri] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [totpCode, setTotpCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [p, s] = await Promise.all([
        apiClient.get<AdminProfileResp>('/admin/profile', accessToken),
        apiClient.get<AdminSessionRow[]>('/admin/sessions', accessToken),
      ]);
      setProfile(p);
      setDisplayName(p.display_name);
      setSessions(s);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin profile.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { load(); }, [load]);

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !displayName.trim()) return;
    await apiClient.patch('/admin/profile', { display_name: displayName.trim() }, accessToken);
    addToast({ title: 'Super Admin profile updated', type: 'success' });
    load();
  };

  const handleEnrollMfa = async () => {
    if (!accessToken) return;
    const res = await apiClient.post<{ otpauth_uri: string; backup_codes_once: string[] }>('/admin/mfa/enroll', {}, accessToken);
    setEnrollUri(res.otpauth_uri);
    setBackupCodes(res.backup_codes_once);
    addToast({ title: 'TOTP secret generated — scan & verify below', type: 'info' });
  };

  const handleVerifyMfa = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !/^\d{6}$/.test(totpCode.trim())) return;
    try {
      await apiClient.post('/admin/mfa/verify', { code: totpCode.trim() }, accessToken);
      setTotpCode('');
      setEnrollUri(null);
      addToast({ title: 'MFA verified successfully', type: 'success' });
      load();
    } catch (err) {
      addToast({ title: err instanceof Error ? err.message : 'Invalid code', type: 'error' });
    }
  };

  if (loading) return <LoadingState label="Loading Super Admin profile..." />;
  if (error) return <ErrorBanner title="Admin Profile Error" message={error} />;

  return (
    <div className="animate-fade-in space-y-6">
      <div className="hero-gradient flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-neon)]"><UserCheck className="h-4 w-4" />Admin Profile (Single Account)</div>
          <h2 className="text-xl font-bold">{profile?.display_name} · {profile?.email}</h2>
          <p className="text-xs text-[var(--text-secondary)]">Singleton ID #{profile?.singleton_id} — Public Admin registration &amp; Add Admin are permanently disabled.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success"><Lock className="mr-1 h-3 w-3" />1 / 1 Super Admin</Badge>
          <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>Refresh</Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Super Admin Identity" subtitle="Exactly one bootstrapped account allowed" />
          <CardBody>
            <form onSubmit={handleSaveName} className="space-y-4">
              <Input id="adm-email" label="Admin Email" value={profile?.email ?? ''} disabled />
              <Input id="adm-name" label="Display Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              <Button type="submit">Update Profile</Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="TOTP Multi-Factor Authentication (MFA)" subtitle={profile?.mfa_verified ? 'Verified authenticator active' : 'Enroll authenticator app to protect Admin APIs'} />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge variant={profile?.mfa_verified ? 'success' : 'warning'}>{profile?.mfa_verified ? 'MFA Verified' : 'MFA Pending'}</Badge>
              <Badge variant={profile?.mfa_enforced_policy ? 'success' : 'default'}>{profile?.mfa_enforced_policy ? 'Enforced Policy' : 'Optional in Dev'}</Badge>
            </div>
            <Button variant="secondary" icon={<KeyRound className="h-4 w-4" />} onClick={handleEnrollMfa}>
              {profile?.mfa_enrolled ? 'Rotate TOTP Secret' : 'Enroll Authenticator (TOTP)'}
            </Button>
            {enrollUri && (
              <div className="surface-elevated space-y-2 rounded-xl p-3 text-xs">
                <p className="font-semibold text-[var(--accent-neon)]">Add URI to Authenticator App (shown once):</p>
                <p className="break-all font-mono text-[11px]">{enrollUri}</p>
                <p className="font-semibold pt-2">One-Time Backup Codes:</p>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                  {backupCodes.map((c) => <span key={c} className="rounded bg-[var(--bg-canvas)] px-2 py-1">{c}</span>)}
                </div>
              </div>
            )}
            <form onSubmit={handleVerifyMfa} className="flex items-end gap-2">
              <div className="flex-1">
                <Input id="totp-verify" label="6-Digit Code" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="123456" maxLength={6} />
              </div>
              <Button type="submit" icon={<ShieldCheck className="h-4 w-4" />}>Verify</Button>
            </form>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Active Admin Sessions" subtitle="Revoke unrecognized sessions immediately" />
        <CardBody className="space-y-2">
          {sessions.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">No tracked admin sessions recorded yet.</p>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="surface-elevated flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 text-xs">
                <div>
                  <p className="font-semibold">{s.user_agent || 'Admin Browser Session'}</p>
                  <p className="text-[var(--text-muted)]">IP: {s.ip_address ?? 'unknown'} · Last seen: {new Date(s.last_seen_at).toLocaleString()}</p>
                </div>
                <Button size="sm" variant="secondary" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={async () => { if (!accessToken) return; await apiClient.del(`/admin/sessions/${s.id}`, accessToken); load(); }}>Revoke</Button>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
}
