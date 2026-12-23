import { useCallback, useEffect, useRef, useState } from 'react';
import { APP_VERSION, CHANGELOG_RELEASES } from '@/domain/constants';
import { crmApi, getConfiguredApiUrl, syncSwAuthMeta } from '@/data/apiClient';
import { base64UrlDecode } from '@/domain/vapidCrypto';
import type { ChangelogRelease } from '@/types/crm';

const LS_SEEN_VERSION = 'fcrm_seen_version';
const LS_DISMISSED_BANNER_VERSION = 'fcrm_dismissed_banner_version';
const LS_INSTALL_BANNER_DISMISSED = 'fcrm_install_banner_dismissed';
const FOCUS_CHECK_THROTTLE_MS = 5 * 60 * 1000;

export function compareVersions(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function cleanUpdateQueryParams(): void {
  if (typeof window === 'undefined' || typeof window.history?.replaceState !== 'function') return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('_v') || url.searchParams.has('_t')) {
      url.searchParams.delete('_v');
      url.searchParams.delete('_t');
      const cleaned = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, '', cleaned);
    }
  } catch {
    // Ignore invalid URL contexts
  }
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const mq =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  return Boolean(mq || nav.standalone);
}

function detectIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function detectMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  return detectIos() || /android|mobile/i.test(navigator.userAgent || '');
}

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function arraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function detectPushSupport(): 'unsupported' | 'default' | 'granted' | 'denied' {
  if (
    typeof Notification === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    typeof window === 'undefined' ||
    !('PushManager' in window)
  ) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function usePwaUpdates(vapidPublicKey: string, userId?: string | null) {
  const [whatsNewRelease, setWhatsNewRelease] = useState<ChangelogRelease | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => detectStandalone());
  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(
    () => readStorage(LS_INSTALL_BANNER_DISMISSED) === '1',
  );
  const isIos = detectIos();
  const isMobile = detectMobile();
  const [pushState, setPushState] = useState<'unsupported' | 'default' | 'granted' | 'denied'>(
    () => detectPushSupport(),
  );
  const remoteVersionRef = useRef<string | null>(null);
  const lastRemoteCheckRef = useRef<number>(0);
  const syncedPushKeyRef = useRef<string>('');

  useEffect(() => {
    cleanUpdateQueryParams();

    const seen = readStorage(LS_SEEN_VERSION);
    if (!seen || compareVersions(APP_VERSION, seen) > 0) {
      setWhatsNewRelease(CHANGELOG_RELEASES[0] ?? null);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    let regRef: ServiceWorkerRegistration | null = null;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('./sw.js', { scope: './' })
        .then((reg) => {
          regRef = reg;
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                const remoteVer = remoteVersionRef.current;
                if (
                  remoteVer &&
                  compareVersions(remoteVer, APP_VERSION) > 0 &&
                  readStorage(LS_DISMISSED_BANNER_VERSION) !== remoteVer
                ) {
                  setUpdateReady(true);
                }
              }
            });
          });
        })
        .catch(() => undefined);
    }

    const checkRemoteVersion = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastRemoteCheckRef.current < FOCUS_CHECK_THROTTLE_MS) {
        return;
      }
      lastRemoteCheckRef.current = now;
      try {
        const res = await fetch(`./version.json?ts=${now}`, { cache: 'no-store' });
        if (!res.ok) return;
        const remote = (await res.json()) as ChangelogRelease;
        if (remote.version && compareVersions(remote.version, APP_VERSION) > 0) {
          remoteVersionRef.current = remote.version;
          const dismissedBanner = readStorage(LS_DISMISSED_BANNER_VERSION);
          if (dismissedBanner !== remote.version) {
            setUpdateReady(true);
          }
          const currentSeen = readStorage(LS_SEEN_VERSION);
          if (!currentSeen || compareVersions(remote.version, currentSeen) > 0) {
            setWhatsNewRelease(remote);
          }
          if (regRef) void regRef.update();
        }
      } catch {
        // Offline or local dev server
      }
    };

    const onFocus = () => {
      setPushState(detectPushSupport());
      void checkRemoteVersion(false);
    };
    void checkRemoteVersion(true);
    window.addEventListener('focus', onFocus);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const ensureDevicePushSubscribed = useCallback(async (): Promise<{
    endpoint: string;
    p256dh: string;
    auth: string;
  } | null> => {
    if (!vapidPublicKey || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return null;
    }
    syncSwAuthMeta();
    const reg = await navigator.serviceWorker.ready;
    const expectedKey = base64UrlDecode(vapidPublicKey);
    let sub = await reg.pushManager.getSubscription();
    if (sub) {
      const existingKeyBuf = sub.options?.applicationServerKey;
      if (existingKeyBuf) {
        const existingBytes = new Uint8Array(existingKeyBuf);
        if (!arraysEqual(existingBytes, expectedKey)) {
          await sub.unsubscribe().catch(() => false);
          sub = null;
        }
      }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedKey.buffer as ArrayBuffer,
      });
    }
    const json = sub.toJSON();
    const record = {
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh ?? '',
      auth: json.keys?.auth ?? '',
    };
    await crmApi.savePushSubscription(record);
    return record;
  }, [vapidPublicKey]);

  // Automatically keep device Web Push subscription synced to the signed-in user once permission is granted
  useEffect(() => {
    if (!userId) {
      syncedPushKeyRef.current = '';
      return;
    }
    syncSwAuthMeta();
    if (pushState !== 'granted' || !vapidPublicKey || !getConfiguredApiUrl()) return;
    let cancelled = false;
    void (async () => {
      try {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
        const reg = await navigator.serviceWorker.ready;
        const existing = await reg.pushManager.getSubscription();
        const candidateKey = `${userId}:${existing?.endpoint ?? 'new'}:${vapidPublicKey.slice(0, 12)}`;
        if (existing && syncedPushKeyRef.current === candidateKey) return;
        const saved = await ensureDevicePushSubscribed();
        if (!cancelled && saved) {
          syncedPushKeyRef.current = `${userId}:${saved.endpoint}:${vapidPublicKey.slice(0, 12)}`;
        }
      } catch {
        // Silent retry on next login/focus or manual tap
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, vapidPublicKey, pushState, ensureDevicePushSubscribed]);

  const dismissInstallBanner = useCallback(() => {
    writeStorage(LS_INSTALL_BANNER_DISMISSED, '1');
    setInstallBannerDismissed(true);
  }, []);

  const dismissWhatsNew = useCallback(() => {
    const seenTarget = whatsNewRelease?.version ?? remoteVersionRef.current ?? APP_VERSION;
    const prevSeen = readStorage(LS_SEEN_VERSION);
    const nextSeen =
      prevSeen && compareVersions(prevSeen, seenTarget) > 0 ? prevSeen : seenTarget;
    writeStorage(LS_SEEN_VERSION, nextSeen);
    setWhatsNewRelease(null);
  }, [whatsNewRelease]);

  const dismissUpdateBanner = useCallback(() => {
    const targetVersion = remoteVersionRef.current ?? whatsNewRelease?.version ?? APP_VERSION;
    writeStorage(LS_DISMISSED_BANNER_VERSION, targetVersion);
    setUpdateReady(false);
  }, [whatsNewRelease]);

  const applyUpdateNow = useCallback(async () => {
    const targetVersion = remoteVersionRef.current ?? whatsNewRelease?.version ?? APP_VERSION;
    writeStorage(LS_SEEN_VERSION, targetVersion);
    writeStorage(LS_DISMISSED_BANNER_VERSION, targetVersion);
    setUpdateReady(false);
    setWhatsNewRelease(null);

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      await reg?.update().catch(() => undefined);
    }
    if ('caches' in window && navigator.onLine !== false) {
      const keys = await caches.keys().catch(() => [] as string[]);
      await Promise.all(
        keys
          .filter((key) => key.startsWith('f-crm-'))
          .map((key) => caches.delete(key).catch(() => false)),
      );
    }

    // Bypass GitHub Pages HTTP max-age=600 cache on index.html with a one-time cache-busting query
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('_v', targetVersion);
      nextUrl.searchParams.set('_t', String(Date.now()));
      window.location.replace(nextUrl.toString());
    } catch {
      window.location.reload();
    }
  }, [whatsNewRelease]);

  const triggerInstallPrompt = useCallback(async () => {
    if (!installPrompt) return false;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      return true;
    }
    return false;
  }, [installPrompt]);

  const enablePushNotifications = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (
      typeof Notification === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      return {
        ok: false,
        message: isIos
          ? 'За известия на iPhone в Safari изберете Споделяне → „Добавяне към началния екран“ и отворете приложението от началния екран.'
          : 'Този браузър не поддържа Push известия.',
      };
    }
    const permission = await Notification.requestPermission();
    setPushState(permission);
    if (permission !== 'granted') {
      return {
        ok: false,
        message:
          permission === 'denied'
            ? 'Разрешението за известия е блокирано в браузъра. Разрешете известията за F CRM от настройките на телефона/браузъра.'
            : 'Не е дадено разрешение за известия.',
      };
    }

    if (!vapidPublicKey) {
      return {
        ok: true,
        message: 'Известията в браузъра са включени (за Push при заключен екран е нужна връзка с Google Drive Apps Script).',
      };
    }

    try {
      const saved = await ensureDevicePushSubscribed();
      if (saved && userId) {
        syncedPushKeyRef.current = `${userId}:${saved.endpoint}:${vapidPublicKey.slice(0, 12)}`;
      }
      return { ok: true, message: 'Телефонните известия са включени! Съобщенията от екипа ще пристигат веднага на екрана ви.' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Неуспешно създаване на Push абонамент.',
      };
    }
  }, [vapidPublicKey, isIos, ensureDevicePushSubscribed, userId]);

  const sendTestPushNotification = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    if (pushState !== 'granted') {
      const enabled = await enablePushNotifications();
      if (!enabled.ok) return enabled;
    } else if (vapidPublicKey && getConfiguredApiUrl()) {
      await ensureDevicePushSubscribed().catch(() => null);
    }

    if (!getConfiguredApiUrl()) {
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready;
          await reg.showNotification('Тестово известие на F CRM', {
            body: 'Известията са активни.',
            icon: 'icon-192.png',
            badge: 'icon-192.png',
            tag: `fcrm-test-${Date.now()}`,
            data: { route: '/general-chat' },
          });
        }
        await crmApi.sendTestPush();
        return { ok: true, message: 'Тестовото известие беше изпратено до това устройство.' };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Тестовото известие не можа да бъде показано.',
        };
      }
    }

    try {
      const res = await crmApi.sendTestPush();
      if (res.subscriptionCount === 0) {
        return {
          ok: false,
          message: 'Няма намерен регистриран абонамент на устройство. Първо натиснете „Включи телефонните известия“.',
        };
      }
      if (res.sentCount > 0) {
        const statusLabel = res.statuses.length ? `HTTP ${res.statuses.join(', ')}` : 'HTTP 201';
        if (res.encryptedCount > 0) {
          return {
            ok: true,
            message: `Тестовото известие е изпратено криптирано до ${res.sentCount} устройства (${statusLabel}).`,
          };
        }
        const errPart =
          res.encryptErrors && res.encryptErrors.length > 0
            ? ` · ${res.encryptErrors[0]}`
            : '';
        return {
          ok: true,
          message: `Тестовото известие е изпратено чрез резервен некриптиран канал (${statusLabel}${errPart}).`,
        };
      }
      return {
        ok: false,
        message: `Push сървърът не успя да достави известието (код: ${res.statuses.join(', ') || '0'}). Обновете абонамента чрез „Известията са активни (Обнови)“ и опитайте отново.`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Тестовото известие не можа да бъде изпратено.',
      };
    }
  }, [pushState, enablePushNotifications, vapidPublicKey, ensureDevicePushSubscribed]);

  const canShowInstallBanner =
    !isStandalone && !installBannerDismissed && (Boolean(installPrompt) || isIos || isMobile);

  return {
    whatsNewRelease,
    updateReady,
    installPrompt,
    isStandalone,
    isIos,
    canShowInstallBanner,
    pushState,
    dismissWhatsNew,
    dismissUpdateBanner,
    dismissInstallBanner,
    applyUpdateNow,
    triggerInstallPrompt,
    enablePushNotifications,
    sendTestPushNotification,
  };
}
