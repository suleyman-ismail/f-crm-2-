import { useEffect, useState, type FormEvent } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Copy,
  Dices,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  MessageCircle,
  Pencil,
  Phone,
  Shield,
  Smartphone,
  Sparkles,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal/Modal';
import { PasswordInput } from '@/components/ui/PasswordInput/PasswordInput';
import { APP_VERSION, CHANGELOG_RELEASES, ROLE_LABELS } from '@/domain/constants';
import { buildWhatsAppUrl } from '@/domain/pricing';
import { canAssignRole, canManageUsers, canWrite } from '@/domain/permissions';
import {
  crmApi,
  getConfiguredApiUrl,
  setConfiguredApiUrl,
} from '@/data/apiClient';
import { createUserInputSchema, updateOwnProfileInputSchema } from '@/schemas/crmSchemas';
import { useCrmStore } from '@/store/useCrmStore';
import type { UserRole } from '@/types/crm';

interface AdminSettingsViewProps {
  pushState: 'unsupported' | 'default' | 'granted' | 'denied';
  canInstallPwa: boolean;
  onEnablePush: () => Promise<{ ok: boolean; message: string }>;
  onSendTestPush: () => Promise<{ ok: boolean; message: string }>;
  onInstallPwa: () => Promise<boolean>;
  onOpenExcelImport: () => void;
}

interface PendingInviteCard {
  fullName: string;
  username: string;
  tempPassword: string;
  mode: 'created' | 'reset';
}

function generateStrongPassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = (Date.now() + i * 37) % 256;
  }
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function getAppShareUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

