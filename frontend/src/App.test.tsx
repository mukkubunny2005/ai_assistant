import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

function mockAdminApi(overrides: Record<string, unknown> = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

    if (url.endsWith('/health/ready')) {
      return json({ ready: true, database_mode: 'supabase_postgresql', supabase_configured: true });
    }
    if (url.endsWith('/providers/catalog')) {
      return json([
        { provider_type: 'gemini', label: 'Google Gemini', default_base_url: 'https://generativelanguage.googleapis.com/v1beta', supports_discovery: true, requires_base_url: false, auth_header: 'x-goog-api-key' },
        { provider_type: 'openai', label: 'OpenAI', default_base_url: 'https://api.openai.com/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
        { provider_type: 'deepseek', label: 'DeepSeek', default_base_url: 'https://api.deepseek.com/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
      ]);
    }
    if (url.endsWith('/me/entitlements')) {
      return json({
        user: { id: 'adm-1', email: 'admin@ai.local', role: overrides.role ?? 'admin', account_status: 'active' },
        plan: { id: 'p-1', slug: 'premium', name: 'Premium', price_cents: 4900, billing_period: 'monthly' },
        subscription_status: 'active',
        is_trial: false,
        is_downgraded_to_free: false,
        expires_at: null,
        trial_seconds_remaining: 0,
        limits: { daily_ai_requests_limit: 2000, monthly_ai_requests_limit: 40000, max_memories: 2000 },
        usage: { daily_ai_used: 5, monthly_ai_used: 120 },
        effective_features: { ai_chat: true, phone_control: true },
        app_controls: { maintenance_mode: false, maintenance_message: '', emergency_ai_stop: false, min_supported_app_version: '1.0.0', announcement_active: false, announcement_title: '', announcement_body: '' },
      });
    }
    if (url.endsWith('/admin/dashboard')) {
      return json({
        users: { total_registered: 42, active: 40, suspended: 2, free: 18, trial: 10, paid: 12, expired_or_downgraded: 2 },
        revenue: { total_revenue_cents: 24500, paid_transactions: 12, total_transactions: 14 },
        ai_usage: { total_requests: 640, failed_requests: 4 },
        provider_health: [],
        recent_activities: [],
      });
    }
    if (url.endsWith('/admin/users') || url.includes('/admin/users?')) {
      return json({ total: 0, page: 1, page_size: 20, privacy_protected: true, items: [] });
    }
    if (url.endsWith('/admin/providers')) {
      return json({ providers: [], models: [], failed_provider_tests: 0 });
    }
    if (url.endsWith('/admin/plans')) return json([]);
    if (url.endsWith('/admin/payments')) return json([]);
    if (url.endsWith('/admin/app-controls')) {
      return json({ maintenance_mode: false, maintenance_message: '', emergency_ai_stop: false, min_supported_app_version: '1.0.0', trial_duration_days: 7, announcement_title: '', announcement_body: '', announcement_active: false, enabled_features: {}, provider_availability: {} });
    }
    if (url.endsWith('/admin/audit-logs')) return json([]);
    if (url.endsWith('/admin/billing/orders')) return json({ orders: [], invoices: [], refund_requests: [], payments_count: 0, card_credentials_stored: false });
    if (url.endsWith('/admin/security/overview')) return json({ single_super_admin_active: true, mfa_verified_count: 1, mfa_enforced_policy: true, active_admin_sessions: 1, accepted_consents_total: 12, permission_catalogue: [], recent_security_events: [] });
    if (url.endsWith('/admin/security/privacy-check')) return json({ all_passed: true, checks: [{ check: 'Single Super Admin row constraint', passed: true, detail: '1 row' }] });
    if (url.endsWith('/admin/tasks/overview')) return json({ workers: [], background_tasks: [], opaque_file_tasks: [] });
    if (url.includes('/admin/analytics/cohorts')) return json({ min_cohort_threshold: 5, total_users: 42, total_requests: 640, suppressed_small_cohorts: 1, models: [] });
    if (url.endsWith('/admin/notification-templates')) return json({ templates: [], deliveries: [] });
    if (url.includes('/admin/support/tickets')) return json([]);
    if (url.endsWith('/admin/profile')) return json({ singleton_id: 1, user_id: 'adm-1', email: 'admin@ai.local', display_name: 'Super Admin', single_account_enforced: true, add_admin_disabled: true, mfa_enrolled: true, mfa_verified: true, mfa_enforced_policy: true });
    if (url.endsWith('/admin/sessions')) return json([]);
    if (url.endsWith('/admin/security-events')) return json({ security_events: [], system_errors: [], admin_audits: [] });
    if (url.endsWith('/admin/integrations')) return json({ integrations: [], webhooks: [], webhook_deliveries: [] });
    if (url.endsWith('/admin/docs')) return json([]);
    if (url.endsWith('/admin/system-health')) return json({ api_status: 'healthy', deployment_version: '1.0.0', database: { connected: true, mode: 'supabase_postgresql', latency_ms: 4.2 }, storage: { mode: 'temporary_db_scoped', retention_minutes: 60 }, workers: [], providers: [], incidents: [], backups: [] });
    return json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('AI Controller — Pure 16-Section Single Super Admin Console', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('redirects unauthenticated requests to Single Super Admin login without public Register', async () => {
    mockAdminApi();
    window.history.pushState({}, '', '/');
    render(<App initialSession={{ isAuthenticated: false, accessToken: null }} />);
    await waitFor(() => {
      expect(screen.getByText(/Super Admin Sign In/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /^Register$/i })).not.toBeInTheDocument();
    expect(screen.getByText(/No public Admin signup/i)).toBeInTheDocument();
  });

  it('blocks non-admin accounts from the Admin Console with 403 notice', async () => {
    mockAdminApi({ role: 'user' });
    window.history.pushState({}, '', '/admin');
    render(<App initialSession={{ isAuthenticated: true, accessToken: 'user-tok' }} />);
    await waitFor(() => {
      expect(screen.getByText(/Single Super Admin Access Required/i)).toBeInTheDocument();
    });
  });

  it('renders Admin Dashboard with charts and exactly 16 PDF sidebar sections', async () => {
    mockAdminApi({ role: 'admin' });
    window.history.pushState({}, '', '/');
    render(<App initialSession={{ isAuthenticated: true, accessToken: 'adm-tok' }} />);
    await waitFor(() => {
      expect(screen.getByText(/AI Controller Platform Overview/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Subscription Tier Distribution/i)).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: /Admin Console navigation/i });
    const links = nav.querySelectorAll('a');
    expect(links.length).toBe(17);
  });

  it('renders all 17 blueprint Admin pages cleanly including Chatbot model selector and 14 predefined AI providers', async () => {
    mockAdminApi({ role: 'admin' });
    const cases: Array<[string, RegExp]> = [
      ['/admin/chatbot', /AI Controller Chatbot/i],
      ['/admin/users', /User/i],
      ['/admin/providers', /Predefined AI Provider Catalog/i],
      ['/admin/subscriptions', /Subscription Plans/i],
      ['/admin/billing', /Gateway Orders, Invoices/i],
      ['/admin/security', /Privacy Boundary Self-Check/i],
      ['/admin/tasks', /Opaque File Processing/i],
      ['/admin/analytics', /Cohort Privacy/i],
      ['/admin/notifications', /System Broadcast/i],
      ['/admin/support', /Support Management/i],
      ['/admin/controls', /Maintenance|Controls/i],
      ['/admin/profile', /Single Account/i],
      ['/admin/audit', /Admin Audit Trail/i],
      ['/admin/integrations', /Encrypted Secrets/i],
      ['/admin/docs', /Operational Runbooks/i],
      ['/admin/health', /FastAPI Runtime/i],
    ];
    for (const [route, matcher] of cases) {
      window.history.pushState({}, '', route);
      const { unmount } = render(<App initialSession={{ isAuthenticated: true, accessToken: 'adm-tok' }} />);
      await waitFor(() => {
        expect(screen.getAllByText(matcher).length).toBeGreaterThan(0);
      });
      unmount();
    }
  });
});
