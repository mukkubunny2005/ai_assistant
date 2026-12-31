import { CheckCircle2, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorBanner, LoadingState } from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { apiClient } from '../../services/apiClient';

interface SecurityOverview {
  single_super_admin_active: boolean;
  mfa_verified_count: number;
  mfa_enforced_policy: boolean;
  active_admin_sessions: number;
  accepted_consents_total: number;
  permission_catalogue: { agent: string; slug: string; permissions: string[]; min_plan: string }[];
  recent_security_events: { id: string; event_type: string; severity: string; summary: string; created_at: string }[];
}

interface PrivacyCheck {
  all_passed: boolean;
  checks: { check: string; passed: boolean; detail: string }[];
}

export function AdminSecurityPage() {
  const { accessToken } = useAppState();
  const [sec, setSec] = useState<SecurityOverview | null>(null);
  const [privacy, setPrivacy] = useState<PrivacyCheck | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [s, p] = await Promise.all([
        apiClient.get<SecurityOverview>('/admin/security/overview', accessToken),
        apiClient.get<PrivacyCheck>('/admin/security/privacy-check', accessToken),
      ]);
      setSec(s);
      setPrivacy(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load security overview.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Verifying privacy boundaries & security posture..." />;
  if (error) return <ErrorBanner title="Security Overview Error" message={error} />;

  return (
    <div className="animate-fade-in space-y-6">
      <div className="hero-gradient flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-neon)]">
            <ShieldCheck className="h-4 w-4" />
            Security &amp; Permissions
          </div>
          <h2 className="text-xl font-bold">Privacy Boundary Verifier &amp; Permission Catalogue</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Automated checks verifying single-Super-Admin isolation, MFA policy, encrypted secrets, and zero private user content leakage.
          </p>
        </div>
        <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>
          Re-Run Checks
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Card><CardBody className="p-4"><p className="text-xs text-[var(--text-muted)]">Single Super Admin</p><div className="mt-2"><Badge variant={sec?.single_super_admin_active ? 'success' : 'warning'}>{sec?.single_super_admin_active ? 'Active (1/1)' : 'Pending Bootstrap'}</Badge></div></CardBody></Card>
        <Card><CardBody className="p-4"><p className="text-xs text-[var(--text-muted)]">MFA Policy</p><div className="mt-2"><Badge variant={sec?.mfa_enforced_policy ? 'success' : 'warning'}>{sec?.mfa_enforced_policy ? 'Enforced' : 'Dev Mode'}</Badge></div></CardBody></Card>
        <Card><CardBody className="p-4"><p className="text-xs text-[var(--text-muted)]">Verified MFA Factors</p><p className="tabular-nums mt-1 text-2xl font-bold">{sec?.mfa_verified_count ?? 0}</p></CardBody></Card>
        <Card><CardBody className="p-4"><p className="text-xs text-[var(--text-muted)]">Recorded Consents</p><p className="tabular-nums mt-1 text-2xl font-bold">{sec?.accepted_consents_total ?? 0}</p></CardBody></Card>
      </div>

      <Card>
        <CardHeader title="Privacy Boundary Self-Check" subtitle={privacy?.all_passed ? 'All privacy isolation rules passed' : 'Attention required'} />
        <CardBody className="grid gap-3 md:grid-cols-2">
          {(privacy?.checks ?? []).map((c) => (
            <div key={c.check} className="surface-elevated flex items-start gap-3 rounded-xl p-3.5">
              <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${c.passed ? 'text-emerald-400' : 'text-rose-400'}`} />
              <div>
                <p className="text-sm font-semibold">{c.check}</p>
                <p className="text-xs text-[var(--text-muted)]">{c.detail}</p>
              </div>
            </div>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Local Agent Permission Catalogue" subtitle="All mobile agents operate locally with explicit OS prompts" />
        <CardBody className="grid gap-3 md:grid-cols-2">
          {(sec?.permission_catalogue ?? []).map((a) => (
            <div key={a.slug} className="surface-elevated rounded-xl p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold"><Lock className="h-3.5 w-3.5 text-[var(--accent-neon)]" />{a.agent}</span>
                <Badge variant="violet">{a.min_plan}</Badge>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {a.permissions.map((p) => <Badge key={p} variant="default">{p}</Badge>)}
              </div>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