export function AdminSettingsView({
  pushState,
  canInstallPwa,
  onEnablePush,
  onSendTestPush,
  onInstallPwa,
  onOpenExcelImport,
}: AdminSettingsViewProps) {
  const user = useCrmStore((s) => s.user);
  const users = useCrmStore((s) => s.users);
  const backupStatus = useCrmStore((s) => s.backupStatus);
  const createUser = useCrmStore((s) => s.createUser);
  const updateUser = useCrmStore((s) => s.updateUser);
  const updateOwnProfile = useCrmStore((s) => s.updateOwnProfile);
  const resetUserPassword = useCrmStore((s) => s.resetUserPassword);
  const changePassword = useCrmStore((s) => s.changePassword);
  const triggerBackupNow = useCrmStore((s) => s.triggerBackupNow);
  const logout = useCrmStore((s) => s.logout);
  const pushToast = useCrmStore((s) => s.pushToast);

  const isAdmin = canManageUsers(user);
  const [settingsTab, setSettingsTab] = useState<'account' | 'notifications' | 'team' | 'system'>(
    'account',
  );

  // Add new user form
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [testingPush, setTestingPush] = useState(false);
  const [newRole, setNewRole] = useState<UserRole>('SALES');
  const [newCanViewCosts, setNewCanViewCosts] = useState(false);
  const [userFormErr, setUserFormErr] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [apiUrlOpen, setApiUrlOpen] = useState(false);
  const [showAllChangelog, setShowAllChangelog] = useState(false);

  // Ephemeral in-memory invite card shown right after user creation or password reset
  const [inviteCard, setInviteCard] = useState<PendingInviteCard | null>(null);
  const [showInvitePwd, setShowInvitePwd] = useState(false);

  // Clean modal for editing another team member's profile (Admin / Super Admin)
  const [editModalUser, setEditModalUser] = useState<{
    id: string;
    fullName: string;
    username: string;
    email: string;
    phone?: string;
  } | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editErr, setEditErr] = useState('');
  const [savingEditUser, setSavingEditUser] = useState(false);

  // Clean modal for resetting another user's password (replaces window.prompt)
  const [resetModalUser, setResetModalUser] = useState<{
    id: string;
    fullName: string;
    username: string;
  } | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetErr, setResetErr] = useState('');
  const [resettingPwd, setResettingPwd] = useState(false);

  // Own profile edit form (available to every signed-in user)
  const [profileFullName, setProfileFullName] = useState(() => user?.fullName ?? '');
  const [profileUsername, setProfileUsername] = useState(() => user?.username ?? '');
  const [profileEmail, setProfileEmail] = useState(() => user?.email ?? '');
  const [profilePhone, setProfilePhone] = useState(() => user?.phone ?? '');
  const [profileErr, setProfileErr] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setProfileFullName(user?.fullName ?? '');
    setProfileUsername(user?.username ?? '');
    setProfileEmail(user?.email ?? '');
    setProfilePhone(user?.phone ?? '');
  }, [user?.id, user?.fullName, user?.username, user?.email, user?.phone]);

  // Own password change form (available to every signed-in user)
  const [currentPwd, setCurrentPwd] = useState('');
  const [ownNewPwd, setOwnNewPwd] = useState('');
  const [ownConfirmPwd, setOwnConfirmPwd] = useState('');
  const [ownPwdErr, setOwnPwdErr] = useState('');
  const [changingOwnPwd, setChangingOwnPwd] = useState(false);

  // Drive Apps Script connection
  const [gasUrl, setGasUrl] = useState(() => getConfiguredApiUrl());
  const [testingUrl, setTestingUrl] = useState(false);
  const [backingUp, setBackingUp] = useState(false);

  const copyToClipboard = async (text: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast('success', successMessage);
    } catch {
      pushToast('error', 'Неуспешно копиране в клипборда; можете да копирате текста ръчно.');
    }
  };

  const handleCopyInvite = async (card: PendingInviteCard) => {
    const appUrl = getAppShareUrl();
    const text = [
      `Flexi Home — Данни за вход във F CRM (${card.fullName})`,
      `Линк към приложението: ${appUrl}`,
      `Потребителско име: ${card.username}`,
      `Временна парола: ${card.tempPassword}`,
      'Бележка: След първото влизане можете да зададете своя парола в Настройки > Смяна на парола.',
    ].join('\n');
    await copyToClipboard(text, `Линкът и данните за вход за ${card.fullName} са копирани.`);
  };

  const handleCopyQuickLink = async (fullName: string, username: string) => {
    const appUrl = getAppShareUrl();
    const text = [
      `Flexi Home — F CRM (${fullName})`,
      `Линк към приложението: ${appUrl}`,
      `Потребителско име: ${username}`,
    ].join('\n');
    await copyToClipboard(text, `Линкът за вход във F CRM за ${fullName} е копиран.`);
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setUserFormErr('');
    const parsed = createUserInputSchema.safeParse({
      username: newUsername,
      password: newPassword,
      fullName: newFullName,
      email: newEmail,
      phone: newPhone,
      role: newRole,
      canViewCosts: newRole === 'ADMIN' || newRole === 'SUPER_ADMIN' ? true : newCanViewCosts,
    });
    if (!parsed.success) {
      setUserFormErr(parsed.error.issues[0]?.message ?? 'Проверете въведените данни.');
      return;
    }
    setCreatingUser(true);
    try {
      await createUser(parsed.data);
      setInviteCard({
        fullName: parsed.data.fullName,
        username: parsed.data.username,
        tempPassword: parsed.data.password,
        mode: 'created',
      });
      setShowInvitePwd(false);
      setNewUsername('');
      setNewPassword('');
      setNewFullName('');
      setNewEmail('');
      setNewPhone('');
      setNewRole('SALES');
      setNewCanViewCosts(false);
      setAddUserOpen(false);
    } catch (err) {
      setUserFormErr(err instanceof Error ? err.message : 'Потребителят не можа да бъде създаден.');
    } finally {
      setCreatingUser(false);
    }
  };

  const openEditUserModal = (target: {
    id: string;
    fullName: string;
    username: string;
    email: string;
    phone?: string;
  }) => {
    setEditModalUser(target);
    setEditFullName(target.fullName);
    setEditUsername(target.username);
    setEditEmail(target.email);
    setEditPhone(target.phone ?? '');
    setEditErr('');
  };

  const handleSubmitEditUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editModalUser) return;
    setEditErr('');
    const parsed = updateOwnProfileInputSchema.safeParse({
      fullName: editFullName,
      username: editUsername.trim().toLowerCase(),
      email: editEmail,
      phone: editPhone,
    });
    if (!parsed.success) {
      setEditErr(parsed.error.issues[0]?.message ?? 'Проверете въведените данни.');
      return;
    }
    setSavingEditUser(true);
    try {
      await updateUser({
        id: editModalUser.id,
        fullName: parsed.data.fullName,
        username: parsed.data.username.toLowerCase(),
        email: parsed.data.email,
        phone: parsed.data.phone,
      });
      setEditModalUser(null);
    } catch (err) {
      setEditErr(err instanceof Error ? err.message : 'Профилът не можа да бъде обновен.');
    } finally {
      setSavingEditUser(false);
    }
  };

  const handleSubmitResetPwd = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetModalUser) return;
    setResetErr('');
    if (resetNewPassword.length < 6) {
      setResetErr('Новата парола трябва да е поне 6 символа.');
      return;
    }
    setResettingPwd(true);
    try {
      await resetUserPassword(resetModalUser.id, resetNewPassword);
      setInviteCard({
        fullName: resetModalUser.fullName,
        username: resetModalUser.username,
        tempPassword: resetNewPassword,
        mode: 'reset',
      });
      setShowInvitePwd(false);
      setResetModalUser(null);
      setResetNewPassword('');
    } catch (err) {
      setResetErr(err instanceof Error ? err.message : 'Паролата не можа да бъде нулирана.');
    } finally {
      setResettingPwd(false);
    }
  };

  const handleSaveOwnProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileErr('');
    const parsed = updateOwnProfileInputSchema.safeParse({
      fullName: profileFullName,
      username: profileUsername.trim().toLowerCase(),
      email: profileEmail,
      phone: profilePhone,
    });
    if (!parsed.success) {
      setProfileErr(parsed.error.issues[0]?.message ?? 'Проверете данните на профила.');
      return;
    }
    setSavingProfile(true);
    try {
      await updateOwnProfile({
        fullName: parsed.data.fullName,
        username: parsed.data.username.toLowerCase(),
        email: parsed.data.email,
        phone: parsed.data.phone,
      });
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Данните на профила не можаха да бъдат обновени.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangeOwnPassword = async (e: FormEvent) => {
    e.preventDefault();
    setOwnPwdErr('');
    if (ownNewPwd.length < 6) {
      setOwnPwdErr('Новата парола трябва да е поне 6 символа.');
      return;
    }
    if (ownNewPwd !== ownConfirmPwd) {
      setOwnPwdErr('Новата парола и повторението не съвпадат.');
      return;
    }
    setChangingOwnPwd(true);
    try {
      await changePassword(currentPwd, ownNewPwd);
      setCurrentPwd('');
      setOwnNewPwd('');
      setOwnConfirmPwd('');
    } catch (err) {
      setOwnPwdErr(err instanceof Error ? err.message : 'Паролата не можа да бъде сменена.');
    } finally {
      setChangingOwnPwd(false);
    }
  };

  const handleSaveGasUrl = async () => {
    const trimmed = gasUrl.trim();
    if (!trimmed) {
      setConfiguredApiUrl('');
      pushToast('info', 'Преминато към локален режим на работа.');
      return;
    }
    setTestingUrl(true);
    try {
      await crmApi.checkConnection(trimmed);
      setConfiguredApiUrl(trimmed);
      pushToast('success', 'Връзката с Google Drive (Apps Script) е запазена.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Връзката не можа да бъде потвърдена.');
    } finally {
      setTestingUrl(false);
    }
  };

  const handleBackupNow = async () => {
    setBackingUp(true);
    try {
      await triggerBackupNow();
      if (!getConfiguredApiUrl()) {
        const json = crmApi.exportLocalSnapshotJson();
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `F_CRM_Backup_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } finally {
      setBackingUp(false);
    }
  };

  const handlePushClick = async () => {
    const res = await onEnablePush();
    pushToast(res.ok ? 'success' : 'error', res.message);
  };

  const handleTestPushClick = async () => {
    setTestingPush(true);
    try {
      const res = await onSendTestPush();
      pushToast(res.ok ? 'success' : 'error', res.message);
    } finally {
      setTestingPush(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-zinc-900 dark:text-white">
            Управление и настройки
          </h1>
          <p className="text-xs text-zinc-500">
            {user?.fullName} · {user ? ROLE_LABELS[user.role] : ''} · F CRM v{APP_VERSION}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-zinc-900 dark:text-rose-300"
        >
          <LogOut className="h-4 w-4" />
          Изход
        </button>
      </div>

      {/* Tidy Settings Section Tabs (no features removed) */}
      <div
        role="tablist"
        aria-label="Секции с настройки"
        className="flex gap-1 rounded-2xl border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900/70"
      >
        {(
          [
            { id: 'account', label: 'Профил', icon: UserCog },
            {
              id: 'notifications',
              label: 'Известия',
              icon: BellRing,
              dot:
                pushState === 'granted'
                  ? 'bg-emerald-500'
                  : pushState === 'denied'
                    ? 'bg-rose-500'
                    : 'bg-zinc-400',
            },
            { id: 'team', label: 'Екип', icon: Users },
            { id: 'system', label: 'Система', icon: CloudUpload },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`settings-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`settings-panel-${tab.id}`}
              onClick={() => setSettingsTab(tab.id)}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold transition sm:flex-none sm:px-3.5 ${
                active
                  ? 'bg-[#111827] text-white shadow-xs dark:bg-[#F37321] dark:text-[#111827]'
                  : 'text-zinc-700 hover:bg-zinc-200/70 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#F37321] dark:text-[#111827]' : ''}`} />
              <span className="truncate">{tab.label}</span>
              {'dot' in tab && (
                <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${tab.dot}`} />
              )}
            </button>
          );
        })}
      </div>

      {/* Own Account Profile Settings (Available to Every User) */}
      {settingsTab === 'account' && (
      <section
        id="settings-panel-account"
        role="tabpanel"
        aria-labelledby="settings-tab-account"
        className="space-y-3 fcrm-card rounded-2xl p-4 shadow-xs "
      >
        <div className="flex items-center gap-2">
          <UserCog className="h-4 w-4 text-[#F37321]" />
          <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
            Данни за профила ми
          </h2>
        </div>

        <form onSubmit={handleSaveOwnProfile} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="own-profile-fullname"
              className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Име и фамилия
            </label>
            <input
              id="own-profile-fullname"
              type="text"
              value={profileFullName}
              onChange={(e) => setProfileFullName(e.target.value)}
              placeholder="напр. Иван Петров"
              required
              maxLength={100}
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-[#F37321] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="own-profile-username"
              className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Потребителско име (@таг)
            </label>
            <input
              id="own-profile-username"
              type="text"
              value={profileUsername}
              onChange={(e) => setProfileUsername(e.target.value)}
              placeholder="напр. ivan"
              required
              maxLength={40}
              autoCapitalize="none"
              autoCorrect="off"
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-[#F37321] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="own-profile-email"
              className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Имейл
            </label>
            <input
              id="own-profile-email"
              type="email"
              value={profileEmail}
              onChange={(e) => setProfileEmail(e.target.value)}
              placeholder="ime@flexi-home.eu"
              maxLength={120}
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-[#F37321] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="own-profile-phone"
              className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              WhatsApp / Телефон
            </label>
            <input
              id="own-profile-phone"
              type="tel"
              value={profilePhone}
              onChange={(e) => setProfilePhone(e.target.value)}
              placeholder="+359 8x xxx xxxx"
              maxLength={40}
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-[#F37321] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
            />
          </div>

          {profileErr && (
            <p role="alert" className="text-xs font-medium text-rose-600 sm:col-span-2 lg:col-span-4">
              {profileErr}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 lg:col-span-4">
            <p className="text-[11px] text-zinc-500">
              Ако промените потребителското име, текущата ви сесия остава активна; при следващо влизане използвайте новото име.
            </p>
            <button
              type="submit"
              disabled={savingProfile}
              aria-label="Запази данните на профила ми"
              className="kcrm-orange-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs disabled:opacity-60"
            >
              {savingProfile ? 'Запазване...' : 'Запази данните'}
            </button>
          </div>
        </form>
      </section>
      )}

      {/* Team & Role Management (Admin / Super Admin Only) */}
      {settingsTab === 'team' && isAdmin && (
        <section
          id="settings-panel-team"
          role="tabpanel"
          aria-labelledby="settings-tab-team"
          className="space-y-3 fcrm-card rounded-2xl p-4 shadow-xs "
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#F37321]" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Екип ({users.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setAddUserOpen((v) => !v)}
              aria-expanded={addUserOpen}
              className="kcrm-orange-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {addUserOpen ? 'Затвори формата' : 'Нов член'}
            </button>
          </div>

          {inviteCard && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/90 p-4 text-xs dark:border-emerald-800 dark:bg-emerald-950/40 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-emerald-950 dark:text-emerald-200">
                    {inviteCard.mode === 'created'
                      ? `${inviteCard.fullName} е създаден — Поканата за вход е готова`
                      : `Паролата на ${inviteCard.fullName} е нулирана — Актуални данни за вход`}
                  </p>
                  <p className="mt-0.5 text-[11px] text-emerald-800 dark:text-emerald-300">
                    Можете да копирате с един клик и да изпратите по WhatsApp или имейл. След затваряне на тази карта временната парола няма да се показва отново.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInviteCard(null)}
                  aria-label="Затвори картата с покана"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-emerald-800 hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3 rounded-lg bg-white/80 px-3 py-2 text-[11px] dark:bg-zinc-900/80">
                <span>
                  Потребител: <strong>@{inviteCard.username}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  Парола:{' '}
                  <strong className="font-mono">
                    {showInvitePwd ? inviteCard.tempPassword : '••••••••'}
                  </strong>
                  <button
                    type="button"
                    onClick={() => setShowInvitePwd((v) => !v)}
                    aria-label={showInvitePwd ? 'Скрий временната парола' : 'Покажи временната парола'}
                    className="rounded p-0.5 text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
                  >
                    {showInvitePwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyInvite(inviteCard)}
                  className="kcrm-orange-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Копирай линка и данните за вход
                </button>
              </div>
            </div>
          )}

          {addUserOpen && (
          <form onSubmit={handleCreateUser} className="space-y-3 rounded-xl bg-zinc-50 p-3.5 dark:bg-zinc-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                <UserPlus className="h-4 w-4 text-[#F37321]" /> Добави нов член на екипа
              </p>
              <button
                type="button"
                onClick={() => setNewPassword(generateStrongPassword(10))}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Dices className="h-3.5 w-3.5 text-[#F37321]" />
                Генерирай силна парола
              </button>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              <input
                type="text"
                required
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="Име и фамилия *"
                aria-label="Име и фамилия на новия потребител"
                className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
              />
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Потребителско име * (напр. ivan)"
                aria-label="Ново потребителско име"
                className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
              />
              <PasswordInput
                value={newPassword}
                onChange={setNewPassword}
                required
                autoComplete="new-password"
                placeholder="Начална парола * (мин. 6)"
                ariaLabel="Начална парола"
              />
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Имейл (за напомняния)"
                aria-label="Имейл на новия потребител"
                className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
              />
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="WhatsApp / Телефон (+359 8x...)"
                aria-label="WhatsApp телефон на новия потребител"
                maxLength={40}
                className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
              />
              <select
                aria-label="Роля на потребителя"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-900"
              >
                <option value="SALES">Търговски представител</option>
                <option value="ADMIN">Администратор</option>
                <option value="VIEWER">Наблюдател (само четене)</option>
              </select>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-900">
                <input
                  type="checkbox"
                  checked={newRole === 'ADMIN' || newCanViewCosts}
                  disabled={newRole === 'ADMIN'}
                  onChange={(e) => setNewCanViewCosts(e.target.checked)}
                  className="accent-[#F37321]"
                />
                Може да вижда себестойност
              </label>
            </div>
            {userFormErr && <p className="text-xs font-semibold text-rose-600">{userFormErr}</p>}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creatingUser}
                className="kcrm-orange-btn rounded-xl px-4 py-2 text-xs disabled:opacity-60"
              >
                {creatingUser ? 'Създаване...' : 'Създай потребител'}
              </button>
            </div>
          </form>
          )}

          <div className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {users.map((u) => {
              const actionsOpen = expandedMemberId === u.id;
              return (
              <div
                key={u.id}
                className="bg-white p-3 text-xs dark:bg-zinc-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-zinc-900 dark:text-white">
                      {u.fullName}{' '}
                      <span className="font-normal text-zinc-500">(@{u.username})</span>
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {ROLE_LABELS[u.role]} · {u.canViewCosts ? 'Себестойност ✓' : 'Себестойност скрита'}
                      {u.phone ? ` · ${u.phone}` : ''}
                      {!u.active ? ' · НЕАКТИВЕН' : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {u.phone && u.id !== user?.id && (
                      <a
                        href={buildWhatsAppUrl(
                          u.phone,
                          `Здравейте, ${u.fullName.split(' ')[0]}, пиша от F CRM:`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Отвори WhatsApp чат с ${u.fullName}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">WhatsApp</span>
                      </a>
                    )}
                    {(u.role !== 'SUPER_ADMIN' || user?.role === 'SUPER_ADMIN') && (
                      <button
                        type="button"
                        onClick={() => openEditUserModal(u)}
                        aria-label={`Редактирай профила на ${u.fullName}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#F37321]" />
                        <span className="hidden sm:inline">Редактирай</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedMemberId(actionsOpen ? null : u.id)}
                      aria-expanded={actionsOpen}
                      aria-label={`Още действия за ${u.fullName}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <span>Още</span>
                      {actionsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {actionsOpen && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-zinc-100 pt-2.5 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => void handleCopyQuickLink(u.fullName, u.username)}
                    aria-label={`Копирай линка за вход за ${u.fullName}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Линк за покана
                  </button>

                  {u.role !== 'SUPER_ADMIN' && (
                    <>
                      <select
                        aria-label={`Смени ролята на ${u.fullName}`}
                        value={u.role}
                        onChange={(e) =>
                          void updateUser({
                            id: u.id,
                            role: e.target.value as UserRole,
                            canViewCosts: e.target.value === 'ADMIN' ? true : u.canViewCosts,
                          })
                        }
                        className="rounded-lg border border-zinc-300 bg-white px-2 py-1 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        {canAssignRole(user, 'ADMIN') && <option value="ADMIN">Администратор</option>}
                        <option value="SALES">Продажби</option>
                        <option value="VIEWER">Наблюдател</option>
                      </select>

                      {u.role !== 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() => void updateUser({ id: u.id, canViewCosts: !u.canViewCosts })}
                          className="rounded-lg border border-zinc-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                        >
                          {u.canViewCosts ? 'Скрий себестойност' : 'Дай достъп до себестойност'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setResetErr('');
                          setResetNewPassword('');
                          setResetModalUser({ id: u.id, fullName: u.fullName, username: u.username });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Нулирай парола
                      </button>

                      <button
                        type="button"
                        onClick={() => void updateUser({ id: u.id, active: !u.active })}
                        className="rounded-lg border border-zinc-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      >
                        {u.active ? 'Деактивирай' : 'Активирай'}
                      </button>
                    </>
                  )}
                </div>
                )}
              </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Team Directory for Non-Admin Users */}
      {settingsTab === 'team' && !isAdmin && (
        <section
          id="settings-panel-team"
          role="tabpanel"
          aria-labelledby="settings-tab-team"
          aria-label="WhatsApp указател на екипа"
          className="space-y-3 fcrm-card rounded-2xl p-4 shadow-xs "
        >
          <div className="flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
              Указател на екипа
            </h2>
          </div>
          {users.filter((u) => u.active && u.id !== user?.id).length === 0 ? (
            <p className="text-xs text-zinc-500">
              Все още няма други активни членове на екипа.
            </p>
          ) : (
          <div className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {users
              .filter((u) => u.active && u.id !== user?.id)
              .map((u) => {
                const telHref = u.phone ? u.phone.replace(/[^\d+*#]/g, '') : '';
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 text-xs dark:bg-zinc-900"
                  >
                    <div>
                      <p className="font-bold text-zinc-900 dark:text-white">
                        {u.fullName}{' '}
                        <span className="font-normal text-zinc-500">(@{u.username})</span>
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {ROLE_LABELS[u.role]}
                        {u.phone ? ` · ${u.phone}` : ' · Няма добавен номер'}
                      </p>
                    </div>
                    {u.phone && (
                      <div className="flex items-center gap-1.5">
                        {telHref && (
                          <a
                            href={`tel:${telHref}`}
                            aria-label={`Обади се на ${u.fullName}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                          >
                            <Phone className="h-3.5 w-3.5" />
                            Обади се
                          </a>
                        )}
                        <a
                          href={buildWhatsAppUrl(
                            u.phone,
                            `Здравейте, ${u.fullName.split(' ')[0]}, пиша от F CRM:`,
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Отвори WhatsApp чат с ${u.fullName}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
          )}
        </section>
      )}

      {/* Own Password Change (All Signed-In Users) */}
      {settingsTab === 'account' && (
      <section className="fcrm-card rounded-2xl shadow-xs ">
        <button
          type="button"
          onClick={() => setPasswordOpen((v) => !v)}
          aria-expanded={passwordOpen}
          className="flex w-full items-center justify-between gap-2 p-4 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white">
            <Lock className="h-4 w-4 text-[#F37321]" />
            Смени паролата ми
          </span>
          {passwordOpen ? (
            <ChevronUp className="h-4 w-4 text-zinc-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-500" />
          )}
        </button>
        {passwordOpen && (
        <form onSubmit={handleChangeOwnPassword} className="grid gap-2.5 border-t border-zinc-100 p-4 pt-3 sm:grid-cols-3 dark:border-zinc-800">
          <PasswordInput
            value={currentPwd}
            onChange={setCurrentPwd}
            required
            autoComplete="current-password"
            placeholder="Текуща парола *"
            ariaLabel="Текуща парола"
          />
          <PasswordInput
            value={ownNewPwd}
            onChange={setOwnNewPwd}
            required
            autoComplete="new-password"
            placeholder="Нова парола * (мин. 6)"
            ariaLabel="Нова парола"
          />
          <PasswordInput
            value={ownConfirmPwd}
            onChange={setOwnConfirmPwd}
            required
            autoComplete="new-password"
            placeholder="Нова парола (отново) *"
            ariaLabel="Повтори новата парола"
          />
          {ownPwdErr && (
            <p className="sm:col-span-3 text-xs font-semibold text-rose-600">{ownPwdErr}</p>
          )}
          <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-zinc-500">
              Сесиите ви на други устройства ще бъдат затворени от съображения за сигурност.
            </p>
            <button
              type="submit"
              disabled={changingOwnPwd}
              className="rounded-xl bg-[#111827] px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {changingOwnPwd ? 'Обновяване...' : 'Обнови паролата'}
            </button>
          </div>
        </form>
        )}
      </section>
      )}

      {/* Mobile PWA Install & Lock-Screen Push Notifications */}
      {settingsTab === 'notifications' && (
      <section
        id="settings-panel-notifications"
        role="tabpanel"
        aria-labelledby="settings-tab-notifications"
        className="space-y-3 fcrm-card rounded-2xl p-4 shadow-xs "
      >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[#F37321]" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Известия и инсталиране на телефон
              </h2>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                pushState === 'granted'
                  ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200'
                  : pushState === 'denied'
                    ? 'bg-rose-100 text-rose-900 dark:bg-rose-950/70 dark:text-rose-200'
                    : 'bg-amber-100 text-amber-950 dark:bg-amber-950/70 dark:text-amber-200'
              }`}
            >
              {pushState === 'granted'
                ? 'Активни'
                : pushState === 'denied'
                  ? 'Блокирани'
                  : pushState === 'unsupported'
                    ? 'Не се поддържа'
                    : 'Изключени'}
            </span>
          </div>

          <p className="text-xs text-zinc-500">
            Съобщенията в чата, @споменаванията и коментарите по бележки пристигат веднага на телефона ви.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handlePushClick()}
              className="kcrm-orange-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
            >
              <BellRing className="h-3.5 w-3.5" />
              {pushState === 'granted' ? 'Активни (Обнови)' : 'Включи известията'}
            </button>

            <button
              type="button"
              disabled={testingPush}
              onClick={() => void handleTestPushClick()}
              aria-label="Изпрати тестово известие до това устройство"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <BellRing className="h-3.5 w-3.5 text-[#F37321]" />
              {testingPush ? 'Изпращане...' : 'Изпрати тест'}
            </button>

            {canInstallPwa && (
              <button
                type="button"
                onClick={() => void onInstallPwa()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111827] px-3.5 py-2 text-xs font-bold text-white hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5 text-[#F37321]" />
                Инсталирай приложението
              </button>
            )}
          </div>

          <details className="rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
            <summary className="cursor-pointer font-semibold text-zinc-800 dark:text-zinc-200">
              Стъпки за инсталиране на iPhone (iOS)
            </summary>
            <div className="mt-2 space-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
              <p>1. В Safari изберете <strong>Споделяне</strong> → <strong>&quot;Добави на началния екран&quot;</strong>.</p>
              <p>2. Отворете от иконата <strong>F CRM</strong> на началния екран и натиснете <strong>Включи известията</strong>.</p>
            </div>
          </details>
        </section>
      )}

        {/* Google Drive Sync & Automatic Nightly Backup */}
      {settingsTab === 'system' && (
        <section
          id="settings-panel-system"
          role="tabpanel"
          aria-labelledby="settings-tab-system"
          className="space-y-3 fcrm-card rounded-2xl p-4 shadow-xs "
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CloudUpload className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Резервно копие в Google Drive
              </h2>
            </div>
            {isAdmin && (
              <button
                type="button"
                disabled={backingUp}
                onClick={() => void handleBackupNow()}
                className="kcrm-orange-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs disabled:opacity-60"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                {backingUp ? 'Архивиране...' : 'Архивирай сега'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3 py-2.5 text-xs dark:bg-zinc-950">
            <span className="text-zinc-600 dark:text-zinc-300">
              {backupStatus.autoSchedule} · Последно:{' '}
              <strong>
                {backupStatus.lastBackupAt
                  ? new Date(backupStatus.lastBackupAt).toLocaleString('bg-BG')
                  : 'Все още няма'}
              </strong>
            </span>
            {backupStatus.lastBackupUrl && (
              <a
                href={backupStatus.lastBackupUrl}
                target="_blank"
                rel="noreferrer"
                className="kcrm-orange-text inline-flex items-center gap-1 font-semibold hover:underline"
              >
                Отвори <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          {isAdmin && (
            <div className="border-t border-zinc-100 pt-2.5 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setApiUrlOpen((v) => !v)}
                aria-expanded={apiUrlOpen}
                className="flex w-full items-center justify-between text-xs font-semibold text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5" /> Разширени: API връзка
                </span>
                {apiUrlOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {apiUrlOpen && (
                <div className="mt-2 flex gap-2">
                  <input
                    id="settings-gas-url"
                    type="url"
                    value={gasUrl}
                    onChange={(e) => setGasUrl(e.target.value)}
                    aria-label="Apps Script Web App URL"
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <button
                    type="button"
                    disabled={testingUrl}
                    onClick={() => void handleSaveGasUrl()}
                    className="rounded-xl bg-[#111827] px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    {testingUrl ? '...' : 'Запази'}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Bulk Data Import (moved from Dashboard/Customers into Settings > System) */}
      {settingsTab === 'system' && canWrite(user) && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-[#273244] dark:bg-[#181E29]">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Импорт на данни
              </h2>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Качете списък с клиенти от файл Excel (.xlsx / .xls) или CSV.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenExcelImport}
            aria-label="Импортирай клиенти от Excel или CSV файл"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Импорт Excel
          </button>
        </section>
      )}

      {/* Changelog History (latest shown, older collapsed) */}
      {settingsTab === 'system' && (
      <section className="space-y-2.5 fcrm-card rounded-2xl p-4 shadow-xs ">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#F37321]" />
            <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
              История на версиите
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('fcrm:start-tour'))}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:border-[#F37321] hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            >
              <Sparkles className="h-3 w-3 text-[#F37321]" />
              <span>Обиколка на новостите</span>
            </button>
            {CHANGELOG_RELEASES.length > 1 && (
            <button
              type="button"
              onClick={() => setShowAllChangelog((v) => !v)}
              aria-expanded={showAllChangelog}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <span>{showAllChangelog ? 'Свий' : `Всички (${CHANGELOG_RELEASES.length})`}</span>
              {showAllChangelog ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
            )}
          </div>
        </div>
        {(showAllChangelog ? CHANGELOG_RELEASES : CHANGELOG_RELEASES.slice(0, 1)).map((rel) => (
          <div key={rel.version} className="space-y-1.5 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-950">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-zinc-900 dark:text-white">{rel.title}</span>
              <span className="shrink-0 text-[11px] text-zinc-500">{rel.releasedAt}</span>
            </div>
            <ul className="space-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
              {rel.highlights.map((h, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[#F37321]" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      )}

      {/* Edit Team Member Profile Modal */}
      <Modal
        open={Boolean(editModalUser)}
        onClose={() => setEditModalUser(null)}
        title={editModalUser ? `${editModalUser.fullName} — Редактиране на профил` : 'Редактиране на профил'}
        subtitle="Актуализирайте показваното име, потребителското име (@таг) и имейл адреса на члена от екипа."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmitEditUser} className="space-y-3">
          <div>
            <label
              htmlFor="edit-member-fullname"
              className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Име и фамилия
            </label>
            <input
              id="edit-member-fullname"
              type="text"
              required
              maxLength={100}
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="edit-member-username"
              className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Потребителско име (@таг)
            </label>
            <input
              id="edit-member-username"
              type="text"
              required
              maxLength={40}
              autoCapitalize="none"
              autoCorrect="off"
              value={editUsername}
              onChange={(e) => setEditUsername(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="edit-member-email"
              className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Имейл
            </label>
            <input
              id="edit-member-email"
              type="email"
              maxLength={120}
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="edit-member-phone"
              className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              WhatsApp / Телефон
            </label>
            <input
              id="edit-member-phone"
              type="tel"
              maxLength={40}
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              placeholder="+359 8x xxx xxxx"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          {editErr && <p role="alert" className="text-xs font-semibold text-rose-600">{editErr}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditModalUser(null)}
              className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Отказ
            </button>
            <button
              type="submit"
              disabled={savingEditUser}
              aria-label="Запази профила на члена от екипа"
              className="kcrm-orange-btn rounded-xl px-4 py-2 text-xs disabled:opacity-60"
            >
              {savingEditUser ? 'Запазване...' : 'Запази'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset User Password Modal */}
      <Modal
        open={Boolean(resetModalUser)}
        onClose={() => setResetModalUser(null)}
        title={resetModalUser ? `${resetModalUser.fullName} — Нулиране на парола` : 'Нулиране на парола'}
        subtitle="Активните сесии на потребителя ще бъдат затворени и ще се зададе нова временна парола."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmitResetPwd} className="space-y-3.5">
          <div className="flex items-center justify-between">
            <label htmlFor="reset-user-pwd" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Нова парола (поне 6 символа)
            </label>
            <button
              type="button"
              onClick={() => setResetNewPassword(generateStrongPassword(10))}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Dices className="h-3.5 w-3.5 text-[#F37321]" />
              Генерирай парола
            </button>
          </div>
          <PasswordInput
            id="reset-user-pwd"
            value={resetNewPassword}
            onChange={setResetNewPassword}
            required
            autoComplete="new-password"
            placeholder="Нова временна парола..."
            ariaLabel="Нова парола за нулиране на потребителя"
          />
          {resetErr && <p className="text-xs font-semibold text-rose-600">{resetErr}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setResetModalUser(null)}
              className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Отказ
            </button>
            <button
              type="submit"
              disabled={resettingPwd}
              className="kcrm-orange-btn rounded-xl px-4 py-2 text-xs disabled:opacity-60"
            >
              {resettingPwd ? 'Нулиране...' : 'Нулирай паролата'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
