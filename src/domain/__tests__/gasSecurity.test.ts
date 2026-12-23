import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

interface MockSheet {
  name: string;
  rows: unknown[][];
  getName(): string;
  getLastRow(): number;
  setFrozenRows(n: number): void;
  appendRow(row: unknown[]): void;
  deleteRow(rowNumber: number): void;
  getDataRange(): { getValues(): unknown[][] };
  getRange(row: number, col: number, numRows: number, numCols: number): {
    setValues(values: unknown[][]): void;
  };
}

interface GasHarness {
  ctx: Record<string, unknown>;
  sheets: Map<string, MockSheet>;
  props: Map<string, string>;
  cache: Map<string, string>;
  pushFetchCalls: Array<{
    url: string;
    headers: Record<string, string>;
    contentType?: string;
    payload?: unknown;
  }>;
  setPushResponseCode(code: number): void;
  source: string;
}

function createGasHarness(): GasHarness {
  const codePath = path.resolve(__dirname, '../../../gas/Code.gs');
  const source = fs.readFileSync(codePath, 'utf8');

  const sheets = new Map<string, MockSheet>();
  const props = new Map<string, string>();
  const cache = new Map<string, string>();
  const pushFetchCalls: Array<{
    url: string;
    headers: Record<string, string>;
    contentType?: string;
    payload?: unknown;
  }> = [];
  let pushResponseCode = 201;

  // Emulate Google Sheets behavior: a single leading apostrophe marks text and is stripped on read
  const stripLeadingSheetQuote = (v: unknown): unknown => {
    if (typeof v === 'string' && v.startsWith("'")) return v.slice(1);
    return v;
  };

  const makeSheet = (name: string): MockSheet => {
    const rows: unknown[][] = [];
    return {
      name,
      rows,
      getName: () => name,
      getLastRow: () => rows.length,
      setFrozenRows: () => {},
      appendRow: (row: unknown[]) => {
        rows.push([...row]);
      },
      deleteRow: (rowNumber: number) => {
        rows.splice(rowNumber - 1, 1);
      },
      getDataRange: () => ({
        getValues: () => rows.map((r) => r.map(stripLeadingSheetQuote)),
      }),
      getRange: (row: number, col: number, numRows: number, numCols: number) => ({
        setValues: (values: unknown[][]) => {
          for (let r = 0; r < numRows; r++) {
            const targetRow = row - 1 + r;
            while (rows.length <= targetRow) rows.push([]);
            for (let c = 0; c < numCols; c++) {
              rows[targetRow][col - 1 + c] = values[r][c];
            }
          }
        },
      }),
    };
  };

  const mockSpreadsheet = {
    getId: () => 'ss_test_1',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/ss_test_1',
    getSheetByName: (name: string) => sheets.get(name) ?? null,
    insertSheet: (name: string) => {
      const sh = makeSheet(name);
      sheets.set(name, sh);
      return sh;
    },
    getSheets: () => Array.from(sheets.values()),
    deleteSheet: (sh: MockSheet) => {
      sheets.delete(sh.name);
    },
  };

  const makeFolder = (id: string, name: string) => {
    const children = new Map<string, ReturnType<typeof makeFolder>>();
    const folder = {
      id,
      name,
      getId: () => id,
      getUrl: () => `https://drive.google.com/drive/folders/${id}`,
      getFoldersByName: (childName: string) => {
        const hit = children.get(childName);
        let returned = false;
        return {
          hasNext: () => Boolean(hit && !returned),
          next: () => {
            returned = true;
            return hit!;
          },
        };
      },
      createFolder: (childName: string) => {
        const child = makeFolder(`fld_${childName}_${children.size}`, childName);
        children.set(childName, child);
        return child;
      },
      addFile: () => {},
      removeFile: () => {},
      createFile: (blobOrName: { name?: string; bytes?: number[]; mime?: string } | string) => {
        const fname = typeof blobOrName === 'string' ? blobOrName : blobOrName.name ?? 'file';
        const fileId = `drv_${fname}`;
        storedFiles.set(fileId, {
          name: fname,
          mime: typeof blobOrName === 'string' ? 'text/plain' : blobOrName.mime ?? 'application/octet-stream',
          bytes: typeof blobOrName === 'string' ? Array.from(Buffer.from(blobOrName, 'utf8')) : (blobOrName.bytes ?? []),
        });
        return {
          getId: () => fileId,
          getUrl: () => `https://drive.google.com/file/d/${fileId}/view`,
          getDateCreated: () => new Date(),
          setTrashed: () => {},
        };
      },
      getFiles: () => ({ hasNext: () => false, next: () => null }),
    };
    return folder;
  };

  const rootFolder = makeFolder('root', 'My Drive');
  const foldersById = new Map<string, ReturnType<typeof makeFolder>>([['root', rootFolder]]);
  const storedFiles = new Map<string, { name: string; mime: string; bytes: number[] }>([
    ['ss_test_1', { name: 'F_CRM_Database', mime: 'application/vnd.google-apps.spreadsheet', bytes: [] }],
  ]);
  const getOrCreateFolderProxy = (id: string) => {
    let f = foldersById.get(id);
    if (!f) {
      f = makeFolder(id, id);
      foldersById.set(id, f);
    }
    return f;
  };

  const sandbox: Record<string, unknown> = {
    console,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    BigInt,
    Error,
    RegExp,
    isNaN,
    Logger: { log: () => {} },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props.get(k) ?? null,
        setProperty: (k: string, v: string) => props.set(k, String(v)),
        setProperties: (obj: Record<string, string>) => {
          Object.entries(obj).forEach(([k, v]) => props.set(k, String(v)));
        },
        deleteProperty: (k: string) => props.delete(k),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cache.get(k) ?? null,
        put: (k: string, v: string) => cache.set(k, String(v)),
        remove: (k: string) => cache.delete(k),
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {},
      }),
    },
    SpreadsheetApp: {
      create: () => mockSpreadsheet,
      openById: () => mockSpreadsheet,
    },
    DriveApp: {
      getRootFolder: () => rootFolder,
      getFolderById: (id: string) => getOrCreateFolderProxy(id),
      getFileById: (id: string) => {
        const f = storedFiles.get(id);
        if (!f) throw new Error('Drive file not found: ' + id);
        return {
          getName: () => f.name,
          getMimeType: () => f.mime,
          getBlob: () => ({
            name: f.name,
            mime: f.mime,
            bytes: f.bytes,
            getBytes: () => f.bytes,
            setName(nextName: string) {
              this.name = nextName;
              return this;
            },
          }),
        };
      },
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({
        timeBased: () => ({
          everyDays: () => ({ atHour: () => ({ create: () => {} }) }),
          everyMinutes: () => ({ create: () => {} }),
        }),
      }),
    },
    MimeType: { PLAIN_TEXT: 'text/plain' },
    Session: {
      getActiveUser: () => ({ getEmail: () => 'owner@flexi-home.eu' }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt: string) => ({
        txt,
        setMimeType() {
          return this;
        },
      }),
    },
    UrlFetchApp: {
      fetch: (
        url: string,
        opts: { headers?: Record<string, string>; contentType?: string; payload?: unknown },
      ) => {
        pushFetchCalls.push({
          url,
          headers: opts?.headers ?? {},
          contentType: opts?.contentType,
          payload: opts?.payload,
        });
        return { getResponseCode: () => pushResponseCode };
      },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_alg: string, input: string) => {
        const buf = crypto.createHash('sha256').update(input, 'utf8').digest();
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      base64Decode: (b64: string) => Array.from(Buffer.from(b64, 'base64'), (b) => (b > 127 ? b - 256 : b)),
      base64DecodeWebSafe: (b64u: string) => {
        const std = b64u.replace(/-/g, '+').replace(/_/g, '/');
        const pad = '='.repeat((4 - (std.length % 4)) % 4);
        return Array.from(Buffer.from(std + pad, 'base64'), (b) => (b > 127 ? b - 256 : b));
      },
      base64EncodeWebSafe: (data: string | number[]) => {
        const buf =
          typeof data === 'string'
            ? Buffer.from(data, 'utf8')
            : Buffer.from(data.map((b) => (b < 0 ? b + 256 : b)));
        return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
      },
      base64Encode: (bytes: number[]) =>
        Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b))).toString('base64'),
      newBlob: (bytes: number[], mime: string, name: string) => ({
        bytes,
        mime,
        name,
        getBytes: () => bytes,
        setName(nextName: string) {
          this.name = nextName;
          return this;
        },
      }),
      formatDate: (d: Date, tz?: string, pattern?: string) => {
        const zone = tz || 'Europe/Sofia';
        if (pattern === 'XXX') {
          const offsetPart = new Intl.DateTimeFormat('en-GB', {
            timeZone: zone,
            timeZoneName: 'longOffset',
          })
            .formatToParts(d)
            .find((p) => p.type === 'timeZoneName')?.value;
          const match = offsetPart?.match(/GMT([+-]\d{2}:\d{2})/);
          return match ? match[1] : '+00:00';
        }
        const parts = Object.fromEntries(
          new Intl.DateTimeFormat('en-CA', {
            timeZone: zone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })
            .formatToParts(d)
            .map((p) => [p.type, p.value]),
        );
        const hh = parts.hour === '24' ? '00' : parts.hour;
        if (pattern === 'yyyy-MM-dd_HHmm') {
          return `${parts.year}-${parts.month}-${parts.day}_${hh}${parts.minute}`;
        }
        if (pattern === "yyyy-MM-dd'T'HH:mm") {
          return `${parts.year}-${parts.month}-${parts.day}T${hh}:${parts.minute}`;
        }
        return `${parts.year}-${parts.month}-${parts.day} ${hh}:${parts.minute}`;
      },
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);

  return {
    ctx: sandbox,
    sheets,
    props,
    cache,
    pushFetchCalls,
    setPushResponseCode: (code: number) => {
      pushResponseCode = code;
    },
    source,
  };
}

