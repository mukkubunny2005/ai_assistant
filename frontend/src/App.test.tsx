import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

function mockApiFetch(overrides: Record<string, unknown> = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const jsonResponse = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (url.endsWith('/health/ready')) {
      return jsonResponse({ ready: true, database_mode: 'supabase_postgresql', supabase_configured: true });
    }
    if (url.endsWith('/providers/catalog')) return jsonResponse(overrides.catalog ?? []);
    if (url.endsWith('/providers')) return jsonResponse(overrides.providers ?? []);
    if (url.endsWith('/credentials')) return jsonResponse(overrides.credentials ?? []);
    if (url.endsWith('/models')) return jsonResponse(overrides.models ?? []);
    if (url.includes('/conversations/') && url.endsWith('/messages')) {
      return jsonResponse(overrides.conversationMessages ?? []);
    }
    if (url.endsWith('/conversations')) return jsonResponse(overrides.conversations ?? []);
    if (url.endsWith('/tasks')) return jsonResponse(overrides.tasks ?? []);
    if (url.endsWith('/notifications')) return jsonResponse(overrides.notifications ?? []);
    if (url.endsWith('/playground/sessions')) return jsonResponse(overrides.playgroundSessions ?? []);
    if (url.endsWith('/playground/logs')) return jsonResponse(overrides.testLogs ?? []);
    if (url.endsWith('/automations')) return jsonResponse(overrides.automations ?? []);
    if (url.endsWith('/devices')) return jsonResponse(overrides.devices ?? { devices: [] });
    if (url.endsWith('/files')) return jsonResponse(overrides.files ?? []);
    if (url.endsWith('/settings')) {
      return jsonResponse({
        profile: { email: 'user@real.test', full_name: 'Real User', timezone: 'UTC', language: 'en-US' },
        settings: overrides.settings ?? {
          ai_enabled: true,
          language: 'en-US',
          default_provider_id: null,
          default_credential_id: null,
          default_model_id: null,
          fallback_provider_id: null,
          fallback_credential_id: null,
          fallback_model_id: null,
          system_instructions: 'Be helpful.',
          temperature: 0.4,
          max_output_tokens: 2048,
          context_turns: 12,
          stream_responses: true,
          markdown_formatting: true,
          concise_mode: false,
          chat_retention_days: 90,
          finished_task_retention_days: 30,
          notification_prefs: { provider: true, api_key: true, task: true, security: true },
          sync_prefs: { enabled: false },
        },
      });
    }
    if (url.endsWith('/security/overview')) return jsonResponse({ audit_logs: [] });
    if (url.endsWith('/privacy/consents')) return jsonResponse([]);
    if (url.endsWith('/me/entitlements')) {
      return jsonResponse(
        overrides.entitlements ?? {
          user: {
            id: 'u-1',
            email: 'user@real.test',
            role: overrides.role ?? 'user',
            account_status: 'active',
          },
          plan: {
            id: 'plan-pro',
            slug: 'pro',
            name: 'Pro',
            price_cents: 1900,
            billing_period: 'monthly',
          },
          subscription_status: 'trial',
          is_trial: true,
          is_downgraded_to_free: false,
          expires_at: null,
          trial_seconds_remaining: 604800,
          limits: {
            daily_ai_requests_limit: 150,
            monthly_ai_requests_limit: 3000,
            max_memories: 250,
          },
          usage: { daily_ai_used: 2, monthly_ai_used: 10 },
          effective_features: {
            ai_chat: true,
            personal_memory: true,
            excel_export: true,
          },
          app_controls: {
            maintenance_mode: false,
            maintenance_message: '',
            emergency_ai_stop: false,
            min_supported_app_version: '1.0.0',
            announcement_active: false,
            announcement_title: '',
            announcement_body: '',
          },
        },
      );
    }
    if (url.endsWith('/me/subscription')) {
      return jsonResponse({
        plan: { id: 'plan-pro', slug: 'pro', name: 'Pro', price_cents: 1900, billing_period: 'monthly' },
        subscription_status: 'trial',
        is_trial: true,
        is_downgraded_to_free: false,
        expires_at: null,
        trial_seconds_remaining: 604800,
        limits: { daily_ai_requests_limit: 150, monthly_ai_requests_limit: 3000, max_memories: 250 },
        usage: { daily_ai_used: 2, monthly_ai_used: 10 },
        effective_features: { ai_chat: true, personal_memory: true },
        available_plans: [
          {
            id: 'plan-free',
            slug: 'free',
            name: 'Free',
            description: 'Permanent free tier',
            price_cents: 0,
            currency: 'USD',
            billing_period: 'monthly',
            daily_ai_requests_limit: 20,
            monthly_ai_requests_limit: 300,
            max_memories: 25,
            feature_permissions: { ai_chat: true },
          },
        ],
        subscription_history: [],
        payment_history: [],
      });
    }
    if (url.endsWith('/memory')) return jsonResponse([]);
    if (url.endsWith('/admin/dashboard')) {
      return jsonResponse({
        users: {
          total_registered: 4,
          active: 4,
          suspended: 0,
          free: 1,
          trial: 2,
          paid: 1,
          expired_or_downgraded: 0,
        },
        revenue: { total_revenue_cents: 1900, paid_transactions: 1, total_transactions: 1 },
        ai_usage: { total_requests: 12, failed_requests: 0 },
        provider_health: [],
        recent_activities: [],
      });
    }
    if (url.includes('/admin/users?')) {
      return jsonResponse({ total: 0, page: 1, page_size: 20, privacy_protected: true, items: [] });
    }
    if (url.endsWith('/admin/plans')) return jsonResponse([]);
    if (url.endsWith('/admin/payments')) return jsonResponse([]);
    if (url.endsWith('/admin/providers')) {
      return jsonResponse({ providers: [], models: [], failed_provider_tests: 0 });
    }
    if (url.endsWith('/admin/app-controls')) {
      return jsonResponse({
        maintenance_mode: false,
        maintenance_message: '',
        emergency_ai_stop: false,
        min_supported_app_version: '1.0.0',
        trial_duration_days: 7,
        announcement_title: '',
        announcement_body: '',
        announcement_active: false,
        enabled_features: { ai_chat: true },
        provider_availability: { openai: true },
      });
    }
    if (url.includes('/admin/command-center')) {
      return jsonResponse({
        range: '30d',
        generated_at: '2026-12-18T10:00:00Z',
        system_health: {
          frontend_status: 'connected',
          backend_status: 'connected',
          database_ready: true,
          database_mode: 'supabase_postgresql',
          supabase_configured: true,
          auth_service_configured: true,
          db_latency_ms: 4.2,
          server_uptime_seconds: 120,
          api_error_rate_pct: 0,
        },
        user_stats: {
          total_registered: 10,
          active: 9,
          inactive_or_suspended: 1,
          new_today: 2,
          new_in_range: 5,
          growth_pct: 25,
        },
        subscription_stats: {
          free: 5,
          trial: 3,
          paid: 2,
          expired: 1,
          cancelled: 0,
          renewals: 2,
          conversion_rate_pct: 40,
          plan_distribution: [{ plan: 'Free', users: 5 }],
          expiring_soon: [],
        },
        ai_stats: {
          ai_enabled: true,
          current_provider: 'Global Gemini',
          current_model: 'gemini-2.5-flash',
          default_model: 'Gemini 2.5 Flash',
          total_requests: 50,
          requests_today: 6,
          requests_in_range: 50,
          successful_requests: 49,
          failed_requests: 1,
          error_rate_pct: 2,
          avg_latency_ms: 410,
          last_successful_at: '2026-12-18T10:00:00Z',
          provider_breakdown: [{ label: 'Global Gemini', requests: 50, errors: 1 }],
        },
        device_stats: {
          total_devices: 3,
          online_devices: 2,
          offline_devices: 1,
          authorized_installations: 3,
          min_supported_version: '1.0.0',
          last_sync_at: '2026-12-18T09:55:00Z',
        },
        task_and_chat_stats: {
          total_conversations: 14,
          active_conversations: 6,
          total_tasks: 8,
          pending_tasks: 3,
          completed_tasks: 5,
          cancelled_tasks: 0,
        },
        revenue_stats: {
          total_revenue_cents: 6800,
          revenue_today_cents: 1900,
          revenue_month_cents: 6800,
          revenue_year_cents: 6800,
          successful_transactions: 2,
          failed_transactions: 0,
          pending_transactions: 0,
          refunded_transactions: 0,
          recent_payments: [],
        },
        charts: {
          labels: ['Dec 16', 'Dec 17', 'Dec 18'],
          user_growth: [1, 2, 2],
          ai_requests: [12, 18, 20],
          revenue_cents: [0, 4900, 1900],
        },
        providers_monitoring: [
          {
            id: 'p-adm-1',
            display_name: 'Global Gemini',
            provider_type: 'gemini',
            connection_status: 'connected',
            is_enabled: true,
            is_default: true,
            is_global_admin_managed: true,
            configured_models_count: 2,
            has_api_key: true,
            request_count: 50,
            error_count: 1,
            last_tested_at: '2026-12-18T09:50:00Z',
            last_error_summary: null,
          },
        ],
        models_monitoring: {
          total_models: 2,
          enabled_models: 2,
          disabled_models: 0,
          default_model: 'gemini-2.5-flash',
          items: [],
        },
        security_alerts: {
          failed_logins: 0,
          provider_disconnections: 0,
          api_errors: 1,
          database_errors: 0,
          subscription_expiry_alerts: 0,
          recent_events: [],
        },
        activity_timeline: [],
        app_controls: {
          maintenance_mode: false,
          maintenance_message: '',
          emergency_ai_stop: false,
          min_supported_app_version: '1.0.0',
          trial_duration_days: 7,
          announcement_active: false,
          announcement_title: '',
          announcement_body: '',
          enabled_features: { ai_chat: true },
          provider_availability: { gemini: true },
        },
      });
    }
    if (url.endsWith('/admin/audit-logs')) return jsonResponse([]);
    if (url.endsWith('/dashboard/summary')) {
      return jsonResponse(
        overrides.dashboardSummary ?? {
          ai_enabled: true,
          default_provider_id: null,
          default_model_id: null,
          providers_total: 0,
          providers_enabled: 0,
          models_total: 0,
          models_enabled: 0,
          conversations_count: 0,
          messages_count: 0,
          pending_tasks: 0,
          completed_tasks: 0,
          finished_tasks: 0,
          api_usage: {
            daily_requests: 0,
            daily_limit: 150,
            monthly_requests: 0,
            monthly_limit: 3000,
            total_requests: 0,
          },
          provider_statuses: [],
          recent_tests: [],
          recent_activity: [],
        },
      );
    }
    if (url.endsWith('/analytics/overview')) {
      return jsonResponse({
        conversations_count: 0,
        messages_count: 0,
        provider_reported_messages: 0,
        average_chat_latency_ms: null,
        test_history_count: 0,
        error_history_count: 0,
      });
    }
    return jsonResponse({});
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('AI Controller – Web Control Center (Real Data Mode)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('redirects unauthenticated requests to /auth with no fake preview bypass', () => {
    window.history.pushState({}, '', '/');
    render(<App />);
    expect(screen.getByText(/Sign in to Control Center/i)).toBeInTheDocument();
    expect(screen.queryByText(/Skip to Preview/i)).not.toBeInTheDocument();
  });

  it('renders empty state cleanly with zero demo data when backend returns empty records', async () => {
    mockApiFetch();
    window.history.pushState({}, '', '/');
    render(<App initialSession={{ isAuthenticated: true, accessToken: 'test-jwt' }} />);

    await waitFor(() => {
      expect(screen.getByText(/No AI Providers Configured/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Phase 1 Local Preview Mode/i)).not.toBeInTheDocument();
  });

  it('hydrates real backend providers and masked credentials without storing keys in localStorage', async () => {
    mockApiFetch({
      providers: [
        {
          id: 'p-live-1',
          provider_type: 'gemini',
          display_name: 'Production Gemini',
          is_enabled: true,
          is_default: true,
          is_fallback: false,
          connection_status: 'connected',
          last_tested_at: '2026-12-16T10:00:00Z',
          last_error_summary: null,
          supports_model_discovery: true,
        },
      ],
      credentials: [
        {
          id: 'c-1',
          provider_id: 'p-live-1',
          label: 'Live Key',
          key_prefix: 'AIza',
          key_last4: '1234',
          is_enabled: true,
          validation_status: 'valid',
          last_validated_at: '2026-12-16T10:00:00Z',
        },
      ],
    });

    window.history.pushState({}, '', '/providers');
    render(<App initialSession={{ isAuthenticated: true, accessToken: 'test-jwt' }} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Production Gemini/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/AIza••••••••1234/i)).toBeInTheDocument();
    expect(window.localStorage.getItem('api_key')).toBeNull();
  });

  it('toggles between dark and light themes cleanly', async () => {
    mockApiFetch();
    window.history.pushState({}, '', '/');
    render(<App initialSession={{ isAuthenticated: true, accessToken: 'test-jwt' }} />);

    await waitFor(() => {
      expect(screen.getByText(/AI Engine Control Center/i)).toBeInTheDocument();
    });

    const root = document.documentElement;
    expect(root.classList.contains('dark')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Switch to light theme/i }));
    expect(root.classList.contains('dark')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Switch to dark theme/i }));
    expect(root.classList.contains('dark')).toBe(true);
  });

  it('renders all protected application routes with real empty/data states', async () => {
    mockApiFetch();
    const routes: [string, RegExp][] = [
      ['/chat', /Start a Conversation/i],
      ['/playground', /No Providers Configured/i],
      ['/models', /No AI Models Found/i],
      ['/ai-config', /Engine Control & Hierarchy Routing/i],
      ['/tasks', /No pending tasks/i],
      ['/automations', /No Automation Rules Yet/i],
      ['/excel', /Strict Secret Exclusion Policy/i],
      ['/files', /AI File Analysis Center/i],
      ['/analytics', /Provider Usage \(Database Conversation Counts\)/i],
      ['/notifications', /Notification Preferences/i],
      ['/privacy', /Data Transparency & Privacy Policy/i],
      ['/security', /Security Audit Logs/i],
      ['/devices', /Flutter Mobile Integration Preparation/i],
      ['/settings', /Profile & Account/i],
      ['/subscription', /Subscription & Entitlements/i],
      ['/memory', /Personal AI Memory/i],
    ];

    for (const [path, matcher] of routes) {
      window.history.pushState({}, '', path);
      const { unmount } = render(
        <App initialSession={{ isAuthenticated: true, accessToken: 'test-jwt' }} />,
      );
      await waitFor(() => {
        expect(screen.getByText(matcher)).toBeInTheDocument();
      });
      unmount();
    }
  }, 15000);

  it('blocks non-admin users from /admin and renders full Admin Control routes for admins', async () => {
    mockApiFetch({ role: 'user' });
    window.history.pushState({}, '', '/admin');
    const { unmount: unmountUser } = render(
      <App initialSession={{ isAuthenticated: true, accessToken: 'user-jwt' }} />,
    );
    await waitFor(() => {
      expect(screen.getByText(/Administrator role is required/i)).toBeInTheDocument();
    });
    unmountUser();

    mockApiFetch({ role: 'admin' });
    const adminRoutes: [string, RegExp][] = [
      ['/admin', /Admin Command Dashboard/i],
      ['/admin/users', /Filter & Search Users/i],
      ['/admin/subscriptions', /Subscription Plans & Payments/i],
      ['/admin/providers', /Global AI Providers & Model Access/i],
      ['/admin/controls', /Safety & Emergency Switches/i],
    ];
    for (const [path, matcher] of adminRoutes) {
      window.history.pushState({}, '', path);
      const { unmount } = render(
        <App initialSession={{ isAuthenticated: true, accessToken: 'admin-jwt' }} />,
      );
      await waitFor(() => {
        expect(screen.getByText(matcher)).toBeInTheDocument();
      });
      unmount();
    }
  }, 15000);

  it('displays Dashboard overview, System Health, Recent Activity, and confirms AI Pause', async () => {
    const fetchMock = mockApiFetch({
      dashboardSummary: {
        ai_enabled: true,
        default_provider_id: 'p-1',
        default_model_id: 'm-1',
        providers_total: 2,
        providers_enabled: 1,
        models_total: 4,
        models_enabled: 3,
        conversations_count: 5,
        messages_count: 14,
        pending_tasks: 2,
        completed_tasks: 6,
        finished_tasks: 7,
        api_usage: {
          daily_requests: 4,
          daily_limit: 150,
          monthly_requests: 19,
          monthly_limit: 3000,
          total_requests: 19,
        },
        provider_statuses: [
          {
            id: 'p-1',
            display_name: 'Primary Gemini',
            provider_type: 'gemini',
            is_enabled: true,
            is_default: true,
            is_fallback: false,
            connection_status: 'connected',
            models_count: 2,
            enabled_models_count: 2,
            model_names: ['Gemini 2.5 Flash'],
            last_tested_at: '2026-12-18T10:00:00Z',
            last_error_summary: null,
          },
        ],
        recent_tests: [],
        recent_activity: [
          {
            id: 'act-1',
            category: 'audit',
            title: 'AI_ENGINE_ACTIVATED',
            description: 'ai_settings (success)',
            status: 'success',
            timestamp: '2026-12-18T10:05:00Z',
          },
        ],
      },
    });

    window.history.pushState({}, '', '/');
    render(<App initialSession={{ isAuthenticated: true, accessToken: 'test-jwt' }} />);

    await waitFor(() => {
      expect(screen.getByText(/Primary Gemini/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/Total Conversations/i)).toBeInTheDocument();
    expect(screen.getByText(/Completed Tasks/i)).toBeInTheDocument();
    expect(screen.getByText(/Configured Models/i)).toBeInTheDocument();
    expect(screen.getByText(/API Usage/i)).toBeInTheDocument();
    expect(screen.getByText(/^Supabase PostgreSQL$/i)).toBeInTheDocument();
    expect(screen.getByText(/AI_ENGINE_ACTIVATED/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Pause AI/i }));
    expect(screen.getByText(/Pause AI Engine\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Confirm Pause AI/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/settings$/),
        expect.objectContaining({ method: 'PATCH' }),
      );
    });
  });

  it('renders full Enterprise Admin Command Center Dashboard when role is admin', async () => {
    mockApiFetch({ role: 'admin' });
    window.history.pushState({}, '', '/');
    render(<App initialSession={{ isAuthenticated: true, accessToken: 'admin-jwt' }} />);

    await waitFor(() => {
      expect(screen.getByText(/Total Registered Users/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Welcome Back, Administrator/i)).toBeInTheDocument();
    expect(screen.getByText(/User Growth Analytics/i)).toBeInTheDocument();
    expect(screen.getByText(/Revenue Analytics/i)).toBeInTheDocument();
    expect(screen.getByText(/Mobile App Control Center/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Global Gemini/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Emergency AI Stop/i })).toBeInTheDocument();
  });

  it('connects Providers, Key-Scoped Models, Playground, AI Configuration, and grouped Chat models', async () => {
    const sharedProviders = [
      {
        id: 'prov-gem',
        provider_type: 'gemini',
        display_name: 'Google Gemini',
        is_enabled: true,
        is_default: true,
        is_fallback: false,
        connection_status: 'connected',
        supports_model_discovery: true,
      },
    ];
    const sharedCredentials = [
      {
        id: 'cred-1',
        provider_id: 'prov-gem',
        label: 'Gemini Key 01',
        key_prefix: 'AIza',
        key_last4: '1111',
        is_enabled: true,
        validation_status: 'valid',
        usage_count: 5,
      },
    ];
    const sharedModels = [
      {
        id: 'mod-pro',
        provider_id: 'prov-gem',
        model_identifier: 'gemini-2.5-pro',
        display_name: 'Gemini 2.5 Pro',
        source: 'discovered',
        capabilities: ['chat', 'streaming'],
        is_enabled: true,
        is_default: true,
        is_fallback: false,
        discovered_by_credential_id: 'cred-1',
        accessible_credential_ids: ['cred-1'],
      },
      {
        id: 'mod-disabled',
        provider_id: 'prov-gem',
        model_identifier: 'gemini-experimental',
        display_name: 'Gemini Experimental',
        source: 'discovered',
        capabilities: ['chat'],
        is_enabled: false,
        is_default: false,
        is_fallback: false,
        discovered_by_credential_id: 'cred-1',
        accessible_credential_ids: ['cred-1'],
      },
    ];
    const sharedSettings = {
      ai_enabled: true,
      language: 'en-US',
      default_provider_id: 'prov-gem',
      default_credential_id: 'cred-1',
      default_model_id: 'mod-pro',
      fallback_provider_id: null,
      fallback_credential_id: null,
      fallback_model_id: null,
      system_instructions: 'Be helpful.',
      temperature: 0.4,
      max_output_tokens: 2048,
      context_turns: 12,
      stream_responses: true,
      markdown_formatting: true,
      concise_mode: false,
      chat_retention_days: 90,
      finished_task_retention_days: 30,
      notification_prefs: { provider: true, api_key: true, task: true, security: true },
      sync_prefs: { enabled: false },
    };

    mockApiFetch({
      providers: sharedProviders,
      credentials: sharedCredentials,
      models: sharedModels,
      settings: sharedSettings,
      conversations: [
        {
          id: 'conv-1',
          title: 'Gemini Default Chat',
          provider_id: 'prov-gem',
          model_id: 'mod-pro',
          created_at: '2026-12-18T10:00:00Z',
          updated_at: '2026-12-18T10:00:00Z',
        },
      ],
    });

    // 1. Model Manager shows key filter and separates Enabled for Chat vs Disabled (Discovered)
    window.history.pushState({}, '', '/models');
    const { unmount: unmountModels } = render(
      <App initialSession={{ isAuthenticated: true, accessToken: 'test-jwt' }} />,
    );
    await waitFor(() => {
      expect(screen.getAllByText(/Gemini 2.5 Pro/i).length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getAllByText(/Enabled for Chat/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Disabled \(Discovered\)/i).length).toBeGreaterThanOrEqual(1);
    unmountModels();

    // 2. Playground shows strict Provider -> API Key -> Model selection
    window.history.pushState({}, '', '/playground');
    const { unmount: unmountPlayground } = render(
      <App initialSession={{ isAuthenticated: true, accessToken: 'test-jwt' }} />,
    );
    await waitFor(() => {
      expect(screen.getByLabelText(/1\. Provider/i)).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/2\. API Key/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/3\. Available Model/i)).toBeInTheDocument();
    unmountPlayground();

    // 3. AI Chat shows grouped enabled models (and never shows disabled models in selector)
    window.history.pushState({}, '', '/chat');
    const { unmount: unmountChat } = render(
      <App initialSession={{ isAuthenticated: true, accessToken: 'test-jwt' }} />,
    );
    await waitFor(() => {
      expect(screen.getByLabelText(/Conversation Model/i)).toBeInTheDocument();
    });
    const modelSelect = screen.getByLabelText(/Conversation Model/i);
    expect(modelSelect.querySelector('optgroup[label="Google Gemini"]')).toBeInTheDocument();
    expect(screen.getByText(/Gemini 2.5 Pro \(Default\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Gemini Experimental/i })).not.toBeInTheDocument();
    unmountChat();
  });
});
