import {
  ChevronLeft,
  ChevronRight,
  Lock,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BackendStatusBanner, Badge } from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useTheme } from '../contexts/themeStore';
import { useToast } from '../contexts/toastStore';
import { BRAND_ICON, NAV_GROUPS, NAV_ITEMS } from './navigation';

export function AppShell({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const { addToast } = useToast();
  const { userSettings, backendHealth, entitlements, signOutAll } = useAppState();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
  );
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(
        new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
      );
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const searchMatches =
    globalQuery.trim().length > 0
      ? NAV_ITEMS.filter(
          (item) =>
            item.label.toLowerCase().includes(globalQuery.trim().toLowerCase()) ||
            item.description.toLowerCase().includes(globalQuery.trim().toLowerCase()),
        ).slice(0, 6)
      : [];

  const currentNav =
    NAV_ITEMS.find((item) => item.path === location.pathname) ??
    (location.pathname === '/admin/ai-engine'
      ? NAV_ITEMS.find((item) => item.path === '/admin/providers')
      : location.pathname === '/admin/settings'
        ? NAV_ITEMS.find((item) => item.path === '/admin/controls')
        : undefined);
  const BrandIcon = BRAND_ICON;

  const handleLogout = async () => {
    await signOutAll();
    addToast({ title: 'Signed out of Super Admin Console', type: 'info' });
    navigate('/auth');
  };

  const renderNavContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-4">
        <Link
          to="/admin"
          onClick={() => isMobile && setMobileOpen(false)}
          className="flex items-center gap-2.5 overflow-hidden"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-purple-700 text-white shadow-[0_0_20px_-4px_rgba(168,85,247,0.75)]">
            <BrandIcon className="h-5 w-5" />
          </div>
          {(!sidebarCollapsed || isMobile) && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-[var(--text-primary)]">
                AI Controller
              </div>
              <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-neon)]">
                Super Admin Console
              </div>
            </div>
          )}
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] lg:inline-flex"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Admin Console navigation">
        {NAV_GROUPS.map((group) => {
          const groupItems = NAV_ITEMS.filter((item) => item.group === group);
          if (groupItems.length === 0) return null;
          return (
            <div key={group} className="space-y-1">
              {(!sidebarCollapsed || isMobile) && (
                <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
                  {group}
                </div>
              )}
              {groupItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/admin'}
                    onClick={() => isMobile && setMobileOpen(false)}
                    title={sidebarCollapsed && !isMobile ? item.label : undefined}
                    className={({ isActive }) =>
                      `neon-focus flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all ${
                        isActive
                          ? 'border border-[var(--border-strong)] bg-gradient-to-r from-violet-600/22 to-purple-600/12 text-[var(--text-primary)] shadow-[0_0_16px_-6px_rgba(139,92,246,0.6)]'
                          : 'border border-transparent text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[var(--accent-neon)]" />
                    {(!sidebarCollapsed || isMobile) && (
                      <span className="flex-1 truncate">{item.label}</span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-[var(--border-subtle)] p-3">
        {!sidebarCollapsed || isMobile ? (
          <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                <Lock className="h-3 w-3 text-emerald-400" />
                Single Admin
              </span>
              <Badge variant={backendHealth.online ? 'success' : 'danger'}>
                {backendHealth.online ? 'API Live' : 'Offline'}
              </Badge>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Zero access to private chats, files, OTPs, or phone contents.
            </p>
          </div>
        ) : (
          <div className="flex justify-center">
            <Badge variant={backendHealth.online ? 'success' : 'danger'}>
              {backendHealth.online ? 'ON' : 'OFF'}
            </Badge>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <aside
        className={`hidden shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-all duration-200 lg:block ${
          sidebarCollapsed ? 'w-[74px]' : 'w-68'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderNavContent(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 border-r border-[var(--border-strong)] bg-[var(--bg-sidebar)]">
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-glass)] px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="neon-focus rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-semibold text-[var(--text-primary)] sm:text-lg">
                  {currentNav?.label ?? 'Admin Console'}
                </h1>
              </div>
              {currentNav?.description && (
                <p className="hidden truncate text-xs text-[var(--text-muted)] sm:block">
                  {currentNav.description}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative hidden md:block">
              <div className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 px-2.5 py-1.5 text-xs">
                <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="search"
                  value={globalQuery}
                  onChange={(e) => setGlobalQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchMatches.length > 0) {
                      navigate(searchMatches[0].path);
                      setGlobalQuery('');
                    }
                  }}
                  placeholder="Jump to admin page..."
                  aria-label="Search admin sections"
                  className="w-36 bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none lg:w-44"
                />
              </div>
              {searchMatches.length > 0 && (
                <div className="surface-card absolute top-full right-0 z-40 mt-1.5 w-64 rounded-xl p-1.5">
                  {searchMatches.map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        navigate(item.path);
                        setGlobalQuery('');
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]"
                    >
                      <item.icon className="h-3.5 w-3.5 text-[var(--accent-neon)]" />
                      <span className="truncate font-medium">{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <Link
              to="/admin/security"
              className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-400 xl:inline-flex"
              title="Privacy Boundary Verified"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Privacy Protected
            </Link>

            <span className="hidden text-[11px] text-[var(--text-muted)] 2xl:inline">
              {clockText}
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="neon-focus rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2 text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <Link
              to="/admin/controls"
              title="System Settings"
              aria-label="System Settings"
              className="neon-focus rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2 text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <Settings className="h-4 w-4" />
            </Link>

            <Link
              to="/admin/profile"
              title={userSettings.email || 'Single Super Admin Profile'}
              className="neon-focus hidden items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] md:inline-flex"
            >
              <UserCheck className="h-3.5 w-3.5 text-[var(--accent-neon)]" />
              <span className="max-w-[130px] truncate">
                {userSettings.fullName || 'Super Admin'}
              </span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="neon-focus rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2 text-[var(--text-muted)] transition hover:border-rose-500/40 hover:text-rose-400"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 p-4 sm:p-6">
          <BackendStatusBanner
            online={backendHealth.online}
            supabaseConfigured={backendHealth.supabaseConfigured}
            databaseMode={backendHealth.databaseMode}
          />
          {entitlements?.app_controls.emergency_ai_stop && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs text-rose-300">
              <span className="font-semibold">Emergency AI Stop Active: </span>
              AI inference requests are temporarily halted across the platform.
            </div>
          )}
          {entitlements?.app_controls.maintenance_mode && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/12 px-4 py-3 text-xs text-amber-300">
              <span className="font-semibold">Maintenance Mode Active: </span>
              {entitlements.app_controls.maintenance_message}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