function callDoPost(ctx: Record<string, unknown>, body: Record<string, unknown>): {
  ok: boolean;
  data?: unknown;
  error?: string;
  code?: string;
} {
  const doPost = ctx.doPost as (e: { postData: { contents: string } }) => { txt: string };
  const out = doPost({ postData: { contents: JSON.stringify(body) } });
  return JSON.parse(out.txt);
}

describe('gas/Code.gs Security, RBAC, Timezone & Push Verification', () => {
  it('P1-1: setupFCRM refuses missing or weak passwords (no hardcoded default)', () => {
    const { ctx, source } = createGasHarness();
    expect(source).not.toContain('Kadnar2026!');
    expect(source).not.toContain('Math.random');

    const setup = ctx.setupFCRM as (...args: string[]) => { ok: boolean; vapidPublicKey: string };
    expect(() => setup('admin', '')).toThrow(/8 символа/);
    expect(() => setup('admin', '1234567')).toThrow(/8 символа/);

    const okRes = setup('boss', 'StrongPass#2026!', 'Suleyman Admin', 'export@flexi-home.eu');
    expect(okRes.ok).toBe(true);
    expect(okRes.vapidPublicKey.length).toBeGreaterThan(40);
  });

  it('P0-1 & P0-2: normal ADMIN cannot escalate to SUPER_ADMIN or reset SUPER_ADMIN password', () => {
    const { ctx } = createGasHarness();
    (ctx.setupFCRM as (...a: string[]) => unknown)(
      'superboss',
      'SuperPass#2026!',
      'Super Boss',
      'export@kadnargroup.com',
    );

    const superLogin = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'superboss', password: 'SuperPass#2026!' },
    });
    expect(superLogin.ok).toBe(true);
    const superData = superLogin.data as { token: string; user: { id: string } };

    // Super Admin creates a normal ADMIN and a SALES user
    const adminRes = callDoPost(ctx, {
      action: 'createUser',
      token: superData.token,
      payload: {
        username: 'opsadmin',
        password: 'AdminPass#2026!',
        fullName: 'Ops Admin',
        role: 'ADMIN',
      },
    });
    expect(adminRes.ok).toBe(true);
    const adminUser = adminRes.data as { id: string };

    const salesRes = callDoPost(ctx, {
      action: 'createUser',
      token: superData.token,
      payload: {
        username: 'sales1',
        password: 'SalesPass#2026!',
        fullName: 'Sales One',
        role: 'SALES',
        canViewCosts: false,
      },
    });
    expect(salesRes.ok).toBe(true);
    const salesUser = salesRes.data as { id: string };

    // Log in as normal ADMIN
    const adminLogin = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'opsadmin', password: 'AdminPass#2026!' },
    });
    const adminToken = (adminLogin.data as { token: string }).token;

    // P0-1a: Normal ADMIN tries to escalate self to SUPER_ADMIN -> MUST FAIL
    const selfEscalate = callDoPost(ctx, {
      action: 'updateUser',
      token: adminToken,
      payload: { id: adminUser.id, role: 'SUPER_ADMIN' },
    });
    expect(selfEscalate.ok).toBe(false);
    expect(selfEscalate.error).toContain('Супер Админ');

    // P0-1b: Normal ADMIN tries to escalate SALES to SUPER_ADMIN -> MUST FAIL
    const otherEscalate = callDoPost(ctx, {
      action: 'updateUser',
      token: adminToken,
      payload: { id: salesUser.id, role: 'SUPER_ADMIN' },
    });
    expect(otherEscalate.ok).toBe(false);

    // P0-2: Normal ADMIN tries to reset SUPER_ADMIN password -> MUST FAIL
    const resetSuper = callDoPost(ctx, {
      action: 'resetUserPassword',
      token: adminToken,
      payload: { id: superData.user.id, newPassword: 'HijackedPassword!' },
    });
    expect(resetSuper.ok).toBe(false);
    expect(resetSuper.error).toContain('Супер Админ');

    // Super Admin cannot demote the last active SUPER_ADMIN
    const demoteLast = callDoPost(ctx, {
      action: 'updateUser',
      token: superData.token,
      payload: { id: superData.user.id, role: 'ADMIN' },
    });
    expect(demoteLast.ok).toBe(false);
  });

  it('P1-2 & P1-3: blocks unauthorized pricing delete and unauthorized calendar edit/delete', () => {
    const { ctx } = createGasHarness();
    (ctx.setupFCRM as (...a: string[]) => unknown)(
      'superboss',
      'SuperPass#2026!',
      'Super Boss',
      'export@kadnargroup.com',
    );
    const superToken = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'superboss', password: 'SuperPass#2026!' },
      }).data as { token: string }
    ).token;

    callDoPost(ctx, {
      action: 'createUser',
      token: superToken,
      payload: {
        username: 'sales1',
        password: 'SalesPass#2026!',
        fullName: 'Sales One',
        role: 'SALES',
        canViewCosts: false,
      },
    });
    const salesToken = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'sales1', password: 'SalesPass#2026!' },
      }).data as { token: string }
    ).token;

    // Create a pricing item with confidential cost as Super Admin
    const priceRes = callDoPost(ctx, {
      action: 'savePricingItem',
      token: superToken,
      payload: {
        customerId: 'cus_1',
        itemName: '100mm Wall Panel',
        quantity: 100,
        supplierName: 'Secret Factory',
        costPrice: 18,
        costCurrency: 'EUR',
        sellPrice: 28,
        sellCurrency: 'EUR',
      },
    });
    expect(priceRes.ok).toBe(true);
    const priceId = (priceRes.data as { id: string }).id;

    // P1-2: Sales user without canViewCosts tries to delete pricing item -> MUST FAIL
    const salesDelPrice = callDoPost(ctx, {
      action: 'deletePricingItem',
      token: salesToken,
      payload: { id: priceId },
    });
    expect(salesDelPrice.ok).toBe(false);

    // Super Admin can delete pricing item -> SUCCEEDS
    const adminDelPrice = callDoPost(ctx, {
      action: 'deletePricingItem',
      token: superToken,
      payload: { id: priceId },
    });
    expect(adminDelPrice.ok).toBe(true);

    // P1-3: Super Admin creates a private calendar event
    const evRes = callDoPost(ctx, {
      action: 'saveCalendarEvent',
      token: superToken,
      payload: {
        title: 'Gizli Yönetim Toplantısı',
        type: 'team_meeting',
        startAt: '2026-12-22T14:00',
        visibleTo: ['ONLY_CREATOR_FALLBACK'],
      },
    });
    expect(evRes.ok).toBe(true);
    const evId = (evRes.data as { id: string }).id;

    // Sales user tries to overwrite or delete Super Admin's calendar event -> MUST FAIL
    const salesEditEv = callDoPost(ctx, {
      action: 'saveCalendarEvent',
      token: salesToken,
      payload: {
        id: evId,
        title: 'Hijacked',
        startAt: '2026-12-22T14:00',
        visibleTo: ['ALL'],
      },
    });
    expect(salesEditEv.ok).toBe(false);

    const salesDelEv = callDoPost(ctx, {
      action: 'deleteCalendarEvent',
      token: salesToken,
      payload: { id: evId },
    });
    expect(salesDelEv.ok).toBe(false);
  });

  it('P1-4: reminder dispatcher honors Europe/Sofia dynamic DST (winter +02:00 / summer +03:00) and cleans up 410 stale push subscriptions', () => {
    const { ctx, sheets, setPushResponseCode, source } = createGasHarness();
    expect(source).not.toContain('Europe/Istanbul');
    expect(source).toContain("const APP_TIMEZONE = 'Europe/Sofia';");

    const getSofiaOffset = ctx.getSofiaUtcOffset_ as (y: number, m: number, d: number, h: number) => string;
    expect(getSofiaOffset(2026, 1, 15, 10)).toBe('+02:00');
    expect(getSofiaOffset(2026, 7, 15, 10)).toBe('+03:00');

    (ctx.setupFCRM as (...a: string[]) => unknown)(
      'superboss',
      'SuperPass#2026!',
      'Super Boss',
      'export@flexi-home.eu',
    );
    const superToken = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'superboss', password: 'SuperPass#2026!' },
      }).data as { token: string }
    ).token;

    // Register a push subscription that will return 410 Gone
    callDoPost(ctx, {
      action: 'savePushSubscription',
      token: superToken,
      payload: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/expired-device-token',
        p256dh: 'pub',
        auth: 'auth',
      },
    });
    expect(sheets.get('push_subscriptions')!.rows.length).toBe(2); // header + 1 sub

    // Schedule a winter event at 10:30 Sofia time (UTC+2 => 08:30 UTC)
    callDoPost(ctx, {
      action: 'saveCalendarEvent',
      token: superToken,
      payload: {
        title: 'Winter Sofia Meeting',
        type: 'team_meeting',
        startAt: '2026-01-15T10:30',
        visibleTo: ['ALL'],
      },
    });

    // Schedule a summer event at 10:30 Sofia time (UTC+3 => 07:30 UTC)
    callDoPost(ctx, {
      action: 'saveCalendarEvent',
      token: superToken,
      payload: {
        title: 'Summer Sofia Shipment',
        type: 'shipment',
        startAt: '2026-07-15T10:30',
        visibleTo: ['ALL'],
      },
    });

    const runDispatcher = ctx.runReminderDispatcher as (d: Date) => {
      calendarSent: number;
      tasksSent: number;
    };

    // Winter: at 07:30 UTC (09:30 Sofia, 60 min early) -> should NOT fire yet
    expect(runDispatcher(new Date('2026-01-15T07:30:00Z')).calendarSent).toBe(0);

    // Winter: at 08:20 UTC (10:20 Sofia, 10 min before) -> MUST fire AND clean up 410 subscription!
    setPushResponseCode(410);
    const winterFired = runDispatcher(new Date('2026-01-15T08:20:00Z'));
    expect(winterFired.calendarSent).toBe(1);
    expect(sheets.get('push_subscriptions')!.rows.length).toBe(1); // stale sub removed, header only!

    // Summer: at 06:30 UTC (09:30 Sofia, 60 min early) -> should NOT fire yet
    expect(runDispatcher(new Date('2026-07-15T06:30:00Z')).calendarSent).toBe(0);

    // Summer: at 07:20 UTC (10:20 Sofia, 10 min before) -> MUST fire!
    const summerFired = runDispatcher(new Date('2026-07-15T07:20:00Z'));
    expect(summerFired.calendarSent).toBe(1);
  });

  it('P2: enforces login rate-limiting, upload allowlist, formula sanitization, and OpenSSL-valid VAPID JWT', () => {
    const { ctx, sheets, props } = createGasHarness();
    (ctx.setupFCRM as (...a: string[]) => unknown)(
      'superboss',
      'SuperPass#2026!',
      'Super Boss',
      'export@kadnargroup.com',
    );

    // Stretched v2 password hash stored
    const userRow = sheets.get('users')!.rows[1];
    expect(String(userRow[2])).toMatch(/^v2\$2000\$[a-f0-9]{64}$/);

    // Login rate-limit after 5 failed attempts
    for (let i = 0; i < 5; i++) {
      const fail = callDoPost(ctx, {
        action: 'login',
        payload: { username: 'superboss', password: 'WrongPassword' },
      });
      expect(fail.ok).toBe(false);
    }
    const locked = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'superboss', password: 'SuperPass#2026!' },
    });
    expect(locked.ok).toBe(false);
    expect(locked.code).toBe('RATE_LIMITED');

    // Formula injection neutralization on raw sheet cells
    const sanitize = ctx.sanitizeSheetCell_ as (v: unknown) => unknown;
    expect(sanitize('=HYPERLINK("http://evil")')).toBe("'=HYPERLINK(\"http://evil\")");
    expect(sanitize('+905468424727')).toBe("'+905468424727");
    expect(sanitize('-1+1')).toBe("'-1+1");
    expect(sanitize('@SUM(A1:A5)')).toBe("'@SUM(A1:A5)");
    expect(sanitize('Kadnar Group')).toBe('Kadnar Group');

    // Upload allowlist blocks dangerous SVG/HTML and permits PDF/DWG
    const validateUpload = ctx.validateUploadType_ as (name: string, mime: string) => void;
    expect(() => validateUpload('xss.svg', 'image/svg+xml')).toThrow();
    expect(() => validateUpload('phish.html', 'text/html')).toThrow();
    expect(() => validateUpload('plan.dwg', 'application/octet-stream')).not.toThrow();
    expect(() => validateUpload('quote.pdf', 'application/pdf')).not.toThrow();

    // OpenSSL verification of VAPID JWT signed directly by gas/Code.gs (with zero Math.random)
    const signJwt = ctx.signVapidJwt_ as (aud: string, exp: number, sub: string, priv: string) => string;
    const pubB64u = props.get('VAPID_PUBLIC_KEY')!;
    const privB64u = props.get('VAPID_PRIVATE_KEY')!;
    const jwt = signJwt('https://fcm.googleapis.com', Math.floor(Date.now() / 1000) + 3600, 'mailto:export@kadnargroup.com', privB64u);
    const [h, p, sigB64u] = jwt.split('.');

    const toBuf = (b64u: string) => {
      const std = b64u.replace(/-/g, '+').replace(/_/g, '/');
      return Buffer.from(std + '='.repeat((4 - (std.length % 4)) % 4), 'base64');
    };
    const pubRaw = toBuf(pubB64u);
    const keyObj = crypto.createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: pubRaw.subarray(1, 33).toString('base64url'),
        y: pubRaw.subarray(33, 65).toString('base64url'),
      },
      format: 'jwk',
    });
    const verified = crypto.verify(
      'sha256',
      Buffer.from(`${h}.${p}`),
      { key: keyObj, dsaEncoding: 'ieee-p1363' },
      toBuf(sigB64u),
    );
    expect(verified).toBe(true);
  });

  it('v1.1: persists logisticsOwner, notifies assigned teammate on task, guards task RBAC, and prevents Drive IDOR', () => {
    const { ctx } = createGasHarness();
    (ctx.setupFCRM as (...a: string[]) => unknown)(
      'superboss',
      'SuperPass#2026!',
      'Super Boss',
      'export@kadnargroup.com',
    );
    const superLogin = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'superboss', password: 'SuperPass#2026!' },
    }).data as { token: string; user: { id: string } };

    const s1 = (
      callDoPost(ctx, {
        action: 'createUser',
        token: superLogin.token,
        payload: { username: 'sales1', password: 'SalesPass#1!', fullName: 'Ahmet Satis', role: 'SALES' },
      }).data as { id: string }
    );
    const s2 = (
      callDoPost(ctx, {
        action: 'createUser',
        token: superLogin.token,
        payload: { username: 'sales2', password: 'SalesPass#2!', fullName: 'Mehmet Satis', role: 'SALES' },
      }).data as { id: string }
    );

    const s1Token = (
      callDoPost(ctx, { action: 'login', payload: { username: 'sales1', password: 'SalesPass#1!' } })
        .data as { token: string }
    ).token;
    const s2Token = (
      callDoPost(ctx, { action: 'login', payload: { username: 'sales2', password: 'SalesPass#2!' } })
        .data as { token: string }
    ).token;

    // Create a customer & save logisticsOwner = 'customer' and 'kadnar'
    const cus = (
      callDoPost(ctx, {
        action: 'createCustomer',
        token: superLogin.token,
        payload: { companyName: 'Balkan Build Ltd', phone: '+359888000111', country: 'Bulgaristan' },
      }).data as { id: string }
    );
    const logSave = callDoPost(ctx, {
      action: 'saveLogisticsPayment',
      token: superLogin.token,
      payload: {
        customerId: cus.id,
        logisticsOwner: 'customer',
        incoterms: 'EXW',
        container40hcCount: 2,
        truckCount: 0,
      },
    });
    expect(logSave.ok).toBe(true);
    expect((logSave.data as { logisticsOwner: string }).logisticsOwner).toBe('customer');

    // Super Admin assigns a general team task (no customerId) to sales1 -> sales1 gets task_assigned notification
    const tskRes = callDoPost(ctx, {
      action: 'saveTask',
      token: superLogin.token,
      payload: {
        customerId: '',
        title: 'Bulgaristan fiyat listesini güncelle',
        assignedTo: s1.id,
        dueAt: '2026-12-22T15:00',
      },
    });
    expect(tskRes.ok).toBe(true);
    const tskId = (tskRes.data as { id: string }).id;

    const s1Boot = callDoPost(ctx, { action: 'bootstrap', token: s1Token }).data as {
      notifications: Array<{ type: string; title: string; linkPath: string }>;
      logisticsPayments: Array<{ logisticsOwner: string }>;
    };
    expect(s1Boot.logisticsPayments[0].logisticsOwner).toBe('customer');
    const assignedNotif = s1Boot.notifications.find((n) => n.type === 'task_assigned');
    expect(assignedNotif).toBeDefined();
    expect(assignedNotif?.linkPath).toBe('/tasks');

    // Unrelated user (sales2) cannot modify or delete sales1's task
    const s2Edit = callDoPost(ctx, {
      action: 'saveTask',
      token: s2Token,
      payload: { id: tskId, title: 'Hijacked', assignedTo: s2.id },
    });
    expect(s2Edit.ok).toBe(false);
    const s2Del = callDoPost(ctx, {
      action: 'deleteTask',
      token: s2Token,
      payload: { id: tskId },
    });
    expect(s2Del.ok).toBe(false);

    // Assignee (sales1) marks task completed -> Super Admin gets completion notification
    const s1Done = callDoPost(ctx, {
      action: 'toggleTask',
      token: s1Token,
      payload: { id: tskId, completed: true },
    });
    expect(s1Done.ok).toBe(true);
    const bossBoot = callDoPost(ctx, { action: 'bootstrap', token: superLogin.token }).data as {
      notifications: Array<{ title: string }>;
    };
    expect(bossBoot.notifications.some((n) => n.title.includes('завършена'))).toBe(true);

    // DWG upload + authenticated downloadWorkspaceFile (and IDOR rejection for unknown item id)
    const uploadRes = callDoPost(ctx, {
      action: 'uploadWorkspaceFile',
      token: superLogin.token,
      payload: {
        customerId: cus.id,
        bucket: 'client_file',
        title: 'Plan.dwg',
        fileName: 'Plan.dwg',
        mimeType: 'application/octet-stream',
        base64Data: Buffer.from('AC1032-DEMO-DWG').toString('base64'),
      },
    });
    expect(uploadRes.ok).toBe(true);
    const uploadedId = (uploadRes.data as { id: string }).id;

    const dlOk = callDoPost(ctx, {
      action: 'downloadWorkspaceFile',
      token: s1Token,
      payload: { id: uploadedId },
    });
    expect(dlOk.ok).toBe(true);
    expect(Buffer.from((dlOk.data as { base64Data: string }).base64Data, 'base64').toString('utf8')).toBe(
      'AC1032-DEMO-DWG',
    );

    const dlForged = callDoPost(ctx, {
      action: 'downloadWorkspaceFile',
      token: s1Token,
      payload: { id: 'forged_or_other_drive_file_id' },
    });
    expect(dlForged.ok).toBe(false);
  });

  it('v1.2.0: supports fast ping, warmup, delta bootstrap, role-change cache invalidation, and other-session revocation on password change', () => {
    const { ctx, cache, props, source } = createGasHarness();
    expect(source).toContain("const VERSION_CACHE_KEY = 'fcrm_domain_versions_v1';");
    expect(source).not.toContain('kcrm_domain_versions');
    const setup = ctx.setupFCRM as (u: string, p: string, f: string, e: string) => unknown;
    setup('boss', 'BossStrong#2026', 'Patron', 'boss@flexi-home.eu');

    // Fast ping works without auth
    const pingRes = callDoPost(ctx, { action: 'ping' });
    expect(pingRes.ok).toBe(true);
    expect((pingRes.data as { pong: boolean; version: string }).pong).toBe(true);
    expect((pingRes.data as { version: string }).version).toBe('1.2.0');

    // Warmup trigger handler works cleanly and populates fcrm_* cache/property keys
    const warmup = (ctx.warmupFCRM as () => { ok: boolean; rev: number })();
    expect(warmup.ok).toBe(true);
    expect(warmup.rev).toBeGreaterThanOrEqual(1);
    expect(cache.has('fcrm_domain_versions_v1')).toBe(true);
    expect(cache.has('fcrm_last_warmup')).toBe(true);
    expect(props.has('FCRM_DOMAIN_VERSIONS')).toBe(true);

    // Login on two separate devices
    const loginA = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'boss', password: 'BossStrong#2026', deviceLabel: 'Desktop' },
    }).data as { token: string };
    const loginB = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'boss', password: 'BossStrong#2026', deviceLabel: 'Phone' },
    }).data as { token: string };

    // Full bootstrap returns version + domainVersions + roleKey
    const fullBoot = callDoPost(ctx, { action: 'bootstrap', token: loginA.token }).data as {
      unchanged: boolean;
      partial: boolean;
      version: number;
      domainVersions: Record<string, number>;
      roleKey: string;
      customers: unknown[];
      tasks: unknown[];
    };
    expect(fullBoot.unchanged).toBe(false);
    expect(fullBoot.partial).toBe(false);
    expect(fullBoot.version).toBeGreaterThanOrEqual(1);

    // Second bootstrap with same version & roleKey -> unchanged: true (fast cache path)
    const unchangedBoot = callDoPost(ctx, {
      action: 'bootstrap',
      token: loginA.token,
      payload: {
        clientVersion: fullBoot.version,
        clientDomains: fullBoot.domainVersions,
        clientRoleKey: fullBoot.roleKey,
      },
    }).data as { unchanged: boolean; customers?: unknown[] };
    expect(unchangedBoot.unchanged).toBe(true);
    expect(unchangedBoot.customers).toBeUndefined();

    // Mutate only tasks -> delta bootstrap returns partial: true with tasks but omits unchanged customers/pricingItems
    const taskRes = callDoPost(ctx, {
      action: 'saveTask',
      token: loginA.token,
      payload: { title: 'Delta test görevi', notes: '', dueAt: '', assignedTo: '', notifyUsers: [] },
    });
    expect(taskRes.ok).toBe(true);

    const deltaBoot = callDoPost(ctx, {
      action: 'bootstrap',
      token: loginA.token,
      payload: {
        clientVersion: fullBoot.version,
        clientDomains: fullBoot.domainVersions,
        clientRoleKey: fullBoot.roleKey,
      },
    }).data as {
      unchanged: boolean;
      partial: boolean;
      version: number;
      tasks?: Array<{ title: string }>;
      customers?: unknown[];
      pricingItems?: unknown[];
    };
    expect(deltaBoot.unchanged).toBe(false);
    expect(deltaBoot.partial).toBe(true);
    expect(deltaBoot.version).toBeGreaterThan(fullBoot.version);
    expect(deltaBoot.tasks?.some((t) => t.title === 'Delta test görevi')).toBe(true);
    expect(deltaBoot.customers).toBeUndefined();
    expect(deltaBoot.pricingItems).toBeUndefined();

    // Role / cost-permission downgrade must immediately invalidate cached roleKey & strip costs
    const salesUser = callDoPost(ctx, {
      action: 'createUser',
      token: loginA.token,
      payload: {
        username: 'satis_delta',
        password: 'SalesStrong#2026',
        fullName: 'Satış Delta',
        email: 'sd@kadnargroup.com',
        role: 'SALES',
        canViewCosts: true,
      },
    }).data as { id: string };
    const cus = callDoPost(ctx, {
      action: 'createCustomer',
      token: loginA.token,
      payload: { companyName: 'Nordic Prefab', phone: '+46123456', country: 'İsveç' },
    }).data as { id: string };
    callDoPost(ctx, {
      action: 'savePricingItem',
      token: loginA.token,
      payload: {
        customerId: cus.id,
        itemName: 'Sandviç Panel',
        unit: 'm²',
        quantity: 10,
        supplierName: 'Gizli Tedarikçi',
        costPrice: 25,
        costCurrency: 'EUR',
        sellPrice: 45,
        sellCurrency: 'EUR',
      },
    });
    const salesLogin = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'satis_delta', password: 'SalesStrong#2026' },
    }).data as { token: string };
    const salesBoot1 = callDoPost(ctx, { action: 'bootstrap', token: salesLogin.token }).data as {
      version: number;
      domainVersions: Record<string, number>;
      roleKey: string;
      pricingItems: Array<{ costPrice?: number }>;
    };
    expect(salesBoot1.pricingItems[0].costPrice).toBe(25);

    // Revoke cost viewing right -> sales client sending stale roleKey MUST get full stripped bootstrap
    callDoPost(ctx, {
      action: 'updateUser',
      token: loginA.token,
      payload: { id: salesUser.id, role: 'SALES', canViewCosts: false, active: true },
    });
    const salesBoot2 = callDoPost(ctx, {
      action: 'bootstrap',
      token: salesLogin.token,
      payload: {
        clientVersion: salesBoot1.version,
        clientDomains: salesBoot1.domainVersions,
        clientRoleKey: salesBoot1.roleKey,
      },
    }).data as {
      unchanged: boolean;
      partial: boolean;
      pricingItems: Array<{ costPrice?: number; supplierName?: string }>;
    };
    expect(salesBoot2.unchanged).toBe(false);
    expect(salesBoot2.partial).toBe(false);
    expect(salesBoot2.pricingItems[0].costPrice).toBeUndefined();
    expect(salesBoot2.pricingItems[0].supplierName).toBeUndefined();

    // Changing own password on Device A revokes Device B's session while keeping Device A valid
    const chgRes = callDoPost(ctx, {
      action: 'changePassword',
      token: loginA.token,
      payload: { currentPassword: 'BossStrong#2026', newPassword: 'BossNewStrong#2027' },
    });
    expect(chgRes.ok).toBe(true);

    const deviceACheck = callDoPost(ctx, { action: 'bootstrap', token: loginA.token });
    expect(deviceACheck.ok).toBe(true);

    const deviceBCheck = callDoPost(ctx, { action: 'bootstrap', token: loginB.token });
    expect(deviceBCheck.ok).toBe(false);
    expect(deviceBCheck.code).toBe('UNAUTHORIZED');
  });

  it('v1.3.0: validates allowed customer stages (lost_customer, lost_quote, legacy rejected) and rejects unknown stage IDs', () => {
    const { ctx } = createGasHarness();
    const setup = ctx.setupFCRM as (u: string, p: string, f: string, e: string) => unknown;
    setup('boss', 'BossStrong#2026', 'Patron', 'boss@kadnargroup.com');
    const login = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'boss', password: 'BossStrong#2026' },
    }).data as { token: string };

    const created = callDoPost(ctx, {
      action: 'createCustomer',
      token: login.token,
      payload: {
        companyName: 'Rhein Prefab GmbH',
        phone: '+491701112233',
        country: 'Almanya',
      },
    }).data as { id: string };

    const lostQuoteRes = callDoPost(ctx, {
      action: 'updateCustomerStage',
      token: login.token,
      payload: {
        id: created.id,
        stage: 'lost_quote',
        rejectionReason: 'Fiyat yüksek bulundu',
      },
    });
    expect(lostQuoteRes.ok).toBe(true);
    expect((lostQuoteRes.data as { stage: string; rejectionReason: string }).stage).toBe('lost_quote');
    expect((lostQuoteRes.data as { rejectionReason: string }).rejectionReason).toBe(
      'Fiyat yüksek bulundu',
    );

    const invalidRes = callDoPost(ctx, {
      action: 'updateCustomerStage',
      token: login.token,
      payload: {
        id: created.id,
        stage: 'hacked_stage',
      },
    });
    expect(invalidRes.ok).toBe(false);

    const protoRes = callDoPost(ctx, {
      action: 'updateCustomerStage',
      token: login.token,
      payload: {
        id: created.id,
        stage: 'toString',
      },
    });
    expect(protoRes.ok).toBe(false);

    const invalidCreate = callDoPost(ctx, {
      action: 'createCustomer',
      token: login.token,
      payload: {
        companyName: 'Bad Stage Co',
        phone: '+491701112299',
        country: 'Almanya',
        stage: 'constructor',
      },
    });
    expect(invalidCreate.ok).toBe(false);

    const trimmedCreate = callDoPost(ctx, {
      action: 'createCustomer',
      token: login.token,
      payload: {
        companyName: 'Long Reason Co',
        phone: '+491701112288',
        country: 'Almanya',
        stage: 'lost_customer',
        rejectionReason: '  ' + 'a'.repeat(400) + '  ',
      },
    });
    expect(trimmedCreate.ok).toBe(true);
    expect((trimmedCreate.data as { rejectionReason: string }).rejectionReason.length).toBe(300);
  });

  it('v1.3.4: deleteCustomer cascades across all child sheets while keeping other customers intact', () => {
    const { ctx } = createGasHarness();
    const setup = ctx.setupFCRM as (u: string, p: string, f: string, e: string) => unknown;
    setup('boss', 'BossStrong#2026', 'Patron', 'boss@kadnargroup.com');
    const login = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'boss', password: 'BossStrong#2026' },
    }).data as { token: string };
    // Second user so notifyTeam_ creates notifications for target & keeper
    const salesUser = callDoPost(ctx, {
      action: 'createUser',
      token: login.token,
      payload: {
        username: 'satis_del',
        password: 'SalesStrong#2026',
        fullName: 'Satış Del',
        email: 'sdel@kadnargroup.com',
        role: 'SALES',
        canViewCosts: false,
      },
    }).data as { id: string };
    const salesLogin = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'satis_del', password: 'SalesStrong#2026' },
    }).data as { token: string };

    const target = callDoPost(ctx, {
      action: 'createCustomer',
      token: login.token,
      payload: { companyName: 'Silinecek Firma', phone: '+49111222333', country: 'Almanya' },
    }).data as { id: string };
    const keeper = callDoPost(ctx, {
      action: 'createCustomer',
      token: login.token,
      payload: { companyName: 'Kalacak Firma', phone: '+49444555666', country: 'Avusturya' },
    }).data as { id: string };

    // Populate child rows for both customers
    const wTarget = callDoPost(ctx, {
      action: 'saveWorkspaceItem',
      token: login.token,
      payload: { customerId: target.id, bucket: 'note', title: 'Not 1', content: 'Silinecek' },
    }).data as { id: string };
    callDoPost(ctx, {
      action: 'saveWorkspaceItem',
      token: login.token,
      payload: { customerId: keeper.id, bucket: 'note', title: 'Not 2', content: 'Kalacak' },
    });
    callDoPost(ctx, {
      action: 'addItemComment',
      token: login.token,
      payload: { itemId: wTarget.id, customerId: target.id, body: 'Yorum' },
    });
    callDoPost(ctx, {
      action: 'savePricingItem',
      token: login.token,
      payload: { customerId: target.id, itemName: 'Panel', quantity: 10, sellPrice: 100 },
    });
    callDoPost(ctx, {
      action: 'saveLogisticsPayment',
      token: login.token,
      payload: { customerId: target.id, logisticsOwner: 'customer', incoterms: 'EXW' },
    });
    callDoPost(ctx, {
      action: 'sendCustomerMessage',
      token: login.token,
      payload: { customerId: target.id, body: 'Mesaj' },
    });
    callDoPost(ctx, {
      action: 'saveTask',
      token: login.token,
      payload: {
        customerId: target.id,
        title: 'Müşteri görevi',
        dueAt: '2026-12-23T10:00',
        assignedTo: salesUser.id,
      },
    });
    callDoPost(ctx, {
      action: 'saveTask',
      token: login.token,
      payload: {
        customerId: '',
        title: 'Genel görev',
        dueAt: '2026-12-24T10:00',
        assignedTo: salesUser.id,
      },
    });
    callDoPost(ctx, {
      action: 'saveCalendarEvent',
      token: login.token,
      payload: {
        customerId: target.id,
        title: 'Sevkiyat',
        type: 'shipment',
        startAt: '2026-12-23T10:00',
        endAt: '2026-12-23T11:00',
      },
    });

    const preSalesBoot = callDoPost(ctx, { action: 'bootstrap', token: salesLogin.token }).data as {
      version: number;
      domainVersions: Record<string, number>;
      roleKey: string;
      notifications: Array<{ linkPath: string }>;
    };
    expect(
      preSalesBoot.notifications.some((n) => n.linkPath.startsWith(`/customer/${target.id}`)),
    ).toBe(true);
    expect(
      preSalesBoot.notifications.some((n) => n.linkPath === `/customer/${keeper.id}`),
    ).toBe(true);
    expect(preSalesBoot.notifications.some((n) => n.linkPath === '/tasks')).toBe(true);

    const delRes = callDoPost(ctx, {
      action: 'deleteCustomer',
      token: login.token,
      payload: { id: target.id },
    });
    expect(delRes.ok).toBe(true);

    const boot = callDoPost(ctx, { action: 'bootstrap', token: login.token }).data as {
      customers: Array<{ id: string }>;
      workspaceItems: Array<{ customerId: string }>;
      itemComments: Array<{ customerId: string }>;
      pricingItems: Array<{ customerId: string }>;
      logisticsPayments: Array<{ customerId: string }>;
      customerMessages: Array<{ customerId: string }>;
      tasks: Array<{ customerId: string }>;
      calendarEvents: Array<{ customerId: string }>;
      activityLogs: Array<{ customerId: string }>;
    };

    expect(boot.customers.map((c) => c.id)).toEqual([keeper.id]);
    expect(boot.workspaceItems.every((w) => w.customerId === keeper.id)).toBe(true);
    expect(boot.workspaceItems).toHaveLength(1);
    expect(boot.itemComments).toHaveLength(0);
    expect(boot.pricingItems).toHaveLength(0);
    expect(boot.logisticsPayments).toHaveLength(0);
    expect(boot.customerMessages).toHaveLength(0);
    expect(boot.tasks.every((t) => t.customerId !== target.id)).toBe(true);
    expect(boot.calendarEvents).toHaveLength(0);
    expect(boot.activityLogs.every((a) => a.customerId === keeper.id)).toBe(true);

    // Delta bootstrap for sales user must include refreshed notifications with target removed and keeper/tasks intact
    const deltaSalesBoot = callDoPost(ctx, {
      action: 'bootstrap',
      token: salesLogin.token,
      payload: {
        clientVersion: preSalesBoot.version,
        clientDomains: preSalesBoot.domainVersions,
        clientRoleKey: preSalesBoot.roleKey,
      },
    }).data as {
      unchanged: boolean;
      notifications?: Array<{ linkPath: string }>;
    };
    expect(deltaSalesBoot.unchanged).toBe(false);
    expect(deltaSalesBoot.notifications).toBeDefined();
    expect(
      deltaSalesBoot.notifications?.some((n) => n.linkPath.startsWith(`/customer/${target.id}`)),
    ).toBe(false);
    expect(
      deltaSalesBoot.notifications?.some((n) => n.linkPath === `/customer/${keeper.id}`),
    ).toBe(true);
    expect(deltaSalesBoot.notifications?.some((n) => n.linkPath === '/tasks')).toBe(true);
  });

  it('v1.3.5: persists customer tags & custom tag catalog while preserving tags on partial updateCustomer', () => {
    const { ctx } = createGasHarness();
    const setup = ctx.setupFCRM as (u: string, p: string, f: string, e: string) => unknown;
    setup('boss', 'BossStrong#2026', 'Patron', 'boss@kadnargroup.com');
    const login = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'boss', password: 'BossStrong#2026' },
    }).data as { token: string };

    const catalogRes = callDoPost(ctx, {
      action: 'saveCustomerTagCatalog',
      token: login.token,
      payload: {
        tags: [
          { id: 'tag_flatpack', label: 'Flat-Pack Konteyner', color: 'orange' },
          { id: 'tag_vip', label: 'VIP İhracat', color: 'purple' },
          { id: 'tag_bad_color', label: 'Renk Fallback', color: 'neon_invalid' },
        ],
      },
    });
    expect(catalogRes.ok).toBe(true);

    const cus = callDoPost(ctx, {
      action: 'createCustomer',
      token: login.token,
      payload: {
        companyName: 'Etiketli Firma',
        phone: '+491234567',
        country: 'Almanya',
        tags: ['tag_flatpack', 'tag_vip'],
      },
    }).data as { id: string; tags: string[] };
    expect(cus.tags).toEqual(['tag_flatpack', 'tag_vip']);

    // Partial updateCustomer without tags must preserve existing tags
    callDoPost(ctx, {
      action: 'updateCustomer',
      token: login.token,
      payload: {
        id: cus.id,
        companyName: 'Etiketli Firma GmbH',
        phone: '+491234567',
        country: 'Almanya',
        includesInstallation: true,
      },
    });

    const boot1 = callDoPost(ctx, { action: 'bootstrap', token: login.token }).data as {
      customers: Array<{ id: string; tags: string[] }>;
      customerTags: Array<{ id: string; label: string; color: string }>;
    };
    expect(boot1.customers[0].tags).toEqual(['tag_flatpack', 'tag_vip']);
    expect(boot1.customerTags.find((t) => t.id === 'tag_vip')?.color).toBe('purple');
    expect(boot1.customerTags.find((t) => t.id === 'tag_bad_color')?.color).toBe('orange');

    // Direct updateCustomerTags replaces tag list cleanly
    const tagUpdate = callDoPost(ctx, {
      action: 'updateCustomerTags',
      token: login.token,
      payload: { id: cus.id, tags: ['tag_vip'] },
    });
    expect(tagUpdate.ok).toBe(true);

    const boot2 = callDoPost(ctx, { action: 'bootstrap', token: login.token }).data as {
      customers: Array<{ id: string; tags: string[] }>;
    };
    expect(boot2.customers[0].tags).toEqual(['tag_vip']);
  });

  it('v1.3.9: updateOwnProfile & updateUser allow editing fullName/username/email while enforcing uniqueness and preventing role escalation', () => {
    const { ctx } = createGasHarness();
    const setup = ctx.setupFCRM as (...args: unknown[]) => unknown;
    setup('admin', 'BossStrong#2026', 'Kadnar Yönetici', 'export@kadnargroup.com');

    const bossLogin = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'admin', password: 'BossStrong#2026' },
    }).data as { token: string; user: { id: string } };

    // Create a second user
    const created = callDoPost(ctx, {
      action: 'createUser',
      token: bossLogin.token,
      payload: {
        username: 'ethem',
        password: 'UserPass#2026',
        fullName: 'Ethem Narin',
        email: 'ethem@kadnargroup.com',
        role: 'SALES',
        canViewCosts: false,
      },
    }).data as { id: string };

    // Boss updates own profile (admin -> suleyman)
    const ownRes = callDoPost(ctx, {
      action: 'updateOwnProfile',
      token: bossLogin.token,
      payload: {
        fullName: 'Süleyman',
        username: 'Suleyman',
        email: 'suleyman@kadnargroup.com',
      },
    });
    expect(ownRes.ok).toBe(true);
    expect((ownRes.data as { fullName: string; username: string }).fullName).toBe('Süleyman');
    expect((ownRes.data as { username: string }).username).toBe('suleyman');

    // Duplicate username must be rejected
    const dupRes = callDoPost(ctx, {
      action: 'updateOwnProfile',
      token: bossLogin.token,
      payload: { fullName: 'Süleyman', username: 'ethem', email: '' },
    });
    expect(dupRes.ok).toBe(false);

    // Non-admin user updates own profile but CANNOT escalate role
    const salesLogin = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'ethem', password: 'UserPass#2026' },
    }).data as { token: string };
    const salesOwn = callDoPost(ctx, {
      action: 'updateOwnProfile',
      token: salesLogin.token,
      payload: {
        fullName: 'Ethem N.',
        username: 'ethem_n',
        email: 'ethem.n@kadnargroup.com',
        role: 'SUPER_ADMIN',
        canViewCosts: true,
      },
    });
    expect(salesOwn.ok).toBe(true);
    expect((salesOwn.data as { role: string; canViewCosts: boolean }).role).toBe('SALES');
    expect((salesOwn.data as { canViewCosts: boolean }).canViewCosts).toBe(false);

    // Admin updates team member's profile via updateUser (first grant canViewCosts: true, then edit only profile fields)
    const grantCost = callDoPost(ctx, {
      action: 'updateUser',
      token: bossLogin.token,
      payload: { id: created.id, canViewCosts: true },
    });
    expect(grantCost.ok).toBe(true);
    expect((grantCost.data as { canViewCosts: boolean }).canViewCosts).toBe(true);

    const adminEdit = callDoPost(ctx, {
      action: 'updateUser',
      token: bossLogin.token,
      payload: {
        id: created.id,
        fullName: 'Ethem Narin (İhracat)',
        username: 'ethem',
        email: 'ethem@kadnargroup.com',
      },
    });
    expect(adminEdit.ok).toBe(true);
    expect((adminEdit.data as { fullName: string; username: string }).fullName).toBe(
      'Ethem Narin (İhracat)',
    );
    expect((adminEdit.data as { username: string }).username).toBe('ethem');
    // Omitting canViewCosts must preserve existing true permission on SALES/VIEWER users
    expect((adminEdit.data as { canViewCosts: boolean }).canViewCosts).toBe(true);
  });

  it('website lead webhook validates secret, creates new_lead with pinned note & push, sanitizes formulas, and deduplicates rapid retries', () => {
    const { ctx, sheets, props, pushFetchCalls } = createGasHarness();
    (ctx.setupFCRM as (u: string, p: string, f: string, e: string) => void)(
      'admin',
      'StrongPass#2026',
      'Süleyman',
      'export@kadnargroup.com',
    );
    const secret = props.get('WEBHOOK_SECRET');
    expect(secret).toBeTruthy();
    expect(secret!.startsWith('fcrm_wh_')).toBe(true);

    // 1) Wrong or missing secret is rejected
    const badSecret = callDoPost(ctx, {
      action: 'webhookCreateLead',
      secret: 'wrong_secret',
      payload: { companyName: 'Bad Corp' },
    });
    expect(badSecret.ok).toBe(false);
    expect(badSecret.code).toBe('UNAUTHORIZED');

    // Register a push subscription for admin so we verify push tickle is sent on website lead
    const adminId = String(sheets.get('users')!.rows[1][0]);
    sheets.get('push_subscriptions')!.appendRow([
      'sub_wh_1',
      adminId,
      'https://fcm.googleapis.com/fcm/send/wh-test-endpoint',
      '2026-12-21T10:00:00.000Z',
    ]);

    // 2) Full CF7 _wpcf7=2622 B2B Quick Quote payload (with formula-injection attempt in message)
    const b2bRes = callDoPost(ctx, {
      action: 'webhookCreateLead',
      secret,
      payload: {
        formId: '2622',
        formTitle: 'B2B Quick Quote',
        language: 'de',
        sourceUrl: 'https://kadnargroup.com/de/modular-container-solutions/',
        companyName: 'Berlin Modular GmbH',
        contactName: 'Hans Weber',
        email: 'hans@berlinmodular.de',
        phone: '+49 170 9876543',
        country: 'Germany',
        productLine: 'Modular Container Solutions',
        projectQuantity: '20 flat-pack units',
        message: '=CMD|calc!A0 Need FOB Istanbul pricing.',
      },
    });
    expect(b2bRes.ok).toBe(true);
    const b2bData = b2bRes.data as {
      id: string;
      companyName: string;
      productGroup: string;
      deduplicated: boolean;
    };
    expect(b2bData.companyName).toBe('Berlin Modular GmbH');
    expect(b2bData.productGroup).toBe('flatpack_container');
    expect(b2bData.deduplicated).toBe(false);

    // Verify customer row, pinned note, notification, and push tickle
    const customerRows = sheets.get('customers')!.rows;
    expect(customerRows.length).toBe(2); // header + 1
    expect(customerRows[1][0]).toBe(b2bData.id);
    expect(customerRows[1][9]).toBe('new_lead');

    const noteRows = sheets.get('workspace_items')!.rows;
    expect(noteRows.length).toBe(2);
    expect(noteRows[1][1]).toBe(b2bData.id);
    expect(noteRows[1][2]).toBe('note');
    expect(noteRows[1][3]).toBe('Web Sitesi Form Talebi');
    expect(String(noteRows[1][4])).toContain('20 flat-pack units');
    expect(noteRows[1][6]).toBe(true); // pinned

    const notifRows = sheets.get('notifications')!.rows;
    expect(notifRows.length).toBe(2);
    expect(String(notifRows[1][3])).toContain('Berlin Modular GmbH');
    expect(pushFetchCalls.length).toBe(1);

    // 3) Rapid duplicate retry returns same customer id without creating a duplicate row
    const dupRetry = callDoPost(ctx, {
      action: 'webhookCreateLead',
      secret,
      payload: {
        formId: '2622',
        companyName: 'Berlin Modular GmbH',
        contactName: 'Hans Weber',
        email: 'hans@berlinmodular.de',
        phone: '+49 170 9876543',
        message: '=CMD|calc!A0 Need FOB Istanbul pricing.',
      },
    });
    expect(dupRetry.ok).toBe(true);
    expect((dupRetry.data as { id: string; deduplicated: boolean }).id).toBe(b2bData.id);
    expect((dupRetry.data as { deduplicated: boolean }).deduplicated).toBe(true);
    expect(sheets.get('customers')!.rows.length).toBe(2);

    // 4) General contact form (_wpcf7=126 / 2288) without company/phone/country falls back cleanly
    const contactRes = callDoPost(ctx, {
      action: 'webhookCreateLead',
      secret,
      payload: {
        formId: '2288',
        formTitle: 'TR Genel İletişim',
        language: 'tr',
        sourceUrl: 'https://kadnargroup.com/tr/iletisim/',
        contactName: '=SUM(1,2) Mehmet Kaya',
        email: 'mehmet@example.com',
        subject: 'Bayilik Talebi',
        productLine: 'Pergola',
        message: 'Fiyat listesi rica ederim.',
      },
    });
    expect(contactRes.ok).toBe(true);
    const contactData = contactRes.data as { companyName: string; productGroup: string };
    expect(contactData.companyName).toBe('=SUM(1,2) Mehmet Kaya');
    expect(contactData.productGroup).toBe('other');
    // Raw cell in Google Sheets must be apostrophe-escaped against formula injection
    const rawCompanyCell = String(sheets.get('customers')!.rows[2][1]);
    expect(rawCompanyCell.startsWith("'=")).toBe(true);
  });

  it('disables all connected email actions and removes GmailApp/MailApp from gas/Code.gs', () => {
    const { ctx, source } = createGasHarness();
    expect(source).not.toMatch(/\bGmailApp\b/);
    expect(source).not.toMatch(/\bMailApp\b/);

    const setupFCRM = ctx.setupFCRM as (u: string, p: string, f: string, e: string) => void;
    setupFCRM('admin', 'AdminPass!23', 'Flexi Home Admin', 'export@flexi-home.eu');

    const loginRes = callDoPost(ctx, {
      action: 'login',
      payload: { username: 'admin', password: 'AdminPass!23' },
    });
    const token = (loginRes.data as { token: string }).token;

    const disabledActions = [
      'sendCustomerEmail',
      'syncInboundEmailsNow',
      'approveInboundEmail',
      'linkInboundEmail',
      'dismissInboundEmail',
      'markEmailNotSpam',
    ];
    for (const action of disabledActions) {
      const res = callDoPost(ctx, { action, token, payload: {} });
      expect(res.ok, `${action} must fail in F CRM`).toBe(false);
      expect(res.error, `${action} must report disconnected mail`).toBe('Пощата не е свързана в F CRM.');
    }
  });

  it('runReminderDispatcher alerts on quote_sent customers silent for 3+ days without spamming within 72h', () => {
    const { ctx, sheets, pushFetchCalls } = createGasHarness();
    const setupFCRM = ctx.setupFCRM as (u: string, p: string, f: string, e: string) => void;
    setupFCRM('admin', 'AdminPass!23', 'Kadnar Admin', 'export@kadnargroup.com');

    const token = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'admin', password: 'AdminPass!23' },
      }).data as { token: string }
    ).token;

    callDoPost(ctx, {
      action: 'savePushSubscription',
      token,
      payload: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/stale-test-sub',
        p256dh: 'testp256',
        auth: 'testauth',
      },
    });

    const created = callDoPost(ctx, {
      action: 'createCustomer',
      token,
      payload: {
        companyName: 'Silent Quote GmbH',
        contactName: 'Klaus',
        phone: '+49 170 5550000',
        email: 'klaus@silent.de',
        country: 'Almanya',
        stage: 'quote_sent',
      },
    }).data as { id: string };

    // Simulate 4 days passing with no new activity
    const fourDaysLater = new Date(Date.now() + 4 * 24 * 3600000);
    const runReminderDispatcher = ctx.runReminderDispatcher as (d?: Date) => {
      calendarSent: number;
      tasksSent: number;
      staleQuotesSent: number;
    };

    const firstRun = runReminderDispatcher(fourDaysLater);
    expect(firstRun.staleQuotesSent).toBe(1);
    expect(pushFetchCalls.length).toBeGreaterThanOrEqual(1);
    const notifRows = sheets.get('notifications')!.rows;
    expect(
      notifRows.some(
        (r) => String(r[3]).includes('Оферта без отговор') && String(r[5]) === `/customer/${created.id}`,
      ),
    ).toBe(true);

    // Re-running 1 hour later must NOT re-alert (72h cooldown)
    const oneHourLater = new Date(fourDaysLater.getTime() + 3600000);
    const secondRun = runReminderDispatcher(oneHourLater);
    expect(secondRun.staleQuotesSent).toBe(0);
  });

  it('persists customer cardColor + pinned and message pinned + emoji reactions with RBAC and emoji validation', () => {
    const { ctx } = createGasHarness();
    const setupFCRM = ctx.setupFCRM as (u: string, p: string, f: string, e: string) => void;
    setupFCRM('admin', 'AdminPass!23', 'Kadnar Admin', 'export@kadnargroup.com');

    const adminToken = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'admin', password: 'AdminPass!23' },
      }).data as { token: string }
    ).token;

    callDoPost(ctx, {
      action: 'createUser',
      token: adminToken,
      payload: {
        username: 'viewer1',
        password: 'ViewerPass1!',
        fullName: 'İzleyici Üye',
        email: 'viewer@kadnargroup.com',
        role: 'VIEWER',
        canViewCosts: false,
      },
    });

    const viewerToken = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'viewer1', password: 'ViewerPass1!' },
      }).data as { token: string }
    ).token;

    const cust = callDoPost(ctx, {
      action: 'createCustomer',
      token: adminToken,
      payload: {
        companyName: 'Color Square Sp. z o.o.',
        contactName: 'Piotr',
        phone: '+48 500 100 200',
        country: 'Polonya',
        cardColor: 'violet',
        pinned: true,
      },
    }).data as { id: string; cardColor: string; pinned: boolean };

    expect(cust.cardColor).toBe('violet');
    expect(cust.pinned).toBe(true);

    // Viewer cannot change card style
    const viewerStyleAttempt = callDoPost(ctx, {
      action: 'updateCustomerCardStyle',
      token: viewerToken,
      payload: { id: cust.id, cardColor: 'rose', pinned: false },
    });
    expect(viewerStyleAttempt.ok).toBe(false);

    // Admin updates cardColor while keeping pinned state intact
    const styleUpdate = callDoPost(ctx, {
      action: 'updateCustomerCardStyle',
      token: adminToken,
      payload: { id: cust.id, cardColor: 'emerald' },
    });
    expect(styleUpdate.ok).toBe(true);

    const msg = callDoPost(ctx, {
      action: 'sendCustomerMessage',
      token: adminToken,
      payload: {
        customerId: cust.id,
        body: 'Fiyat revizesi onaylandı 🚀',
        mentions: [],
      },
    }).data as { id: string };

    // Invalid / unapproved emoji string is rejected
    const badEmoji = callDoPost(ctx, {
      action: 'toggleCustomerMessageReaction',
      token: adminToken,
      payload: { id: msg.id, emoji: '<script>', active: true },
    });
    expect(badEmoji.ok).toBe(false);

    // Valid reaction + idempotent replay + pin round-trip
    const reactRes = callDoPost(ctx, {
      action: 'toggleCustomerMessageReaction',
      token: adminToken,
      payload: { id: msg.id, emoji: '🔥', active: true },
    });
    expect(reactRes.ok).toBe(true);

    const pinRes = callDoPost(ctx, {
      action: 'toggleCustomerMessagePin',
      token: adminToken,
      payload: { id: msg.id, pinned: true },
    });
    expect(pinRes.ok).toBe(true);

    const boot = callDoPost(ctx, {
      action: 'bootstrap',
      token: adminToken,
      payload: {},
    }).data as {
      customers: Array<{ id: string; cardColor: string; pinned: boolean }>;
      customerMessages: Array<{
        id: string;
        pinned: boolean;
        reactions: Record<string, string[]>;
      }>;
    };

    const bootCust = boot.customers.find((c) => c.id === cust.id)!;
    expect(bootCust.cardColor).toBe('emerald');
    expect(bootCust.pinned).toBe(true);

    const bootMsg = boot.customerMessages.find((m) => m.id === msg.id)!;
    expect(bootMsg.pinned).toBe(true);
    expect(bootMsg.reactions['🔥']).toHaveLength(1);
  });

  it('getEmailSenderInfo reports gmailAvailable: false with zero quota and Flexi Home sender metadata', () => {
    const { ctx } = createGasHarness();
    const setupFCRM = ctx.setupFCRM as (u: string, p: string, f: string, e: string) => void;
    setupFCRM('admin', 'AdminPass!23', 'Flexi Home Admin', 'export@flexi-home.eu');

    const adminToken = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'admin', password: 'AdminPass!23' },
      }).data as { token: string }
    ).token;

    const senderInfoRes = callDoPost(ctx, {
      action: 'getEmailSenderInfo',
      token: adminToken,
      payload: {},
    });
    expect(senderInfoRes.ok).toBe(true);
    expect(senderInfoRes.data).toMatchObject({
      gmailAvailable: false,
      gmailWarning: 'Пощата не е свързана в F CRM.',
      senders: [],
      defaultFrom: '',
      remainingQuota: 0,
      defaultSenderName: 'Flexi Home',
      actorEmail: 'export@flexi-home.eu',
    });
  });

  it('delivers RFC 8291 (aes128gcm) encrypted Web Push for General Chat, Customer Chat & Item Comments, isolates shared endpoints, and supports sendTestPush', () => {
    const { ctx, sheets, pushFetchCalls, setPushResponseCode } = createGasHarness();
    (ctx.setupFCRM as (...a: string[]) => unknown)(
      'suleyman',
      'SuperPass#2026!',
      'Süleyman İsmail',
      'export@kadnargroup.com',
    );
    const adminToken = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'suleyman', password: 'SuperPass#2026!' },
      }).data as { token: string }
    ).token;

    // Create two teammates (Sales + Viewer)
    callDoPost(ctx, {
      action: 'createUser',
      token: adminToken,
      payload: {
        username: 'busra',
        password: 'SalesPass#2026!',
        fullName: 'Büşra Kaya',
        email: 'busra@kadnargroup.com',
        role: 'SALES',
        canViewCosts: false,
      },
    });
    callDoPost(ctx, {
      action: 'createUser',
      token: adminToken,
      payload: {
        username: 'ethem',
        password: 'AdminPass#2026!',
        fullName: 'Ethem Narin',
        email: 'ethem@kadnargroup.com',
        role: 'ADMIN',
        canViewCosts: true,
      },
    });

    const busraToken = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'busra', password: 'SalesPass#2026!' },
      }).data as { token: string }
    ).token;
    const ethemToken = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'ethem', password: 'AdminPass#2026!' },
      }).data as { token: string }
    ).token;

    // Generate REAL P-256 subscription keys for Büşra (iPhone) and Ethem (Android)
    const busraEcdh = crypto.createECDH('prime256v1');
    busraEcdh.generateKeys();
    const busraPub = busraEcdh.getPublicKey();
    const busraAuth = crypto.randomBytes(16);

    const ethemEcdh = crypto.createECDH('prime256v1');
    ethemEcdh.generateKeys();
    const ethemPub = ethemEcdh.getPublicKey();
    const ethemAuth = crypto.randomBytes(16);

    const decryptAes128Gcm = (
      signedPayload: unknown,
      ecdh: crypto.ECDH,
      uaPub: Buffer,
      authSecret: Buffer,
    ) => {
      const rawBytes = Array.isArray(signedPayload)
        ? signedPayload
        : (signedPayload as { getBytes: () => number[] }).getBytes();
      const body = Buffer.from(rawBytes.map((b) => b & 0xff));
      const salt = body.subarray(0, 16);
      const idlen = body[20];
      const asPub = body.subarray(21, 21 + idlen);
      const cipherAndTag = body.subarray(21 + idlen);
      const cipher = cipherAndTag.subarray(0, cipherAndTag.length - 16);
      const tag = cipherAndTag.subarray(cipherAndTag.length - 16);
      const shared = ecdh.computeSecret(asPub);
      const keyInfo = Buffer.concat([Buffer.from('WebPush: info\x00'), uaPub, asPub]);
      const ikm = Buffer.from(crypto.hkdfSync('sha256', shared, authSecret, keyInfo, 32));
      const cek = Buffer.from(
        crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\x00'), 16),
      );
      const nonce = Buffer.from(
        crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\x00'), 12),
      );
      const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
      decipher.setAuthTag(tag);
      const plainRecord = Buffer.concat([decipher.update(cipher), decipher.final()]);
      expect(plainRecord[plainRecord.length - 1]).toBe(2);
      return JSON.parse(plainRecord.subarray(0, plainRecord.length - 1).toString('utf8')) as {
        id: string;
        type: string;
        title: string;
        body: string;
        linkPath: string;
      };
    };

    // Register subscriptions (including verifying shared-device reassignment!)
    callDoPost(ctx, {
      action: 'savePushSubscription',
      token: adminToken,
      payload: {
        endpoint: 'https://web.push.apple.com/shared-iphone-device',
        p256dh: busraPub.toString('base64url'),
        auth: busraAuth.toString('base64url'),
      },
    });
    // Now Büşra logs in on the same shared iPhone -> old Süleyman binding must be replaced
    callDoPost(ctx, {
      action: 'savePushSubscription',
      token: busraToken,
      payload: {
        endpoint: 'https://web.push.apple.com/shared-iphone-device',
        p256dh: busraPub.toString('base64url'),
        auth: busraAuth.toString('base64url'),
      },
    });
    callDoPost(ctx, {
      action: 'savePushSubscription',
      token: ethemToken,
      payload: {
        endpoint: 'https://fcm.googleapis.com/wp/ethem-android-device',
        p256dh: ethemPub.toString('base64url'),
        auth: ethemAuth.toString('base64url'),
      },
    });
    expect(sheets.get('push_subscriptions')!.rows.length).toBe(3); // header + Büşra + Ethem (no duplicate for Süleyman!)

    // 1. General Team Chat message by Süleyman -> encrypted RFC 8291 push to BOTH Büşra and Ethem, NOT Süleyman
    pushFetchCalls.length = 0;
    const genMsgRes = callDoPost(ctx, {
      action: 'sendCustomerMessage',
      token: adminToken,
      payload: {
        customerId: '__team_general__',
        body: 'Yarın 09:00 sevkiyat toplantısı 🚀',
        mentions: [],
      },
    });
    expect(genMsgRes.ok).toBe(true);
    expect(pushFetchCalls).toHaveLength(2);

    const busraPush = pushFetchCalls.find((c) => c.url.includes('web.push.apple.com'))!;
    expect(busraPush.headers['Content-Encoding']).toBe('aes128gcm');
    expect(busraPush.contentType).toBe('application/octet-stream');
    const busraPlain = decryptAes128Gcm(busraPush.payload, busraEcdh, busraPub, busraAuth);
    expect(busraPlain.type).toBe('chat_message');
    expect(busraPlain.title).toBe('Genel Ekip Sohbeti');
    expect(busraPlain.body).toContain('Süleyman İsmail: Yarın 09:00 sevkiyat toplantısı 🚀');
    expect(busraPlain.linkPath).toBe('/general-chat');

    const ethemPush = pushFetchCalls.find((c) => c.url.includes('fcm.googleapis.com'))!;
    const ethemPlain = decryptAes128Gcm(ethemPush.payload, ethemEcdh, ethemPub, ethemAuth);
    expect(ethemPlain.linkPath).toBe('/general-chat');

    // 2. Customer Chat + Item Comment notifications carry exact customer name & deep-link tab
    const createdCus = callDoPost(ctx, {
      action: 'createCustomer',
      token: adminToken,
      payload: {
        companyName: 'Alpine Prefab GmbH',
        contactName: 'Lukas',
        phone: '+491701234567',
        email: 'lukas@alpine.de',
        country: 'Almanya',
        productGroup: 'light_steel',
      },
    }).data as { id: string };

    const fileItem = callDoPost(ctx, {
      action: 'saveWorkspaceItem',
      token: adminToken,
      payload: {
        customerId: createdCus.id,
        bucket: 'client_file',
        title: 'Kat_Plani_v2.dwg',
        content: 'Müşteri çizimi',
        color: 'ice',
        pinned: false,
      },
    }).data as { id: string };

    pushFetchCalls.length = 0;
    callDoPost(ctx, {
      action: 'addItemComment',
      token: adminToken,
      payload: {
        itemId: fileItem.id,
        customerId: createdCus.id,
        body: 'Çatı eğimi 25 derece olarak güncellendi',
      },
    });
    const commentPush = pushFetchCalls.find((c) => c.url.includes('web.push.apple.com'))!;
    const commentPlain = decryptAes128Gcm(commentPush.payload, busraEcdh, busraPub, busraAuth);
    expect(commentPlain.type).toBe('item_comment');
    expect(commentPlain.title).toBe('Alpine Prefab GmbH — Belge / Not Yorumu');
    expect(commentPlain.body).toContain('Kat_Plani_v2.dwg');
    expect(commentPlain.linkPath).toBe(`/customer/${createdCus.id}?tab=client_files`);

    // 3. Per-device fallback getPendingPushNotifications does not starve second device
    const dev1Pending = callDoPost(ctx, {
      action: 'getPendingPushNotifications',
      token: busraToken,
      payload: { endpoint: 'https://laptop-device/sub-1' },
    }).data as Array<{ id: string }>;
    const dev2Pending = callDoPost(ctx, {
      action: 'getPendingPushNotifications',
      token: busraToken,
      payload: { endpoint: 'https://web.push.apple.com/shared-iphone-device' },
    }).data as Array<{ id: string }>;
    expect(dev1Pending.length).toBeGreaterThanOrEqual(1);
    expect(dev2Pending.length).toBeGreaterThanOrEqual(1);

    // 4. sendTestPush delivers encrypted test push to actor and reports encryptedCount=1
    pushFetchCalls.length = 0;
    const testPushRes = callDoPost(ctx, {
      action: 'sendTestPush',
      token: busraToken,
      payload: {},
    });
    expect(testPushRes.ok).toBe(true);
    expect(testPushRes.data).toMatchObject({
      subscriptionCount: 1,
      sentCount: 1,
      failedCount: 0,
      encryptedCount: 1,
      encryptErrors: [],
    });
    const testPlain = decryptAes128Gcm(pushFetchCalls[0].payload, busraEcdh, busraPub, busraAuth);
    expect(testPlain.title).toBe('F CRM Test Bildirimi');
    expect(testPlain.linkPath).toBe('/general-chat');

    // 5. sendTestPush prunes 410 Gone endpoint cleanly
    setPushResponseCode(410);
    const staleTestRes = callDoPost(ctx, {
      action: 'sendTestPush',
      token: busraToken,
      payload: {},
    }).data as { sentCount: number; failedCount: number };
    expect(staleTestRes.sentCount).toBe(0);
    expect(staleTestRes.failedCount).toBe(1);
    // Only Ethem's active subscription remains (+ header row = 2)
    expect(sheets.get('push_subscriptions')!.rows.length).toBe(2);
  });

  it('notifies only explicitly @mentioned active teammates in chat messages', () => {
    const { ctx, sheets } = createGasHarness();
    (ctx.setupFCRM as (...a: string[]) => unknown)(
      'suleyman',
      'SuperPass#2026!',
      'Süleyman İsmail',
      'export@kadnargroup.com',
    );
    const adminToken = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'suleyman', password: 'SuperPass#2026!' },
      }).data as { token: string }
    ).token;

    const busraRes = callDoPost(ctx, {
      action: 'createUser',
      token: adminToken,
      payload: {
        username: 'busra',
        fullName: 'Büşra Yılmaz',
        email: 'busra@kadnargroup.com',
        role: 'SALES',
        password: 'BusraPassword!123',
        canViewCosts: false,
      },
    });
    const busraId = (busraRes.data as { id: string }).id;

    const ethemRes = callDoPost(ctx, {
      action: 'createUser',
      token: adminToken,
      payload: {
        username: 'ethem',
        fullName: 'Ethem Demir',
        email: 'ethem@kadnargroup.com',
        role: 'SALES',
        password: 'EthemPassword!123',
        canViewCosts: false,
      },
    });
    const ethemId = (ethemRes.data as { id: string }).id;

    // 1. Mentioning only Büşra notifies ONLY Büşra
    callDoPost(ctx, {
      action: 'sendCustomerMessage',
      token: adminToken,
      payload: {
        customerId: '__team_general__',
        body: '@busra teklifi kontrol eder misin?',
        mentions: [busraId],
      },
    });
    const notifsAfterMention = sheets.get('notifications')!.rows.slice(1);
    const notifCols = sheets.get('notifications')!.rows[0];
    const recipIdx = notifCols.indexOf('recipientUserId');
    const titleIdx = notifCols.indexOf('title');

    expect(notifsAfterMention.map((r: unknown[]) => r[recipIdx])).toEqual([busraId]);
    expect(String(notifsAfterMention[0][titleIdx])).toContain('Etiketlendiniz');

    // 2. Ghost/unknown mention does NOT broadcast to everyone
    const beforeGhostCount = notifsAfterMention.length;
    callDoPost(ctx, {
      action: 'sendCustomerMessage',
      token: adminToken,
      payload: {
        customerId: '__team_general__',
        body: 'deneme',
        mentions: ['usr_ghost'],
      },
    });
    expect(sheets.get('notifications')!.rows.slice(1).length).toBe(beforeGhostCount);

    // 3. No mention broadcasts to all active teammates except sender
    callDoPost(ctx, {
      action: 'sendCustomerMessage',
      token: adminToken,
      payload: {
        customerId: '__team_general__',
        body: 'Herkese günaydın',
        mentions: [],
      },
    });
    const broadcastRows = sheets.get('notifications')!.rows.slice(1 + beforeGhostCount);
    expect(broadcastRows.map((r: unknown[]) => r[recipIdx]).sort()).toEqual([busraId, ethemId].sort());
    expect(String(broadcastRows[0][titleIdx])).toBe('Genel Ekip Sohbeti');
  });

  it('accepts passive stage with note in updateCustomerStage and logs Bulgarian label', () => {
    const { ctx, sheets } = createGasHarness();
    const setupFCRM = ctx.setupFCRM as (u: string, p: string, f: string, e: string) => void;
    setupFCRM('admin', 'AdminPass!23', 'Flexi Home Admin', 'export@flexi-home.eu');

    const token = (
      callDoPost(ctx, {
        action: 'login',
        payload: { username: 'admin', password: 'AdminPass!23' },
      }).data as { token: string }
    ).token;

    const created = callDoPost(ctx, {
      action: 'createCustomer',
      token,
      payload: {
        companyName: 'Sofia Passive OOD',
        contactName: 'Ivan',
        phone: '+359888123456',
        country: 'България',
        city: 'София',
        productGroup: 'prefab_materials',
        stage: 'new_lead',
      },
    });
    const customerId = (created.data as { id: string }).id;

    const updated = callDoPost(ctx, {
      action: 'updateCustomerStage',
      token,
      payload: {
        id: customerId,
        stage: 'passive',
        rejectionReason: 'Изчаква парцел',
      },
    });
    expect(updated.ok).toBe(true);
    expect((updated.data as { stage: string; rejectionReason: string }).stage).toBe('passive');
    expect((updated.data as { rejectionReason: string }).rejectionReason).toBe('Изчаква парцел');

    const actRows = sheets.get('activity_logs')!.rows;
    expect(actRows.some((r: unknown[]) => String(r[4]).includes('Пасивен'))).toBe(true);
  });
});
