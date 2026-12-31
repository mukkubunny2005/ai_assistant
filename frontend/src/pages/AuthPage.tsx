import { ArrowRight, Bot, CheckCircle2, KeyRound, Lock, ShieldAlert, ShieldCheck, Smartphone } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import loginHeroArt from '../assets/images/admin_login_hero.jpg';
import { Badge, Button, Card, CardBody, ErrorBanner, Input } from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useTheme } from '../contexts/themeStore';
import { useToast } from '../contexts/toastStore';
import {
  isSupabaseAuthConfigured,
  listMfaFactors,
  requestPasswordRecovery,
  saveAuthSession,
  signInWithPassword,
  verifyTotpMfa,
  type SupabaseSession,
} from '../services/supabaseAuth';

type AuthMode = 'login' | 'recover' | 'mfa';

/**
 * Single Super Admin Console Sign-In (PDF pp. 3, 11–12).
 * Public Admin registration, Add Admin, and multi-admin role management are strictly prohibited.
 */
export function AuthPage() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [pendingSession, setPendingSession] = useState<SupabaseSession | null>(null);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { setAuthenticated, setAccessToken, setUserSettings } = useAppState();
  const { theme, toggleTheme } = useTheme();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const completeSignIn = (session: SupabaseSession) => {
    saveAuthSession(session);
    setAccessToken(session.accessToken);
    setUserSettings((prev) => ({
      ...prev,
      email: session.user.email,
      fullName: session.user.fullName || prev.fullName || 'Super Admin',
    }));
    setAuthenticated(true);
    addToast({ title: 'Signed in to Super Admin Console', type: 'success' });
    navigate('/admin');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isSupabaseAuthConfigured) {
      setError(
        'Supabase Auth is not configured. Run scripts/setup_local.ps1 and set VITE_SUPABASE_ANON_KEY in frontend/.env.',
      );
      return;
    }

    if (mode !== 'mfa' && (!email.trim() || !email.includes('@'))) {
      setError('Please enter a valid Super Admin email address.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const session = await signInWithPassword(email.trim(), password);
        const factors = await listMfaFactors(session.accessToken).catch(() => []);
        const verifiedTotp = factors.find((f) => f.status === 'verified');
        if (verifiedTotp) {
          setPendingSession(session);
          setPendingFactorId(verifiedTotp.id);
          setMode('mfa');
          return;
        }
        completeSignIn(session);
        return;
      }

      if (mode === 'recover') {
        await requestPasswordRecovery(email.trim());
        addToast({ title: 'If the account exists, a recovery link was sent', type: 'success' });
        setMode('login');
        return;
      }

      if (mode === 'mfa') {
        if (!pendingSession || !pendingFactorId) {
          setError('Sign in with email and password first to start MFA verification.');
          return;
        }
        if (!/^\d{6}$/.test(mfaCode.trim())) {
          setError('Enter the 6-digit code from your authenticator app.');
          return;
        }
        const { accessToken: upgradedToken } = await verifyTotpMfa(
          pendingSession.accessToken,
          pendingFactorId,
          mfaCode.trim(),
        );
        completeSignIn({ ...pendingSession, accessToken: upgradedToken });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-4 py-8">
      <div className="animate-fade-in grid w-full max-w-5xl overflow-hidden rounded-3xl border border-[var(--border-strong)] shadow-[0_24px_80px_-24px_rgba(124,58,237,0.48)] lg:grid-cols-12">
        <div className="relative hidden flex-col justify-between overflow-hidden bg-[#08051B] p-8 text-white lg:col-span-6 lg:flex">
          <img
            src={loginHeroArt}
            alt="AI Controller Neon Purple Core"
            className="absolute inset-0 h-full w-full object-cover opacity-82"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#08051B] via-[#08051B]/55 to-[#08051B]/35" />
          <div className="relative z-10 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-purple-700 shadow-[0_0_24px_-4px_rgba(168,85,247,0.85)]">
              <Bot className="h-6 w-6 text-white" />
            </div>
            <div>
              <p className="text-lg font-bold tracking-tight">AI Controller</p>
              <p className="text-xs text-violet-300">Single Super Admin Console</p>
            </div>
          </div>

          <div className="relative z-10 space-y-4">
            <h2 className="text-2xl font-bold leading-snug">
              Privacy-First Operations. Zero Access to Private User Data.
            </h2>
            <p className="text-sm text-violet-100/80">
              Dedicated 16-section operational console for 14 AI providers, Add Model workflows, subscriptions, billing, system health &amp; audit logs.
            </p>
            <div className="space-y-2 text-xs text-violet-200/90">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-cyan-300" />
                <span>Admin never reads private chats, files, OTPs, or phone screens</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-violet-300" />
                <span>AES-256-GCM encrypted &amp; masked provider credentials</span>
              </div>
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-emerald-300" />
                <span>Single Super Admin singleton + TOTP MFA enforced</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-center bg-[var(--bg-surface)] p-6 sm:p-10 lg:col-span-6">
          <div className="mx-auto w-full max-w-md space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-lg font-bold text-[var(--text-primary)]">AI Controller</h1>
                <p className="text-xs text-[var(--accent-neon)]">Super Admin Console</p>
              </div>
              <Button variant="secondary" size="sm" onClick={toggleTheme}>
                {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
              </Button>
            </div>

            {!isSupabaseAuthConfigured && (
              <ErrorBanner
                title="Supabase Auth Configuration Required"
                message="Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in E:\ai_assist_web\frontend\.env (see scripts/setup_local.ps1) and restart Vite."
              />
            )}

            <Card>
              <CardBody className="space-y-5 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      {mode === 'login' && 'Super Admin Sign In'}
                      {mode === 'recover' && 'Password Recovery'}
                      {mode === 'mfa' && 'Two-Factor Authentication (MFA)'}
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Single-account console — MFA protected
                    </p>
                  </div>
                  <Badge variant="violet">
                    <Lock className="h-3 w-3" />
                    1 / 1 Admin
                  </Badge>
                </div>

                {error && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  {mode !== 'mfa' && (
                    <Input
                      id="auth-email"
                      type="email"
                      label="Super Admin Email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@yourdomain.com"
                    />
                  )}

                  {mode === 'login' && (
                    <Input
                      id="auth-password"
                      type="password"
                      label="Password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                    />
                  )}

                  {mode === 'mfa' && (
                    <Input
                      id="auth-mfa"
                      label="6-Digit Authenticator Code"
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      placeholder="000000"
                      maxLength={6}
                    />
                  )}

                  <Button
                    type="submit"
                    loading={submitting}
                    disabled={!isSupabaseAuthConfigured}
                    className="w-full"
                    icon={<ArrowRight className="h-4 w-4" />}
                  >
                    {mode === 'login' && 'Sign In'}
                    {mode === 'recover' && 'Send Recovery Link'}
                    {mode === 'mfa' && 'Verify MFA Code'}
                  </Button>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)]">
                  {mode !== 'login' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setMode('login');
                      }}
                      className="hover:text-[var(--accent-neon)]"
                    >
                      Back to Sign In
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setMode('recover');
                      }}
                      className="hover:text-[var(--accent-neon)]"
                    >
                      Forgot Password?
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px]">
                    <KeyRound className="h-3 w-3 text-[var(--accent-neon)]" />
                    No public Admin signup
                  </span>
                </div>
              </CardBody>
            </Card>

            <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-3.5 text-xs text-[var(--text-secondary)]">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-neon)]" />
              <span>
                End users register and chat privately inside the <strong>AI Controller Flutter Mobile App</strong>. This web portal is strictly for the single Super Admin.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
