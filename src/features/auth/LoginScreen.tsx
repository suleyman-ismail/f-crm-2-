import { useEffect, useState, type FormEvent } from 'react';
import { Link2, ShieldCheck, User, CheckCircle2 } from 'lucide-react';
import { PasswordInput } from '@/components/ui/PasswordInput/PasswordInput';
import {
  crmApi,
  getConfiguredApiUrl,
  isLocalFirstRunRequired,
  setConfiguredApiUrl,
} from '@/data/apiClient';
import { loginInputSchema, createUserInputSchema } from '@/schemas/crmSchemas';
import { useCrmStore } from '@/store/useCrmStore';

export function LoginScreen() {
  const login = useCrmStore((s) => s.login);
  const setupLocalAdmin = useCrmStore((s) => s.setupLocalAdmin);

  const [apiUrl, setApiUrl] = useState(() => getConfiguredApiUrl());
  const [showConn, setShowConn] = useState(false);
  const [connStatus, setConnStatus] = useState<string>('');
  const [testingConn, setTestingConn] = useState(false);

  const [firstRun, setFirstRun] = useState(() => isLocalFirstRunRequired());
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void crmApi.ping();
  }, []);

  const handleSaveConnection = async () => {
    setError('');
    setConnStatus('');
    const trimmed = apiUrl.trim();
    if (!trimmed) {
      setConfiguredApiUrl('');
      setFirstRun(isLocalFirstRunRequired());
      setConnStatus('Преминахте в локален режим.');
      return;
    }
    setTestingConn(true);
    try {
      const info = await crmApi.checkConnection(trimmed);
      setConfiguredApiUrl(trimmed);
      setFirstRun(false);
      setConnStatus(
        info.initialized
          ? `Връзката с Google Drive е потвърдена (v${info.version}).`
          : 'Има връзка, но трябва да стартирате setupFCRM в Apps Script.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Връзката с Apps Script не бе потвърдена.');
    } finally {
      setTestingConn(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (firstRun) {
        const parsed = createUserInputSchema.safeParse({
          username,
          password,
          fullName,
          email,
          role: 'SUPER_ADMIN',
          canViewCosts: true,
        });
        if (!parsed.success) {
          setError(parsed.error.issues[0]?.message ?? 'Проверете въведените данни.');
          setSubmitting(false);
          return;
        }
        await setupLocalAdmin({
          username: parsed.data.username,
          password: parsed.data.password,
          fullName: parsed.data.fullName,
          email: parsed.data.email,
        });
      } else {
        const parsed = loginInputSchema.safeParse({ username, password });
        if (!parsed.success) {
          setError(parsed.error.issues[0]?.message ?? 'Необходими са потребителско име и парола.');
          setSubmitting(false);
          return;
        }
        await login(parsed.data.username, parsed.data.password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Неуспешен вход.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#111827] px-4 py-8 text-white">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <img
            src="./icon-192.png"
            alt="F CRM лого"
            className="h-20 w-20 rounded-2xl shadow-xl ring-2 ring-[#F37321]/60"
          />
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white">
            F CRM
          </h1>
          <p className="mt-1 text-xs font-medium uppercase tracking-widest text-[#F37321]">
            Flexi Home · Управление на клиенти и проекти
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#181E29] p-6 shadow-2xl">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-white">
              {firstRun ? 'Първоначална настройка — Супер Админ' : 'Вход в системата'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {firstRun
                ? 'Създайте администраторския профил за F CRM. По-късно можете да добавяте колеги от настройките.'
                : 'Влезте с предоставените потребителско име и парола.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {firstRun && (
              <>
                <div>
                  <label
                    htmlFor="setup-fullname"
                    className="mb-1 block text-xs font-semibold text-slate-300"
                  >
                    Име и фамилия
                  </label>
                  <input
                    id="setup-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Напр. Иван Петров"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#F37321] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-email"
                    className="mb-1 block text-xs font-semibold text-slate-300"
                  >
                    Имейл (по избор, само за профила)
                  </label>
                  <input
                    id="setup-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#F37321] focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="login-username"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Потребителско име
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="потребител"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 ps-10 pe-3.5 text-sm text-white placeholder:text-slate-500 focus:border-[#F37321] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Парола
              </label>
              <PasswordInput
                id="login-password"
                value={password}
                onChange={setPassword}
                required
                showLockIcon
                variant="dark"
                autoComplete={firstRun ? 'new-password' : 'current-password'}
                placeholder="••••••••"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-200"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="kcrm-orange-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm transition disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting
                ? 'Моля, изчакайте...'
                : firstRun
                  ? 'Създай Супер Админ и влез'
                  : 'Вход'}
            </button>
          </form>

          <div className="mt-5 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={() => setShowConn((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-medium text-slate-400 hover:text-[#F37321]"
            >
              <span className="inline-flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5" />
                Google Drive (Apps Script) сървърна връзка
              </span>
              <span>{getConfiguredApiUrl() ? 'Свързан' : 'Локален режим'}</span>
            </button>

            {showConn && (
              <div className="mt-3 space-y-2.5 rounded-xl border border-slate-800 bg-slate-950 p-3">
                <label htmlFor="gas-url" className="block text-[11px] text-slate-400">
                  Apps Script Web App URL (само за новия Flexi Home F CRM скрипт)
                </label>
                <input
                  id="gas-url"
                  type="url"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#F37321] focus:outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={testingConn}
                    onClick={() => void handleSaveConnection()}
                    className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
                  >
                    {testingConn ? 'Проверка...' : 'Запази връзката'}
                  </button>
                  {connStatus && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {connStatus}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <p className="text-center text-[11px] text-slate-500">
          Flexi Home · Сглобяеми и мобилни къщи · flexi-home.eu
        </p>
      </div>
    </div>
  );
}
