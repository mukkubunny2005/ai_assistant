import { ArrowRight, Bot, KeyRound, ShieldAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, CardBody, ErrorBanner, Input } from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useTheme } from '../contexts/themeStore';
import { useToast } from '../contexts/toastStore';
import {
  isSupabaseAuthConfigured,
  listMfaFactors,
  requestPasswordRecovery,
  signInWithPassword,
  signUpWithEmail,
  verifyTotpMfa,
} from '../services/supabaseAuth';

type AuthMode = 'login' | 'register' | 'recover' | 'mfa';

export function AuthPage() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { setAuthenticated, setAccessToken, setUserSettings } = useAppState();
  const { theme, toggleTheme } = useTheme();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const completeSignIn = (token: string, userEmail: string, name?: string) => {
    setAccessToken(token);
    setUserSettings((prev) => ({
      ...prev,
      email: userEmail,
      fullName: name || prev.fullName || userEmail.split('@')[0],
    }));
    setAuthenticated(true);
    addToast({ title: 'Signed in via Supabase Auth', type: 'success' });
    navigate('/');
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
      setError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const session = await signInWithPassword(email.trim(), password);
        const factors = await listMfaFactors(session.accessToken).catch(() => []);
        const verifiedTotp = factors.find((f) => f.status === 'verified');
        if (verifiedTotp) {
          setPendingToken(session.accessToken);
          setPendingFactorId(verifiedTotp.id);
          setMode('mfa');
          return;
        }
        completeSignIn(session.accessToken, session.user.email, session.user.fullName);
        return;
      }

      if (mode === 'register') {
        if (!fullName.trim() || password.length < 8) {
          setError('Provide your full name and a password of at least 8 characters.');
          return;
        }
        const session = await signUpWithEmail(email.trim(), password, fullName.trim());
        completeSignIn(session.accessToken, session.user.email, session.user.fullName);
        return;
      }

      if (mode === 'recover') {
        await requestPasswordRecovery(email.trim());
        addToast({ title: 'Password recovery email sent', type: 'success' });
        setMode('login');
        return;
      }

      if (mode === 'mfa') {
        if (!pendingToken || !pendingFactorId) {
          setError('Sign in with email and password first to start MFA verification.');
          return;
        }
        if (!/^\d{6}$/.test(mfaCode.trim())) {
          setError('Enter the 6-digit code from your authenticator app.');
          return;
        }
        const { accessToken: upgradedToken } = await verifyTotpMfa(
          pendingToken,
          pendingFactorId,
          mfaCode.trim(),
        );
        completeSignIn(upgradedToken, email.trim(), fullName.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[var(--bg-canvas)] px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-purple-700 text-white shadow-[0_0_24px_-4px_rgba(168,85,247,0.75)]">
              <Bot className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[var(--text-primary)]">AI Controller</h1>
              <p className="text-xs text-[var(--accent-neon)]">Web Control Center</p>
            </div>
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
                  {mode === 'login' && 'Sign in to Control Center'}
                  {mode === 'register' && 'Create Account'}
                  {mode === 'recover' && 'Password Recovery'}
                  {mode === 'mfa' && 'Two-Factor Authentication (MFA)'}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Authenticated via Supabase Auth & verified by FastAPI JWT
                </p>
              </div>
              <Badge variant={isSupabaseAuthConfigured ? 'success' : 'danger'}>
                {isSupabaseAuthConfigured ? 'Supabase Ready' : 'Env Required'}
              </Badge>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <Input
                  id="auth-fullname"
                  label="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                />
              )}

              {mode !== 'mfa' && (
                <Input
                  id="auth-email"
                  type="email"
                  label="Email Address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              )}

              {(mode === 'login' || mode === 'register') && (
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
                {mode === 'register' && 'Create Account'}
                {mode === 'recover' && 'Send Recovery Link'}
                {mode === 'mfa' && 'Verify MFA Code'}
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)]">
              {mode !== 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('login');
                  }}
                  className="hover:text-[var(--accent-neon)]"
                >
                  Sign In
                </button>
              )}
              {mode !== 'register' && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('register');
                  }}
                  className="hover:text-[var(--accent-neon)]"
                >
                  Register
                </button>
              )}
              {mode !== 'recover' && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('recover');
                  }}
                  className="hover:text-[var(--accent-neon)]"
                >
                  Forgot Password
                </button>
              )}
              {mode === 'mfa' && (
                <span className="inline-flex items-center gap-1 text-[var(--accent-neon)]">
                  <KeyRound className="h-3 w-3" /> MFA Required
                </span>
              )}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
