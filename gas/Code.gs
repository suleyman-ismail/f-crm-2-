/**
 * F CRM — Flexi Home CRM Backend (Google Apps Script Web App)
 *
 * Standalone $0/month backend:
 *  - Google Sheets database (normalized tabs)
 *  - Google Drive file storage (per-customer folders)
 *  - Nightly 03:00 automatic Google Drive full backup (JSON)
 *  - LockService concurrent write protection
 *  - Server-side RBAC + hidden cost prices for unauthorized users
 *  - Pure-JS P-256 ECDSA RFC 8292 VAPID Web Push (locked-screen notifications)
 *  - Connected email/mail sync is permanently disabled in F CRM
 *
 * Setup:
 *  1. Create a new project on script.google.com ("F CRM Backend") and paste this file.
 *  2. Run `setupFCRM("admin", "<StrongPassword>", "Full Name", "email@flexi-home.eu")` once.
 *  3. Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone.
 *  4. Paste the Web App URL in F CRM connection settings (and VAPID Public Key if deploying PWA).
 */

const FCRM_VERSION = '1.2.0';
const GENERAL_CHAT_ID = '__team_general__';
const ROOT_FOLDER_NAME = 'Flexi Home F CRM';
const APP_FOLDER_NAME = 'F CRM';
const DB_SPREADSHEET_NAME = 'F_CRM_Database';
const SESSION_TTL_DAYS = 30;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB safe Apps Script limit
const MAX_DOWNLOAD_PREVIEW_BYTES = 18 * 1024 * 1024; // 18 MB safe in-browser preview limit
const MAX_EMAIL_ATTACHMENTS_BYTES = 15 * 1024 * 1024; // Reserved constant (email disabled in F CRM)
const MAX_EMAIL_RECIPIENTS = 5;
const STALE_QUOTE_DAYS = 3;
const APP_TIMEZONE = 'Europe/Sofia';
const PASSWORD_HASH_ITERATIONS = 2000;
const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCKOUT_SECONDS = 900; // 15 minutes
const VERSION_CACHE_KEY = 'fcrm_domain_versions_v1';
const VERSION_PROP_KEY = 'FCRM_DOMAIN_VERSIONS';
const AUTH_CACHE_TTL_SECONDS = 300;
const DATA_DOMAINS = [
  'users',
  'sessions',
  'customers',
  'customerTags',
  'quoteTemplates',
  'customerProjects',
  'inboundEmails',
  'customerEmails',
  'workspaceItems',
  'itemComments',
  'pricingItems',
  'logisticsPayments',
  'customerMessages',
  'tasks',
  'calendarEvents',
  'managementJournal',
  'notifications',
  'activityLogs',
  'backupStatus',
];
const ACTION_AFFECTED_DOMAINS = {
  logout: ['sessions'],
  changePassword: ['users', 'sessions'],
  updateOwnProfile: ['users'],
  createUser: ['users'],
  updateUser: ['users', 'sessions'],
  resetUserPassword: ['users', 'sessions'],
  createCustomer: ['customers', 'activityLogs', 'notifications'],
  updateCustomer: ['customers', 'activityLogs'],
  updateCustomerStage: ['customers', 'activityLogs', 'notifications'],
  updateCustomerTags: ['customers'],
  updateCustomerCardStyle: ['customers'],
  saveCustomerTagCatalog: ['customerTags', 'customers'],
  deleteCustomer: [
    'customers',
    'customerProjects',
    'inboundEmails',
    'customerEmails',
    'workspaceItems',
    'itemComments',
    'pricingItems',
    'logisticsPayments',
    'customerMessages',
    'tasks',
    'calendarEvents',
    'activityLogs',
    'notifications',
  ],
  saveQuoteTemplate: ['quoteTemplates'],
  deleteQuoteTemplate: ['quoteTemplates'],
  saveCustomerProject: ['customerProjects', 'activityLogs'],
  deleteCustomerProject: ['customerProjects', 'activityLogs'],
  saveWorkspaceItem: ['workspaceItems'],
  deleteWorkspaceItem: ['workspaceItems', 'itemComments'],
  uploadWorkspaceFile: ['workspaceItems', 'activityLogs'],
  addItemComment: ['itemComments', 'notifications'],
  deleteItemComment: ['itemComments'],
  savePricingItem: ['pricingItems'],
  deletePricingItem: ['pricingItems'],
  saveLogisticsPayment: ['logisticsPayments'],
  sendCustomerMessage: ['customerMessages', 'notifications'],
  toggleCustomerMessagePin: ['customerMessages'],
  toggleCustomerMessageReaction: ['customerMessages'],
  markCustomerMessagesRead: ['customerMessages'],
  saveTask: ['tasks', 'notifications'],
  toggleTask: ['tasks', 'notifications'],
  deleteTask: ['tasks'],
  saveCalendarEvent: ['calendarEvents', 'notifications'],
  deleteCalendarEvent: ['calendarEvents'],
  saveJournalEntry: ['managementJournal'],
  deleteJournalEntry: ['managementJournal'],
  markNotificationsRead: ['notifications'],
  sendTestPush: ['notifications'],
  importCustomersBatch: ['customers'],
  triggerBackupNow: ['backupStatus'],
  sendCustomerEmail: ['customerEmails', 'customers', 'activityLogs', 'workspaceItems'],
  syncInboundEmailsNow: ['inboundEmails', 'customerEmails', 'customers', 'workspaceItems', 'activityLogs', 'notifications'],
  approveInboundEmail: ['inboundEmails', 'customerEmails', 'customers', 'workspaceItems', 'activityLogs', 'notifications'],
  linkInboundEmail: ['inboundEmails', 'customerEmails', 'customers', 'workspaceItems', 'activityLogs'],
  dismissInboundEmail: ['inboundEmails'],
  markEmailNotSpam: ['inboundEmails', 'customerEmails'],
  webhookCreateLead: ['customers', 'workspaceItems', 'activityLogs', 'notifications'],
};
const VALID_ROLES = ['SUPER_ADMIN', 'ADMIN', 'SALES', 'VIEWER'];
const VALID_LOGISTICS_OWNERS = ['customer', 'kadnar', 'shared'];
const VALID_PRODUCT_GROUPS = [
  'prefab_materials', 'light_steel', 'flatpack_container', 'steel_hangar', 'workforce_camp', 'other',
];
const VALID_CUSTOMER_STAGES = [
  'new_lead', 'quote_preparing', 'quote_sent', 'accepted', 'in_production',
  'delivered', 'in_installation', 'completed', 'passive', 'lost_customer', 'lost_quote', 'rejected',
];
const VALID_CUSTOMER_TAG_COLORS = [
  'orange', 'blue', 'emerald', 'purple', 'rose', 'amber', 'cyan', 'indigo', 'teal', 'slate',
];
const VALID_CUSTOMER_CARD_COLORS = [
  'default', 'amber', 'emerald', 'sky', 'violet', 'rose', 'cyan', 'sand', 'slate',
];
const VALID_CHAT_EMOJIS = [
  '👍', '✅', '🔥', '❤️', '🙏', '👀', '👏', '🤝',
  '📦', '🚢', '🏗️', '📄', '💰', '⚠️', '⏳', '🎯',
  '📞', '🚀', '⭐', '📌', '🛠️', '📊', '😊', '😉',
];
const ALLOWED_UPLOAD_EXTENSIONS = [
  'pdf', 'dwg', 'dxf', 'png', 'jpg', 'jpeg', 'webp',
  'xlsx', 'xls', 'csv', 'doc', 'docx', 'zip',
];
const BLOCKED_UPLOAD_MIME_TYPES = [
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
  'application/x-javascript',
  'application/x-msdownload',
  'application/x-sh',
];
const ALLOWED_UPLOAD_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip',
  'application/x-zip-compressed',
  'application/acad',
  'application/x-acad',
  'application/autocad_dwg',
  'image/vnd.dwg',
  'image/vnd.dxf',
  'application/dxf',
  'application/octet-stream',
];
let _entropyCounter = 0;

const SHEET_SCHEMAS = {
  users: ['id', 'username', 'passwordHash', 'salt', 'fullName', 'email', 'role', 'canViewCosts', 'active', 'createdAt', 'phone'],
  sessions: ['tokenHash', 'userId', 'expiresAt', 'deviceLabel', 'createdAt'],
  push_subscriptions: ['id', 'userId', 'endpoint', 'p256dh', 'auth', 'updatedAt'],
  customers: ['id', 'companyName', 'contactName', 'phone', 'email', 'country', 'city', 'address', 'productGroup', 'stage', 'rejectionReason', 'includesInstallation', 'assignedTo', 'driveFolderId', 'driveFolderUrl', 'createdBy', 'createdAt', 'updatedAt', 'tagsJson', 'cardColor', 'pinned', 'pinnedAt'],
  quote_templates: ['id', 'name', 'productGroup', 'modelName', 'language', 'headerTitle', 'introText', 'technicalSpecs', 'paymentTerms', 'deliveryTerms', 'validityDays', 'footerNote', 'letterheadDataUrl', 'letterheadFileName', 'letterheadDriveFileId', 'letterheadUrl', 'createdBy', 'createdAt', 'updatedAt'],
  customer_projects: ['id', 'customerId', 'projectName', 'productGroup', 'modelName', 'country', 'city', 'deliveryAddress', 'stage', 'estimatedValueEur', 'includesInstallation', 'notes', 'createdBy', 'createdAt', 'updatedAt'],
  inbound_emails: ['id', 'gmailMessageId', 'threadId', 'fromName', 'fromEmail', 'toEmail', 'subject', 'snippet', 'attachmentsJson', 'status', 'matchedCustomerId', 'receivedAt', 'processedAt', 'isSpam'],
  customer_emails: ['id', 'customerId', 'gmailMessageId', 'threadId', 'direction', 'source', 'fromName', 'fromEmail', 'toEmail', 'ccEmail', 'subject', 'bodyText', 'attachmentsJson', 'sentByUserId', 'occurredAt', 'createdAt', 'isSpam'],
  workspace_items: ['id', 'customerId', 'bucket', 'title', 'content', 'color', 'pinned', 'fileName', 'mimeType', 'fileSize', 'driveFileId', 'driveUrl', 'versionLabel', 'createdBy', 'createdAt', 'updatedAt'],
  item_comments: ['id', 'itemId', 'customerId', 'authorId', 'body', 'createdAt'],
  pricing_items: ['id', 'customerId', 'itemName', 'unit', 'quantity', 'supplierName', 'costPrice', 'costCurrency', 'sellPrice', 'sellCurrency', 'fxUsdToEur', 'fxTryToEur', 'notes', 'updatedAt'],
  logistics_payments: ['id', 'customerId', 'incoterms', 'container40hcCount', 'truckCount', 'destinationPort', 'leadTimeDays', 'notes', 'milestonesJson', 'updatedAt', 'logisticsOwner'],
  customer_messages: ['id', 'customerId', 'authorId', 'body', 'mentionsJson', 'readByJson', 'createdAt', 'pinned', 'pinnedAt', 'pinnedBy', 'reactionsJson'],
  tasks: ['id', 'customerId', 'title', 'notes', 'dueAt', 'assignedTo', 'notifyUsersJson', 'completed', 'completedAt', 'remindedAt', 'createdBy', 'createdAt'],
  calendar_events: ['id', 'title', 'type', 'customerId', 'startAt', 'endAt', 'description', 'visibleToJson', 'notifyEmail', 'remindedAt', 'createdBy', 'createdAt'],
  management_journal: ['id', 'date', 'title', 'attendeesJson', 'summary', 'decisionsJson', 'isMilestone', 'milestoneTag', 'pinned', 'color', 'createdBy', 'createdAt', 'updatedAt'],
  notifications: ['id', 'recipientUserId', 'type', 'title', 'body', 'linkPath', 'read', 'pushDelivered', 'createdAt'],
  activity_logs: ['id', 'customerId', 'actorId', 'action', 'detail', 'createdAt'],
  app_meta: ['key', 'value', 'updatedAt'],
};

/* =========================================================================
 * 1. INITIAL SETUP & TRIGGERS
 * ========================================================================= */

function setupFCRM(adminUsername, adminPassword, adminFullName, adminEmail) {
  const props = PropertiesService.getScriptProperties();
  const rootFolder = getOrCreateChildFolder_(DriveApp.getRootFolder(), ROOT_FOLDER_NAME);
  const appFolder = getOrCreateChildFolder_(rootFolder, APP_FOLDER_NAME);
  const customersFolder = getOrCreateChildFolder_(appFolder, 'Musteriler');
  const catalogsFolder = getOrCreateChildFolder_(appFolder, 'Kataloglar_2026');
  const backupsFolder = getOrCreateChildFolder_(appFolder, 'Yedekler');

  let ssId = props.getProperty('DB_SPREADSHEET_ID');
  let ss;
  if (ssId) {
    ss = SpreadsheetApp.openById(ssId);
  } else {
    ss = SpreadsheetApp.create(DB_SPREADSHEET_NAME);
    ssId = ss.getId();
    const file = DriveApp.getFileById(ssId);
    appFolder.addFile(file);
    DriveApp.getRootFolder().removeFile(file);
  }

  Object.keys(SHEET_SCHEMAS).forEach(function (name) {
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
    }
    const headers = SHEET_SCHEMAS[name];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.setFrozenRows(1);
    } else {
      ensureSheetHeaders_(sh, headers);
    }
  });
  const defaultSheet = ss.getSheetByName('Sheet1') || ss.getSheetByName('Sayfa1');
  if (defaultSheet && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet);
  }

  props.setProperties({
    DB_SPREADSHEET_ID: ssId,
    APP_FOLDER_ID: appFolder.getId(),
    CUSTOMERS_FOLDER_ID: customersFolder.getId(),
    CATALOGS_FOLDER_ID: catalogsFolder.getId(),
    BACKUPS_FOLDER_ID: backupsFolder.getId(),
  });

  if (!props.getProperty('VAPID_PUBLIC_KEY') || !props.getProperty('VAPID_PRIVATE_KEY')) {
    const vapid = generateVapidKeys_();
    props.setProperty('VAPID_PUBLIC_KEY', vapid.publicKey);
    props.setProperty('VAPID_PRIVATE_KEY', vapid.privateKey);
    props.setProperty('VAPID_SUBJECT', 'mailto:' + (adminEmail || 'admin@example.com'));
  }

  ensureWebhookSecret_();

  const users = readTable_(ss, 'users');
  if (users.length === 0) {
    const uname = String(adminUsername || 'admin').trim().toLowerCase();
    const pwd = String(adminPassword || props.getProperty('INITIAL_ADMIN_PASSWORD') || '').trim();
    if (uname.length < 3) {
      throw new Error('Администраторското потребителско име трябва да е поне 3 символа.');
    }
    if (pwd.length < 8) {
      throw new Error(
        'При първоначална настройка не се използва парола по подразбиране. Посочете силна парола от поне 8 символа: setupFCRM("admin", "<StrongPassword>", "Име Фамилия", "email@flexi-home.eu")'
      );
    }
    if (props.getProperty('INITIAL_ADMIN_PASSWORD')) {
      props.deleteProperty('INITIAL_ADMIN_PASSWORD');
    }
    const salt = randomHex_(16);
    const now = new Date().toISOString();
    appendRow_(ss, 'users', {
      id: 'usr_' + Utilities.getUuid().slice(0, 8),
      username: uname,
      passwordHash: hashPassword_(pwd, salt),
      salt: salt,
      fullName: adminFullName || 'Flexi Home Админ',
      email: adminEmail || 'admin@example.com',
      role: 'SUPER_ADMIN',
      canViewCosts: true,
      active: true,
      createdAt: now,
    });
  }

  installTriggers_();

  const summary = {
    ok: true,
    spreadsheetUrl: ss.getUrl(),
    appFolderUrl: appFolder.getUrl(),
    vapidPublicKey: props.getProperty('VAPID_PUBLIC_KEY'),
  };
  Logger.log(JSON.stringify(summary, null, 2));
  return summary;
}

function installTriggers_() {
  const existing = ScriptApp.getProjectTriggers();
  const hasBackup = existing.some(function (t) { return t.getHandlerFunction() === 'runNightlyBackup'; });
  const hasReminder = existing.some(function (t) { return t.getHandlerFunction() === 'runReminderDispatcher'; });
  const hasWarmup = existing.some(function (t) { return t.getHandlerFunction() === 'warmupFCRM'; });

  if (!hasBackup) {
    ScriptApp.newTrigger('runNightlyBackup').timeBased().everyDays(1).atHour(3).create();
  }
  if (!hasReminder) {
    ScriptApp.newTrigger('runReminderDispatcher').timeBased().everyMinutes(10).create();
  }
  if (!hasWarmup) {
    ScriptApp.newTrigger('warmupFCRM').timeBased().everyMinutes(5).create();
  }
}

/**
 * Lightweight 5-minute pre-warm trigger to avoid Google Apps Script V8 cold-start latency.
 * Touches only ScriptProperties & ScriptCache (zero SpreadsheetApp reads).
 */
function warmupFCRM() {
  const props = PropertiesService.getScriptProperties();
  const cache = CacheService.getScriptCache();
  const state = getDomainVersions_();
  cache.put('fcrm_last_warmup', String(Date.now()), 600);
  return {
    ok: true,
    version: FCRM_VERSION,
    initialized: Boolean(props.getProperty('DB_SPREADSHEET_ID')),
    rev: state.rev,
  };
}

function getDomainVersions_() {
  const cache = CacheService.getScriptCache();
  const cachedRaw = cache.get(VERSION_CACHE_KEY);
  if (cachedRaw) {
    const parsed = parseJson_(cachedRaw, null);
    if (parsed && typeof parsed.rev === 'number' && parsed.domains) {
      return parsed;
    }
  }
  const props = PropertiesService.getScriptProperties();
  const propRaw = props.getProperty(VERSION_PROP_KEY);
  let state = parseJson_(propRaw, null);
  if (!state || typeof state.rev !== 'number' || !state.domains) {
    const domains = {};
    DATA_DOMAINS.forEach(function (d) { domains[d] = 1; });
    state = { rev: 1, domains: domains };
    const serialized = JSON.stringify(state);
    props.setProperty(VERSION_PROP_KEY, serialized);
    cache.put(VERSION_CACHE_KEY, serialized, 21600);
    return state;
  }
  let changed = false;
  DATA_DOMAINS.forEach(function (d) {
    if (typeof state.domains[d] !== 'number') {
      state.domains[d] = state.rev;
      changed = true;
    }
  });
  const serialized = JSON.stringify(state);
  if (changed) props.setProperty(VERSION_PROP_KEY, serialized);
  cache.put(VERSION_CACHE_KEY, serialized, 21600);
  return state;
}

function bumpDomainVersions_(domainList) {
  const state = getDomainVersions_();
  const nextRev = Number(state.rev || 1) + 1;
  state.rev = nextRev;
  const targets = Array.isArray(domainList) && domainList.length > 0 ? domainList : DATA_DOMAINS;
  targets.forEach(function (d) {
    state.domains[d] = nextRev;
  });
  const serialized = JSON.stringify(state);
  PropertiesService.getScriptProperties().setProperty(VERSION_PROP_KEY, serialized);
  CacheService.getScriptCache().put(VERSION_CACHE_KEY, serialized, 21600);
  return state;
}

/* =========================================================================
 * 2. HTTP ENTRYPOINTS (doGet / doPost)
 * ========================================================================= */

function doGet() {
  const props = PropertiesService.getScriptProperties();
  return jsonOut_({
    ok: true,
    service: 'F CRM Backend',
    brand: 'Flexi Home',
    version: FCRM_VERSION,
    initialized: Boolean(props.getProperty('DB_SPREADSHEET_ID')),
    vapidPublicKey: props.getProperty('VAPID_PUBLIC_KEY') || '',
  });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return jsonOut_({ ok: false, error: 'Невалидна JSON заявка' });
  }

  const action = String(req.action || '');
  const token = String(req.token || '');
  const payload = req.payload || {};

  try {
    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        data: {
          pong: true,
          version: FCRM_VERSION,
          serverTime: Date.now(),
        },
      });
    }

    if (action === 'health') {
      const props = PropertiesService.getScriptProperties();
      return jsonOut_({
        ok: true,
        data: {
          version: FCRM_VERSION,
          initialized: Boolean(props.getProperty('DB_SPREADSHEET_ID')),
          vapidPublicKey: props.getProperty('VAPID_PUBLIC_KEY') || '',
        },
      });
    }

    if (action === 'login') {
      const ssLogin = getDb_();
      return jsonOut_(handleLogin_(ssLogin, payload));
    }

    if (action === 'webhookCreateLead') {
      const propsWh = PropertiesService.getScriptProperties();
      const expectedSecret = String(propsWh.getProperty('WEBHOOK_SECRET') || '').trim();
      if (!expectedSecret) {
        return jsonOut_({
          ok: false,
          code: 'WEBHOOK_NOT_CONFIGURED',
          error: 'Връзката с уеб формата все още не е активирана.',
        });
      }
      const providedSecret = String(req.secret || payload.secret || '').trim();
      if (!providedSecret || !constantTimeEquals_(providedSecret, expectedSecret)) {
        return jsonOut_({
          ok: false,
          code: 'UNAUTHORIZED',
          error: 'Невалиден или липсващ webhook ключ.',
        });
      }
      const lockWh = LockService.getScriptLock();
      if (!lockWh.tryLock(15000)) {
        return jsonOut_({
          ok: false,
          error: 'Системата в момента записва друга операция, моля опитайте отново.',
        });
      }
      try {
        const ssWh = getDb_();
        const whResult = handleWebhookCreateLead_(ssWh, payload);
        if (!whResult.deduplicated) {
          bumpDomainVersions_(ACTION_AFFECTED_DOMAINS.webhookCreateLead);
        }
        return jsonOut_({ ok: true, data: whResult });
      } finally {
        lockWh.releaseLock();
      }
    }

    // Fast path: authenticate via version-keyed ScriptCache before opening SpreadsheetApp when possible
    const actorFast = authenticateTokenCached_(token);
    if (action === 'bootstrap' && actorFast) {
      const fastState = getDomainVersions_();
      const fastCanSeeCosts =
        actorFast.role === 'SUPER_ADMIN' || actorFast.role === 'ADMIN' || Boolean(actorFast.canViewCosts);
      const fastRoleKey = actorFast.role + ':' + (fastCanSeeCosts ? '1' : '0') + ':' + actorFast.id;
      if (
        Number(payload.clientVersion || 0) === fastState.rev &&
        String(payload.clientRoleKey || '') === fastRoleKey
      ) {
        return jsonOut_({
          ok: true,
          data: {
            unchanged: true,
            partial: false,
            version: fastState.rev,
            domainVersions: fastState.domains,
            roleKey: fastRoleKey,
            user: actorFast,
          },
        });
      }
    }

    const ss = getDb_();
    const actor = actorFast || authenticateToken_(ss, token);
    if (!actor) {
      return jsonOut_({ ok: false, code: 'UNAUTHORIZED', error: 'Сесията изтече, моля влезте отново.' });
    }

    if (action === 'getPendingPushNotifications') {
      return jsonOut_({ ok: true, data: handleGetPendingPush_(ss, actor, payload) });
    }

    if (action === 'bootstrap') {
      return jsonOut_({ ok: true, data: handleBootstrap_(ss, actor, payload) });
    }

    if (action === 'downloadWorkspaceFile') {
      return jsonOut_({ ok: true, data: handleDownloadWorkspaceFile_(ss, payload) });
    }

    if (action === 'getEmailSenderInfo') {
      return jsonOut_({ ok: true, data: { senders: [], defaultFrom: '', accountEmail: '', remainingQuota: 0, gmailAvailable: false, gmailWarning: 'Пощата не е свързана в F CRM.', defaultSenderName: 'Flexi Home', actorEmail: actor.email || '' } });
    }

    // All state-mutating actions run under LockService to prevent concurrent write corruption
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(15000)) {
      return jsonOut_({ ok: false, error: 'Системата в момента записва друга операция, моля опитайте отново.' });
    }

    try {
      const result = dispatchMutation_(ss, actor, action, payload, token);
      const affected = ACTION_AFFECTED_DOMAINS[action];
      if (affected) {
        bumpDomainVersions_(affected);
      }
      return jsonOut_({ ok: true, data: result });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function dispatchMutation_(ss, actor, action, payload, token) {
  switch (action) {
    case 'logout':
      return handleLogout_(ss, token);
    case 'changePassword':
      return handleChangePassword_(ss, actor, payload, token);
    case 'updateOwnProfile':
      return handleUpdateOwnProfile_(ss, actor, payload);
    case 'createUser':
      return handleCreateUser_(ss, actor, payload);
    case 'updateUser':
      return handleUpdateUser_(ss, actor, payload);
    case 'resetUserPassword':
      return handleResetUserPassword_(ss, actor, payload);
    case 'savePushSubscription':
      return handleSavePushSub_(ss, actor, payload);
    case 'removePushSubscription':
      return handleRemovePushSub_(ss, actor, payload);
    case 'sendTestPush':
      return handleSendTestPush_(ss, actor);
    case 'createCustomer':
      return handleCreateCustomer_(ss, actor, payload);
    case 'updateCustomer':
      return handleUpdateCustomer_(ss, actor, payload);
    case 'updateCustomerStage':
      return handleUpdateCustomerStage_(ss, actor, payload);
    case 'updateCustomerTags':
      return handleUpdateCustomerTags_(ss, actor, payload);
    case 'updateCustomerCardStyle':
      return handleUpdateCustomerCardStyle_(ss, actor, payload);
    case 'saveCustomerTagCatalog':
      return handleSaveCustomerTagCatalog_(ss, actor, payload);
    case 'deleteCustomer':
      return handleDeleteCustomer_(ss, actor, payload);
    case 'saveQuoteTemplate':
      return handleSaveQuoteTemplate_(ss, actor, payload);
    case 'deleteQuoteTemplate':
      return handleDeleteQuoteTemplate_(ss, actor, payload);
    case 'saveCustomerProject':
      return handleSaveCustomerProject_(ss, actor, payload);
    case 'deleteCustomerProject':
      return handleDeleteCustomerProject_(ss, actor, payload);
    case 'saveWorkspaceItem':
      return handleSaveWorkspaceItem_(ss, actor, payload);
    case 'deleteWorkspaceItem':
      return handleDeleteWorkspaceItem_(ss, actor, payload);
    case 'uploadWorkspaceFile':
      return handleUploadWorkspaceFile_(ss, actor, payload);
    case 'addItemComment':
      return handleAddItemComment_(ss, actor, payload);
    case 'deleteItemComment':
      return handleDeleteItemComment_(ss, actor, payload);
    case 'savePricingItem':
      return handleSavePricingItem_(ss, actor, payload);
    case 'deletePricingItem':
      return handleDeletePricingItem_(ss, actor, payload);
    case 'saveLogisticsPayment':
      return handleSaveLogisticsPayment_(ss, actor, payload);
    case 'sendCustomerMessage':
      return handleSendCustomerMessage_(ss, actor, payload);
    case 'toggleCustomerMessagePin':
      return handleToggleCustomerMessagePin_(ss, actor, payload);
    case 'toggleCustomerMessageReaction':
      return handleToggleCustomerMessageReaction_(ss, actor, payload);
    case 'sendCustomerEmail':
      throw new Error('Пощата не е свързана в F CRM.');
    case 'syncInboundEmailsNow':
      throw new Error('Пощата не е свързана в F CRM.');
    case 'approveInboundEmail':
      throw new Error('Пощата не е свързана в F CRM.');
    case 'linkInboundEmail':
      throw new Error('Пощата не е свързана в F CRM.');
    case 'dismissInboundEmail':
      throw new Error('Пощата не е свързана в F CRM.');
    case 'markEmailNotSpam':
      throw new Error('Пощата не е свързана в F CRM.');
    case 'markCustomerMessagesRead':
      return handleMarkMessagesRead_(ss, actor, payload);
    case 'saveTask':
      return handleSaveTask_(ss, actor, payload);
    case 'toggleTask':
      return handleToggleTask_(ss, actor, payload);
    case 'deleteTask':
      return handleDeleteTask_(ss, actor, payload);
    case 'saveCalendarEvent':
      return handleSaveCalendarEvent_(ss, actor, payload);
    case 'deleteCalendarEvent':
      return handleDeleteCalendarEvent_(ss, actor, payload);
    case 'saveJournalEntry':
      return handleSaveJournalEntry_(ss, actor, payload);
    case 'deleteJournalEntry':
      return handleDeleteJournalEntry_(ss, actor, payload);
    case 'markNotificationsRead':
      return handleMarkNotificationsRead_(ss, actor, payload);
    case 'importCustomersBatch':
      return handleImportCustomersBatch_(ss, actor, payload);
    case 'triggerBackupNow':
      requireAdmin_(actor);
      return runNightlyBackup();
    default:
      throw new Error('Неизвестно действие: ' + action);
  }
}

/* =========================================================================
 * 3. AUTHENTICATION & USER MANAGEMENT (RBAC)
 * ========================================================================= */

function handleLogin_(ss, payload) {
  const username = String(payload.username || '').trim().toLowerCase();
  const password = String(payload.password || '');
  if (!username || !password) {
    return { ok: false, error: 'Необходими са потребителско име и парола.' };
  }

  const rateKey = 'fcrm_login_fail_' + sha256Hex_(username);
  const cache = CacheService.getScriptCache();
  const failCount = Number(cache.get(rateKey) || '0');
  if (failCount >= LOGIN_MAX_FAILS) {
    return {
      ok: false,
      code: 'RATE_LIMITED',
      error: 'Твърде много неуспешни опити за вход. Моля, опитайте отново след 15 минути.',
    };
  }

  const users = readTable_(ss, 'users');
  const user = users.find(function (u) {
    return String(u.username).toLowerCase() === username;
  });
  if (!user || !toBool_(user.active) || !verifyPassword_(password, String(user.salt), String(user.passwordHash))) {
    cache.put(rateKey, String(failCount + 1), LOGIN_LOCKOUT_SECONDS);
    return { ok: false, error: 'Грешно потребителско име или парола.' };
  }

  cache.remove(rateKey);

  // Transparently upgrade any legacy v1 single-round hash to v2 stretched hash
  if (String(user.passwordHash).indexOf('v2$') !== 0) {
    const upgradedSalt = randomHex_(16);
    updateRowById_(ss, 'users', user.id, {
      salt: upgradedSalt,
      passwordHash: hashPassword_(password, upgradedSalt),
    });
  }

  const rawToken = randomHex_(32);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 86400000);
  appendRow_(ss, 'sessions', {
    tokenHash: sha256Hex_(rawToken),
    userId: user.id,
    expiresAt: expires.toISOString(),
    deviceLabel: String(payload.deviceLabel || 'PWA'),
    createdAt: now.toISOString(),
  });

  return {
    ok: true,
    data: {
      token: rawToken,
      user: sanitizeUser_(user),
    },
  };
}

function getAuthCacheKey_(tokenHash) {
  const state = getDomainVersions_();
  return 'fcrm_auth_' + state.domains.users + '_' + state.domains.sessions + '_' + tokenHash;
}

function authenticateTokenCached_(rawToken) {
  if (!rawToken) return null;
  const hash = sha256Hex_(rawToken);
  const raw = CacheService.getScriptCache().get(getAuthCacheKey_(hash));
  if (!raw) return null;
  const cached = parseJson_(raw, null);
  if (!cached || !cached.user || !cached.expiresAt) return null;
  if (String(cached.expiresAt) <= new Date().toISOString()) return null;
  return cached.user;
}

function authenticateToken_(ss, rawToken) {
  if (!rawToken) return null;
  const hash = sha256Hex_(rawToken);
  const sessions = readTable_(ss, 'sessions');
  const nowIso = new Date().toISOString();
  const session = sessions.find(function (s) {
    return String(s.tokenHash) === hash && String(s.expiresAt) > nowIso;
  });
  if (!session) return null;
  const users = readTable_(ss, 'users');
  const user = users.find(function (u) {
    return u.id === session.userId && toBool_(u.active);
  });
  if (!user) return null;
  const sanitized = sanitizeUser_(user);
  CacheService.getScriptCache().put(
    getAuthCacheKey_(hash),
    JSON.stringify({ user: sanitized, expiresAt: String(session.expiresAt) }),
    AUTH_CACHE_TTL_SECONDS
  );
  return sanitized;
}

function handleLogout_(ss, rawToken) {
  const hash = sha256Hex_(rawToken);
  deleteRowByField_(ss, 'sessions', 'tokenHash', hash);
  CacheService.getScriptCache().remove(getAuthCacheKey_(hash));
  return { loggedOut: true };
}

function handleChangePassword_(ss, actor, payload, currentRawToken) {
  const currentPwd = String(payload.currentPassword || '');
  const newPwd = String(payload.newPassword || '');
  if (newPwd.length < 6) throw new Error('Новата парола трябва да е поне 6 символа.');
  const users = readTable_(ss, 'users');
  const row = users.find(function (u) { return u.id === actor.id; });
  if (!row || !verifyPassword_(currentPwd, String(row.salt), String(row.passwordHash))) {
    throw new Error('Текущата парола е грешна.');
  }
  const newSalt = randomHex_(16);
  updateRowById_(ss, 'users', actor.id, {
    salt: newSalt,
    passwordHash: hashPassword_(newPwd, newSalt),
  });
  // Revoke all other active sessions for this user while keeping the current session signed in
  const currentHash = currentRawToken ? sha256Hex_(currentRawToken) : '';
  const sh = ss.getSheetByName('sessions');
  if (sh && sh.getLastRow() > 1) {
    const data = sh.getDataRange().getValues();
    const headers = SHEET_SCHEMAS.sessions;
    const tokenIdx = headers.indexOf('tokenHash');
    const userIdx = headers.indexOf('userId');
    for (let i = data.length - 1; i >= 1; i--) {
      if (String(data[i][userIdx]) === String(actor.id) && String(data[i][tokenIdx]) !== currentHash) {
        sh.deleteRow(i + 1);
      }
    }
  }
  return { changed: true };
}

function handleCreateUser_(ss, actor, payload) {
  requireAdmin_(actor);
  const username = String(payload.username || '').trim().toLowerCase();
  const password = String(payload.password || '');
  const role = String(payload.role || 'SALES');
  if (VALID_ROLES.indexOf(role) === -1) {
    throw new Error('Невалидна потребителска роля.');
  }
  if (username.length < 3 || password.length < 6) {
    throw new Error('Потребителското име трябва да е поне 3, а паролата поне 6 символа.');
  }
  if (role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
    throw new Error('Само Супер Админ може да назначава друг Супер Админ.');
  }
  const existing = readTable_(ss, 'users').some(function (u) {
    return String(u.username).toLowerCase() === username;
  });
  if (existing) throw new Error('Това потребителско име вече е регистрирано.');

  const phone = validateTeamPhone_(payload.phone);
  const salt = randomHex_(16);
  const newUser = {
    id: 'usr_' + Utilities.getUuid().slice(0, 8),
    username: username,
    passwordHash: hashPassword_(password, salt),
    salt: salt,
    fullName: String(payload.fullName || username).trim(),
    email: String(payload.email || '').trim(),
    phone: phone,
    role: role,
    canViewCosts: role === 'SUPER_ADMIN' || role === 'ADMIN' ? true : Boolean(payload.canViewCosts),
    active: true,
    createdAt: new Date().toISOString(),
  };
  appendRow_(ss, 'users', newUser);
  return sanitizeUser_(newUser);
}

function handleUpdateUser_(ss, actor, payload) {
  requireAdmin_(actor);
  const targetId = String(payload.id || '');
  const users = readTable_(ss, 'users');
  const target = users.find(function (u) { return u.id === targetId; });
  if (!target) throw new Error('Потребителят не е намерен.');
  if (target.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
    throw new Error('Акаунтът на Супер Админ не може да бъде променян.');
  }
  const role = String(payload.role || target.role);
  if (VALID_ROLES.indexOf(role) === -1) {
    throw new Error('Невалидна потребителска роля.');
  }
  if (role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
    throw new Error('Само Супер Админ може да дава права на Супер Админ.');
  }
  const nextActive = payload.active != null ? Boolean(payload.active) : toBool_(target.active);
  if (target.role === 'SUPER_ADMIN' && (role !== 'SUPER_ADMIN' || !nextActive)) {
    const remainingSuperAdmins = users.filter(function (u) {
      return u.id !== targetId && u.role === 'SUPER_ADMIN' && toBool_(u.active);
    });
    if (remainingSuperAdmins.length === 0) {
      throw new Error('Последният активен Супер Админ не може да бъде понижаван или деактивиран.');
    }
  }
  const nextFullName = String(payload.fullName != null ? payload.fullName : target.fullName).trim();
  if (nextFullName.length < 2 || nextFullName.length > 100) {
    throw new Error('Името и фамилията трябва да са между 2 и 100 символа.');
  }
  const nextUsername = String(payload.username != null ? payload.username : target.username)
    .trim()
    .toLowerCase();
  if (nextUsername.length < 3 || nextUsername.length > 40 || !/^[a-z0-9._-]+$/.test(nextUsername)) {
    throw new Error('Потребителското име трябва да е 3–40 символа (букви, цифри, точка, долна черта или тире).');
  }
  const usernameConflict = users.find(function (u) {
    return u.id !== targetId && String(u.username || '').toLowerCase() === nextUsername;
  });
  if (usernameConflict) {
    throw new Error('Това потребителско име вече се използва от друг член на екипа.');
  }
  const nextEmail = String(payload.email != null ? payload.email : target.email).trim();
  if (nextEmail.length > 120 || (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail))) {
    throw new Error('Въведете валиден имейл адрес.');
  }
  const nextPhone = validateTeamPhone_(payload.phone != null ? payload.phone : target.phone);
  const updates = {
    username: nextUsername,
    fullName: nextFullName,
    email: nextEmail,
    phone: nextPhone,
    role: role,
    canViewCosts:
      role === 'SUPER_ADMIN' || role === 'ADMIN'
        ? true
        : payload.canViewCosts != null
          ? Boolean(payload.canViewCosts)
          : toBool_(target.canViewCosts),
    active: nextActive,
  };
  if (!updateRowById_(ss, 'users', targetId, updates)) {
    throw new Error('Потребителят не можа да бъде актуализиран.');
  }
  if (!nextActive) {
    deleteRowByField_(ss, 'sessions', 'userId', targetId);
  }
  return sanitizeUser_(Object.assign({}, target, updates));
}

function handleUpdateOwnProfile_(ss, actor, payload) {
  const req = payload || {};
  const users = readTable_(ss, 'users');
  const target = users.find(function (u) { return u.id === actor.id; });
  if (!target) throw new Error('Потребителският акаунт не е намерен.');

  const fullName = String(req.fullName != null ? req.fullName : target.fullName).trim();
  if (fullName.length < 2 || fullName.length > 100) {
    throw new Error('Името и фамилията трябва да са между 2 и 100 символа.');
  }

  const username = String(req.username != null ? req.username : target.username)
    .trim()
    .toLowerCase();
  if (username.length < 3 || username.length > 40 || !/^[a-z0-9._-]+$/.test(username)) {
    throw new Error('Потребителското име трябва да е 3–40 символа (букви, цифри, точка, долна черта или тире).');
  }
  const conflict = users.find(function (u) {
    return u.id !== actor.id && String(u.username || '').toLowerCase() === username;
  });
  if (conflict) {
    throw new Error('Това потребителско име вече се използва от друг член на екипа.');
  }

  const email = String(req.email != null ? req.email : target.email).trim();
  if (email.length > 120 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw new Error('Въведете валиден имейл адрес.');
  }
  const phone = validateTeamPhone_(req.phone != null ? req.phone : target.phone);

  const updates = {
    fullName: fullName,
    username: username,
    email: email,
    phone: phone,
  };
  if (!updateRowById_(ss, 'users', actor.id, updates)) {
    throw new Error('Профилът не можа да бъде актуализиран.');
  }
  return sanitizeUser_(Object.assign({}, target, updates));
}

function handleResetUserPassword_(ss, actor, payload) {
  requireAdmin_(actor);
  const targetId = String(payload.id || '');
  const newPassword = String(payload.newPassword || '');
  if (newPassword.length < 6) throw new Error('Паролата трябва да е поне 6 символа.');
  const users = readTable_(ss, 'users');
  const target = users.find(function (u) { return u.id === targetId; });
  if (!target) throw new Error('Потребителят не е намерен.');
  if (target.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
    throw new Error('Паролата на Супер Админ може да бъде нулирана само от Супер Админ.');
  }
  const newSalt = randomHex_(16);
  updateRowById_(ss, 'users', targetId, {
    salt: newSalt,
    passwordHash: hashPassword_(newPassword, newSalt),
  });
  deleteRowByField_(ss, 'sessions', 'userId', targetId);
  return { reset: true };
}

/* =========================================================================
 * 4. BOOTSTRAP (SERVER-SIDE RBAC & COST STRIPPING)
 * ========================================================================= */

function handleBootstrap_(ss, actor, payload) {
  const req = payload || {};
  const props = PropertiesService.getScriptProperties();
  const state = getDomainVersions_();
  const canSeeCosts = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN' || Boolean(actor.canViewCosts);
  const roleKey = actor.role + ':' + (canSeeCosts ? '1' : '0') + ':' + actor.id;

  const sameRole = String(req.clientRoleKey || '') === roleKey;
  if (sameRole && Number(req.clientVersion || 0) === state.rev) {
    return {
      unchanged: true,
      partial: false,
      version: state.rev,
      domainVersions: state.domains,
      roleKey: roleKey,
      user: actor,
    };
  }

  const clientDomains =
    sameRole && req.clientDomains && typeof req.clientDomains === 'object'
      ? req.clientDomains
      : null;
  const isPartial = Boolean(clientDomains);

  const shouldLoad = function (domain) {
    if (!isPartial) return true;
    return Number(clientDomains[domain] || 0) !== Number(state.domains[domain] || 0);
  };

  const out = {
    unchanged: false,
    partial: isPartial,
    version: state.rev,
    domainVersions: state.domains,
    roleKey: roleKey,
    user: actor,
    vapidPublicKey: props.getProperty('VAPID_PUBLIC_KEY') || '',
  };

  if (shouldLoad('users')) {
    out.users = readTable_(ss, 'users').map(sanitizeUser_);
  }

  if (shouldLoad('customers')) {
    out.customers = readTable_(ss, 'customers').map(function (c) {
      return Object.assign({}, c, {
        includesInstallation: toBool_(c.includesInstallation),
        tags: sanitizeTagIds_(parseJson_(c.tagsJson, [])),
        cardColor: sanitizeCustomerCardColor_(c.cardColor),
        pinned: toBool_(c.pinned),
        pinnedAt: String(c.pinnedAt || ''),
      });
    });
  }

  if (shouldLoad('customerTags')) {
    const metaRowsForTags = readTable_(ss, 'app_meta');
    const tagRow = metaRowsForTags.find(function (r) { return r.key === 'customerTagsJson'; });
    if (tagRow && tagRow.value) {
      const parsedCatalog = sanitizeTagCatalog_(parseJson_(tagRow.value, []));
      if (parsedCatalog.length > 0) {
        out.customerTags = parsedCatalog;
      }
    }
  }

  if (shouldLoad('quoteTemplates')) {
    out.quoteTemplates = readTable_(ss, 'quote_templates').map(function (t) {
      return {
        id: String(t.id || ''),
        name: String(t.name || ''),
        productGroup: String(t.productGroup || 'prefab_materials'),
        modelName: String(t.modelName || ''),
        language: String(t.language || 'en') === 'tr' ? 'tr' : 'en',
        headerTitle: String(t.headerTitle || ''),
        introText: String(t.introText || ''),
        technicalSpecs: String(t.technicalSpecs || ''),
        paymentTerms: String(t.paymentTerms || ''),
        deliveryTerms: String(t.deliveryTerms || ''),
        validityDays: Number(t.validityDays || 15),
        footerNote: String(t.footerNote || ''),
        letterheadDataUrl: String(t.letterheadDataUrl || ''),
        letterheadFileName: String(t.letterheadFileName || ''),
        letterheadDriveFileId: String(t.letterheadDriveFileId || ''),
        letterheadUrl: String(t.letterheadUrl || ''),
        createdBy: String(t.createdBy || ''),
        createdAt: String(t.createdAt || ''),
        updatedAt: String(t.updatedAt || ''),
      };
    });
  }

  if (shouldLoad('customerProjects')) {
    out.customerProjects = readTable_(ss, 'customer_projects').map(function (p) {
      return {
        id: String(p.id || ''),
        customerId: String(p.customerId || ''),
        projectName: String(p.projectName || ''),
        productGroup: String(p.productGroup || 'prefab_materials'),
        modelName: String(p.modelName || ''),
        country: String(p.country || ''),
        city: String(p.city || ''),
        deliveryAddress: String(p.deliveryAddress || ''),
        stage: String(p.stage || 'new_lead'),
        estimatedValueEur: Number(p.estimatedValueEur || 0),
        includesInstallation: toBool_(p.includesInstallation),
        notes: String(p.notes || ''),
        createdBy: String(p.createdBy || ''),
        createdAt: String(p.createdAt || ''),
        updatedAt: String(p.updatedAt || ''),
      };
    });
  }

  if (shouldLoad('inboundEmails')) {
    out.inboundEmails = readInboundEmailsForBootstrap_(ss);
  }

  if (shouldLoad('customerEmails')) {
    out.customerEmails = readCustomerEmailsForBootstrap_(ss);
  }

  if (shouldLoad('workspaceItems')) {
    out.workspaceItems = readTable_(ss, 'workspace_items').map(function (w) {
      return Object.assign({}, w, {
        pinned: toBool_(w.pinned),
        fileSize: Number(w.fileSize || 0),
      });
    });
  }

  if (shouldLoad('itemComments')) {
    out.itemComments = readTable_(ss, 'item_comments');
  }

  if (shouldLoad('pricingItems')) {
    // Strict server-side cost stripping for unauthorized roles
    out.pricingItems = readTable_(ss, 'pricing_items').map(function (p) {
      const base = {
        id: p.id,
        customerId: p.customerId,
        itemName: p.itemName,
        unit: p.unit,
        quantity: Number(p.quantity || 1),
        sellPrice: Number(p.sellPrice || 0),
        sellCurrency: p.sellCurrency || 'EUR',
        fxUsdToEur: Number(p.fxUsdToEur) > 0 ? Number(p.fxUsdToEur) : 0,
        fxTryToEur: Number(p.fxTryToEur) > 0 ? Number(p.fxTryToEur) : 0,
        notes: p.notes || '',
        updatedAt: p.updatedAt || '',
      };
      if (canSeeCosts) {
        base.supplierName = p.supplierName || '';
        base.costPrice = Number(p.costPrice || 0);
        base.costCurrency = p.costCurrency || 'EUR';
      }
      return base;
    });
  }

  if (shouldLoad('logisticsPayments')) {
    out.logisticsPayments = readTable_(ss, 'logistics_payments').map(function (lp) {
      const owner = VALID_LOGISTICS_OWNERS.indexOf(String(lp.logisticsOwner || '')) !== -1
        ? String(lp.logisticsOwner)
        : 'customer';
      return {
        id: lp.id,
        customerId: lp.customerId,
        logisticsOwner: owner,
        incoterms: lp.incoterms || 'EXW',
        container40hcCount: Number(lp.container40hcCount || 0),
        truckCount: Number(lp.truckCount || 0),
        destinationPort: lp.destinationPort || '',
        leadTimeDays: Number(lp.leadTimeDays || 21),
        notes: lp.notes || '',
        milestones: parseJson_(lp.milestonesJson, []),
        updatedAt: lp.updatedAt || '',
      };
    });
  }

  if (shouldLoad('customerMessages')) {
    out.customerMessages = readTable_(ss, 'customer_messages').map(function (m) {
      return {
        id: m.id,
        customerId: m.customerId,
        authorId: m.authorId,
        body: m.body,
        mentions: parseJson_(m.mentionsJson, []),
        readBy: parseJson_(m.readByJson, []),
        pinned: toBool_(m.pinned),
        pinnedAt: String(m.pinnedAt || ''),
        pinnedBy: String(m.pinnedBy || ''),
        reactions: sanitizeMessageReactions_(parseJson_(m.reactionsJson, {})),
        createdAt: m.createdAt,
      };
    });
  }

  if (shouldLoad('tasks')) {
    out.tasks = readTable_(ss, 'tasks').map(function (t) {
      return {
        id: t.id,
        customerId: t.customerId,
        title: t.title,
        notes: t.notes || '',
        dueAt: normalizeScheduleString_(t.dueAt),
        assignedTo: t.assignedTo || '',
        notifyUsers: parseJson_(t.notifyUsersJson, []),
        completed: toBool_(t.completed),
        completedAt: t.completedAt || '',
        createdBy: t.createdBy || '',
        createdAt: t.createdAt || '',
      };
    });
  }

  if (shouldLoad('calendarEvents')) {
    // Strict visibility filtering for targeted calendar events
    out.calendarEvents = readTable_(ss, 'calendar_events')
      .map(function (ev) {
        return {
          id: ev.id,
          title: ev.title,
          type: ev.type || 'meeting',
          customerId: ev.customerId || '',
          startAt: normalizeScheduleString_(ev.startAt),
          endAt: normalizeScheduleString_(ev.endAt),
          description: ev.description || '',
          visibleTo: parseJson_(ev.visibleToJson, ['ALL']),
          notifyEmail: toBool_(ev.notifyEmail),
          createdBy: ev.createdBy || '',
          createdAt: ev.createdAt || '',
        };
      })
      .filter(function (ev) {
        if (actor.role === 'SUPER_ADMIN' || ev.createdBy === actor.id) return true;
        return ev.visibleTo.indexOf('ALL') !== -1 || ev.visibleTo.indexOf(actor.id) !== -1;
      });
  }

  if (shouldLoad('managementJournal')) {
    out.managementJournal = readTable_(ss, 'management_journal').map(function (j) {
      return {
        id: j.id,
        date: j.date,
        title: j.title,
        attendees: parseJson_(j.attendeesJson, []),
        summary: j.summary || '',
        decisions: parseJson_(j.decisionsJson, []),
        isMilestone: toBool_(j.isMilestone),
        milestoneTag: j.milestoneTag || '',
        pinned: toBool_(j.pinned),
        color: j.color || 'white',
        createdBy: j.createdBy || '',
        createdAt: j.createdAt || '',
        updatedAt: j.updatedAt || '',
      };
    });
  }

  if (shouldLoad('notifications')) {
    out.notifications = readTable_(ss, 'notifications')
      .filter(function (n) { return n.recipientUserId === actor.id; })
      .map(function (n) {
        return {
          id: n.id,
          recipientUserId: n.recipientUserId,
          type: n.type,
          title: n.title,
          body: n.body,
          linkPath: n.linkPath || '/',
          read: toBool_(n.read),
          createdAt: n.createdAt,
        };
      })
      .slice(-100);
  }

  if (shouldLoad('activityLogs')) {
    out.activityLogs = readTable_(ss, 'activity_logs').slice(-200);
  }

  if (shouldLoad('backupStatus')) {
    const metaRows = readTable_(ss, 'app_meta');
    const meta = {};
    metaRows.forEach(function (r) { meta[r.key] = r.value; });
    out.backupStatus = {
      lastBackupAt: meta.lastBackupAt || '',
      lastBackupUrl: meta.lastBackupUrl || '',
      backupCount: Number(meta.backupCount || 0),
      autoSchedule: 'Her gece 03:00 (Google Drive)',
    };
  }

  return out;
}

/* =========================================================================
 * 5. CUSTOMERS, WORKSPACE, FILES, PRICING, CHAT, TASKS, CALENDAR, JOURNAL
 * ========================================================================= */

function handleCreateCustomer_(ss, actor, payload) {
  requireWrite_(actor);
  const rawStage = String(payload.stage || 'new_lead');
  if (!Object.prototype.hasOwnProperty.call(ALLOWED_CUSTOMER_STAGES, rawStage)) {
    throw new Error('Невалиден етап на клиент: ' + rawStage);
  }
  const now = new Date().toISOString();
  const id = 'cus_' + Utilities.getUuid().slice(0, 8);
  const folder = ensureCustomerDriveFolder_(String(payload.companyName || id));

  const isPinned = Boolean(payload.pinned);
  const cardColor = sanitizeCustomerCardColor_(payload.cardColor);
  const customer = {
    id: id,
    companyName: String(payload.companyName || '').trim(),
    contactName: String(payload.contactName || '').trim(),
    phone: String(payload.phone || '').trim(),
    email: String(payload.email || '').trim(),
    country: String(payload.country || '').trim(),
    city: String(payload.city || '').trim(),
    address: String(payload.address || '').trim(),
    productGroup: String(payload.productGroup || 'prefab_materials'),
    stage: rawStage,
    rejectionReason: String(payload.rejectionReason || '').trim().slice(0, 300),
    includesInstallation: Boolean(payload.includesInstallation),
    assignedTo: String(payload.assignedTo || actor.id),
    driveFolderId: folder.id,
    driveFolderUrl: folder.url,
    createdBy: actor.id,
    createdAt: now,
    updatedAt: now,
    tagsJson: JSON.stringify(sanitizeTagIds_(payload.tags)),
    cardColor: cardColor,
    pinned: isPinned,
    pinnedAt: isPinned ? now : '',
  };
  appendRow_(ss, 'customers', customer);
  logActivity_(ss, id, actor.id, 'Нов клиент', actor.fullName + ' добави клиента (' + customer.country + ')');

  // Notify all other active team members
  notifyTeam_(ss, actor.id, null, {
    type: 'new_customer',
    title: 'Нов клиент: ' + customer.companyName,
    body: actor.fullName + ' (' + customer.country + ') добави нов клиент.',
    linkPath: '/customer/' + id,
  });

  return Object.assign({}, customer, {
    tags: sanitizeTagIds_(payload.tags),
    cardColor: cardColor,
    pinned: isPinned,
    pinnedAt: customer.pinnedAt,
  });
}

function ensureWebhookSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = String(props.getProperty('WEBHOOK_SECRET') || '').trim();
  if (!secret) {
    secret =
      'fcrm_wh_' +
      Utilities.getUuid().replace(/-/g, '') +
      Utilities.getUuid().replace(/-/g, '');
    props.setProperty('WEBHOOK_SECRET', secret);
  }
  return secret;
}

function ensureWebhookSecret() {
  return ensureWebhookSecret_();
}

function mapWebsiteProductGroup_(raw) {
  const s = String(raw || '').toLowerCase();
  if (!s) return 'prefab_materials';
  if (
    s.indexOf('container') !== -1 ||
    s.indexOf('commercial modular') !== -1 ||
    s.indexOf('konteyner') !== -1
  ) {
    return 'flatpack_container';
  }
  if (
    s.indexOf('galvanized steel') !== -1 ||
    s.indexOf('roof truss') !== -1 ||
    s.indexOf('light steel') !== -1 ||
    s.indexOf('каркас') !== -1 ||
    s.indexOf('lgs') !== -1
  ) {
    return 'light_steel';
  }
  if (s.indexOf('steel structure') !== -1 || s.indexOf('hangar') !== -1) {
    return 'steel_hangar';
  }
  if (s.indexOf('workforce') !== -1 || s.indexOf('camp') !== -1 || s.indexOf('мобилна') !== -1) {
    return 'workforce_camp';
  }
  if (
    s.indexOf('fibercement') !== -1 ||
    s.indexOf('betopan') !== -1 ||
    s.indexOf('press panel') !== -1 ||
    s.indexOf('ckd') !== -1 ||
    s.indexOf('prefabricated home') !== -1 ||
    s.indexOf('modular home') !== -1 ||
    s.indexOf('prefab') !== -1
  ) {
    return 'prefab_materials';
  }
  return 'other';
}

function handleWebhookCreateLead_(ss, payload) {
  const contactName = String(payload.contactName || '').trim().slice(0, 120);
  const rawCompany = String(payload.companyName || '').trim().slice(0, 160);
  const email = String(payload.email || '').trim().slice(0, 120);
  const phone = String(payload.phone || '').trim().slice(0, 60);
  const country = String(payload.country || '').trim().slice(0, 80);
  const city = String(payload.city || '').trim().slice(0, 80);
  const productLine = String(payload.productLine || '').trim().slice(0, 160);
  const projectQuantity = String(payload.projectQuantity || '').trim().slice(0, 120);
  const subject = String(payload.subject || '').trim().slice(0, 160);
  const message = String(payload.message || '').trim().slice(0, 4000);
  const formId = String(payload.formId || '').trim().slice(0, 32);
  const formTitle = String(payload.formTitle || '').trim().slice(0, 120);
  const language = String(payload.language || '').trim().slice(0, 16);
  const rawSourceUrl = String(payload.sourceUrl || '').trim().slice(0, 300);
  const sourceUrl = /^https?:\/\//i.test(rawSourceUrl) || rawSourceUrl.indexOf('/') === 0
    ? rawSourceUrl
    : '';

  if (!rawCompany && !contactName && !email && !phone) {
    throw new Error('Изисква се поне име на фирма, лице за контакт, имейл или телефон.');
  }

  const companyName = rawCompany || contactName || email || phone;
  const productGroup = mapWebsiteProductGroup_(productLine || payload.productGroup);

  // Idempotent 120s duplicate submission guard (prevents double-submit / retry duplicates)
  const dedupRaw = [
    email.toLowerCase(),
    phone.replace(/\s+/g, ''),
    companyName.toLowerCase(),
    formId,
    message.slice(0, 200).toLowerCase(),
  ].join('|');
  const dedupDigest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, dedupRaw)
    .map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); })
    .join('')
    .slice(0, 32);
  const dedupKey = 'fcrm_wh_dedup_' + dedupDigest;
  const cache = CacheService.getScriptCache();
  const cachedCustomerId = cache.get(dedupKey);
  if (cachedCustomerId) {
    return {
      id: cachedCustomerId,
      companyName: companyName,
      productGroup: productGroup,
      deduplicated: true,
    };
  }

  const now = new Date().toISOString();
  const id = 'cus_' + Utilities.getUuid().slice(0, 8);
  let folder = { id: '', url: '' };
  try {
    folder = ensureCustomerDriveFolder_(companyName || id);
  } catch (e) {
    // Never lose a website lead due to transient Drive folder creation issues
  }

  const users = readTable_(ss, 'users').filter(function (u) { return toBool_(u.active); });
  const defaultOwner =
    users.find(function (u) { return u.role === 'SUPER_ADMIN'; }) ||
    users.find(function (u) { return u.role === 'ADMIN'; }) ||
    users[0];

  const customer = {
    id: id,
    companyName: companyName,
    contactName: contactName,
    phone: phone,
    email: email,
    country: country || 'Belirtilmedi',
    city: city,
    address: '',
    productGroup: productGroup,
    stage: 'new_lead',
    rejectionReason: '',
    includesInstallation: false,
    assignedTo: defaultOwner ? String(defaultOwner.id) : '',
    driveFolderId: folder.id,
    driveFolderUrl: folder.url,
    createdBy: 'website_form',
    createdAt: now,
    updatedAt: now,
    tagsJson: '[]',
  };
  appendRow_(ss, 'customers', customer);

  // Save full form details as a pinned note in the customer workspace
  const noteLines = [];
  if (formTitle || formId) {
    noteLines.push('Form: ' + [formTitle, formId ? '(#' + formId + ')' : ''].filter(Boolean).join(' '));
  }
  if (language) noteLines.push('Dil: ' + language.toUpperCase());
  if (sourceUrl) noteLines.push('Sayfa: ' + sourceUrl);
  if (productLine) noteLines.push('Продукт / Система: ' + productLine);
  if (projectQuantity) noteLines.push('Miktar / Kapsam: ' + projectQuantity);
  if (subject) noteLines.push('Konu: ' + subject);
  const webhookSavedFiles = [];
  if (Array.isArray(payload.attachments) && payload.attachments.length > 0 && folder.id) {
    try {
      const parentFolder = DriveApp.getFolderById(folder.id);
      const incomingFolder = getOrCreateChildFolder_(parentFolder, '01_Gelen_Dosyalar');
      let whBytesTotal = 0;
      const maxWhBytes = 15 * 1024 * 1024;
      const maxWhBase64Chars = Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 4096;
      const whAtts = payload.attachments.slice(0, 5);
      for (let wi = 0; wi < whAtts.length; wi++) {
        const wa = whAtts[wi] || {};
        const waName = String(wa.fileName || '').replace(/[\\/:*?"<>|]/g, '_').trim();
        const waB64 = String(wa.base64Data || '');
        if (!waName || !waB64 || waB64.length > maxWhBase64Chars) continue;
        const safeMime = normalizeSafeAttachmentMime_(waName, wa.mimeType);
        if (!safeMime) continue;
        const waBytes = Utilities.base64Decode(waB64);
        if (waBytes.length <= 0 || waBytes.length > MAX_UPLOAD_BYTES || whBytesTotal + waBytes.length > maxWhBytes) {
          continue;
        }
        whBytesTotal += waBytes.length;
        const waBlob = Utilities.newBlob(waBytes, safeMime, waName);
        const waDrive = incomingFolder.createFile(waBlob);
        appendRow_(ss, 'workspace_items', {
          id: 'wrk_' + Utilities.getUuid().slice(0, 8),
          customerId: id,
          bucket: 'client_file',
          title: waName,
          content: 'Web sitesi form eki' + (formTitle ? ' (' + formTitle + ')' : ''),
          color: 'ice',
          pinned: false,
          fileName: waName,
          mimeType: safeMime,
          fileSize: waBytes.length,
          driveFileId: waDrive.getId(),
          driveUrl: waDrive.getUrl(),
          versionLabel: '',
          createdBy: 'website_form',
          createdAt: now,
          updatedAt: now,
        });
        webhookSavedFiles.push(waName);
      }
    } catch (whAttErr) {
      // Never lose a website lead due to attachment upload failure
    }
  }
  if (webhookSavedFiles.length > 0) {
    noteLines.push('Ek Dosyalar: ' + webhookSavedFiles.join(', '));
  }
  if (message) {
    if (noteLines.length > 0) noteLines.push('');
    noteLines.push('Mesaj:');
    noteLines.push(message);
  }
  if (noteLines.length > 0) {
    appendRow_(ss, 'workspace_items', {
      id: 'wrk_' + Utilities.getUuid().slice(0, 8),
      customerId: id,
      bucket: 'note',
      title: 'Web Sitesi Form Talebi',
      content: noteLines.join('\n'),
      color: 'amber',
      pinned: true,
      fileName: '',
      mimeType: '',
      fileSize: 0,
      driveFileId: '',
      driveUrl: '',
      versionLabel: '',
      createdBy: 'website_form',
      createdAt: now,
      updatedAt: now,
    });
  }

  logActivity_(
    ss,
    id,
    'website_form',
    'Web Sitesi Talebi',
    'Добавено автоматично от уеб форма (' + customer.country + ')',
  );

  notifyTeam_(ss, null, null, {
    type: 'new_customer',
    title: 'Yeni Web Talebi: ' + customer.companyName,
    body: [customer.contactName, customer.country, productLine || subject]
      .filter(Boolean)
      .join(' · '),
    linkPath: '/customer/' + id,
  });

  cache.put(dedupKey, id, 120);

  return {
    id: id,
    companyName: customer.companyName,
    productGroup: customer.productGroup,
    deduplicated: false,
  };
}

function handleUpdateCustomer_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String(payload.id || '');
  const now = new Date().toISOString();
  const updates = {
    companyName: String(payload.companyName || '').trim(),
    contactName: String(payload.contactName || '').trim(),
    phone: String(payload.phone || '').trim(),
    email: String(payload.email || '').trim(),
    country: String(payload.country || '').trim(),
    city: String(payload.city || '').trim(),
    address: String(payload.address || '').trim(),
    productGroup: String(payload.productGroup || 'prefab_materials'),
    includesInstallation: Boolean(payload.includesInstallation),
    assignedTo: String(payload.assignedTo || actor.id),
    updatedAt: now,
  };
  if (Array.isArray(payload.tags)) {
    updates.tagsJson = JSON.stringify(sanitizeTagIds_(payload.tags));
  }
  if (payload.cardColor !== undefined) {
    updates.cardColor = sanitizeCustomerCardColor_(payload.cardColor);
  }
  if (payload.pinned !== undefined) {
    const nextPinned = Boolean(payload.pinned);
    updates.pinned = nextPinned;
    updates.pinnedAt = nextPinned ? now : '';
  }
  updateRowById_(ss, 'customers', id, updates);
  logActivity_(ss, id, actor.id, 'Обновен профил', actor.fullName + ' актуализира данните на клиента');
  return Object.assign(
    { id: id },
    updates,
    Array.isArray(payload.tags) ? { tags: sanitizeTagIds_(payload.tags) } : {},
  );
}

function sanitizeCustomerCardColor_(raw) {
  const c = String(raw || '').trim();
  return VALID_CUSTOMER_CARD_COLORS.indexOf(c) !== -1 ? c : 'default';
}

function handleUpdateCustomerCardStyle_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String((payload && payload.id) || '').trim();
  if (!id) throw new Error('Липсва ID на клиента.');
  const existing = readTable_(ss, 'customers').find(function (c) { return c.id === id; });
  if (!existing) throw new Error('Клиентът не е намерен.');
  const now = new Date().toISOString();
  const updates = { updatedAt: now };
  if (payload.cardColor !== undefined) {
    updates.cardColor = sanitizeCustomerCardColor_(payload.cardColor);
  }
  if (payload.pinned !== undefined) {
    const nextPinned = Boolean(payload.pinned);
    updates.pinned = nextPinned;
    updates.pinnedAt = nextPinned
      ? (toBool_(existing.pinned) && existing.pinnedAt ? String(existing.pinnedAt) : now)
      : '';
  }
  updateRowById_(ss, 'customers', id, updates);
  return Object.assign(
    { id: id },
    updates.cardColor !== undefined ? { cardColor: updates.cardColor } : {},
    updates.pinned !== undefined ? { pinned: updates.pinned, pinnedAt: updates.pinnedAt } : {},
    { updatedAt: now },
  );
}

function sanitizeTagIds_(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = {};
  const out = [];
  for (let i = 0; i < raw.length && out.length < 12; i++) {
    const id = String(raw[i] || '').trim().slice(0, 48);
    if (id && !seen[id]) {
      seen[id] = true;
      out.push(id);
    }
  }
  return out;
}

function sanitizeTagCatalog_(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = {};
  const out = [];
  for (let i = 0; i < raw.length && out.length < 40; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim().slice(0, 48);
    const label = String(item.label || '').trim().slice(0, 32);
    const color = VALID_CUSTOMER_TAG_COLORS.indexOf(String(item.color || '')) !== -1
      ? String(item.color)
      : 'orange';
    if (id && label && !seen[id]) {
      seen[id] = true;
      out.push({ id: id, label: label, color: color });
    }
  }
  return out;
}

function handleUpdateCustomerTags_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String(payload.id || '').trim();
  if (!id) throw new Error('Липсва ID на клиента.');
  const tags = sanitizeTagIds_(payload.tags);
  const now = new Date().toISOString();
  const updated = updateRowById_(ss, 'customers', id, {
    tagsJson: JSON.stringify(tags),
    updatedAt: now,
  });
  if (!updated) {
    throw new Error('Клиентът не е намерен.');
  }
  return { id: id, tags: tags, updatedAt: now };
}

function handleSaveCustomerTagCatalog_(ss, actor, payload) {
  requireWrite_(actor);
  const catalog = sanitizeTagCatalog_(payload.tags);
  if (catalog.length === 0) {
    throw new Error('Необходим е поне 1 валиден етикет.');
  }
  setMeta_(ss, 'customerTagsJson', JSON.stringify(catalog));
  const validIds = {};
  for (let i = 0; i < catalog.length; i++) {
    validIds[catalog[i].id] = true;
  }
  const customers = readTable_(ss, 'customers');
  const now = new Date().toISOString();
  for (let i = 0; i < customers.length; i++) {
    const c = customers[i];
    if (!c.tagsJson) continue;
    let parsed = [];
    try {
      const raw = JSON.parse(String(c.tagsJson));
      if (Array.isArray(raw)) parsed = raw;
    } catch (err) {
      continue;
    }
    const cleaned = [];
    for (let j = 0; j < parsed.length; j++) {
      const tid = String(parsed[j] || '').trim();
      if (tid && validIds[tid]) cleaned.push(tid);
    }
    if (cleaned.length !== parsed.length) {
      updateRowById_(ss, 'customers', c.id, {
        tagsJson: JSON.stringify(cleaned),
        updatedAt: now,
      });
    }
  }
  return { tags: catalog };
}

const ALLOWED_CUSTOMER_STAGES = {
  new_lead: 'Нов клиент',
  quote_preparing: 'Подготовка на оферта',
  quote_sent: 'Изпратена оферта',
  accepted: 'Приета / Договор',
  in_production: 'В производство',
  delivered: 'Доставена',
  in_installation: 'В монтаж',
  completed: 'Завършена',
  passive: 'Пасивен',
  lost_customer: 'Изгубен клиент',
  lost_quote: 'Отказана оферта',
  rejected: 'Kaybedildi (Eski)',
};

function handleUpdateCustomerStage_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String(payload.id || '');
  const rawStage = String(payload.stage || 'new_lead');
  if (!Object.prototype.hasOwnProperty.call(ALLOWED_CUSTOMER_STAGES, rawStage)) {
    throw new Error('Невалиден етап на клиент: ' + rawStage);
  }
  const stage = rawStage;
  const stageLabel = ALLOWED_CUSTOMER_STAGES[stage];
  const reason = String(payload.rejectionReason || '').trim().slice(0, 300);
  const now = new Date().toISOString();
  updateRowById_(ss, 'customers', id, {
    stage: stage,
    rejectionReason: reason,
    updatedAt: now,
  });
  const customer = readTable_(ss, 'customers').find(function (c) { return c.id === id; });
  const detailText = reason
    ? actor.fullName + ' промени статуса на: ' + stageLabel + ' (' + reason + ')'
    : actor.fullName + ' промени статуса на: ' + stageLabel;
  logActivity_(ss, id, actor.id, 'Смяна на статус', detailText);

  if (customer) {
    notifyTeam_(ss, actor.id, null, {
      type: 'stage_change',
      title: customer.companyName + ' — ' + stageLabel,
      body: detailText,
      linkPath: '/customer/' + id,
    });
  }
  return { id: id, stage: stage, rejectionReason: reason, updatedAt: now };
}

function handleDeleteCustomer_(ss, actor, payload) {
  requireAdmin_(actor);
  const customerId = String(payload.id || '').trim();
  if (!customerId) {
    throw new Error('Липсва ID на клиента за изтриване.');
  }
  deleteRowByField_(ss, 'customers', 'id', customerId);
  const childTables = [
    'customer_projects',
    'customer_emails',
    'workspace_items',
    'item_comments',
    'pricing_items',
    'logistics_payments',
    'customer_messages',
    'tasks',
    'calendar_events',
    'activity_logs',
  ];
  for (let i = 0; i < childTables.length; i++) {
    deleteRowByField_(ss, childTables[i], 'customerId', customerId);
  }
  const inboundRows = readTable_(ss, 'inbound_emails');
  for (let j = 0; j < inboundRows.length; j++) {
    if (String(inboundRows[j].matchedCustomerId || '') === customerId) {
      updateRowById_(ss, 'inbound_emails', inboundRows[j].id, { matchedCustomerId: '' });
    }
  }
  deleteNotificationsForCustomer_(ss, customerId);
  return { deleted: true, id: customerId };
}

function handleSaveQuoteTemplate_(ss, actor, payload) {
  requireWrite_(actor);
  const req = payload || {};
  const now = new Date().toISOString();
  const id = req.id ? String(req.id).trim() : 'qtp_' + Utilities.getUuid().slice(0, 8);
  const existing = readTable_(ss, 'quote_templates').find(function (t) { return t.id === id; });

  const name = String(req.name || '').trim().slice(0, 120);
  const modelName = String(req.modelName || '').trim().slice(0, 100);
  const headerTitle = String(req.headerTitle || '').trim().slice(0, 140);
  if (name.length < 2 || !modelName || headerTitle.length < 2) {
    throw new Error('Необходими са име на шаблон, модел и заглавие на PDF.');
  }
  const productGroup = String(req.productGroup || 'prefab_materials').trim();
  if (VALID_PRODUCT_GROUPS.indexOf(productGroup) === -1) {
    throw new Error('Невалидна продуктова група.');
  }

  let letterheadDataUrl = String(req.letterheadDataUrl != null ? req.letterheadDataUrl : (existing ? existing.letterheadDataUrl : '')).trim();
  if (letterheadDataUrl && !/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(letterheadDataUrl)) {
    throw new Error('Изображението за бланка трябва да е валиден PNG, JPG или WebP файл.');
  }
  if (letterheadDataUrl.length > 45000) {
    throw new Error('Изображението за бланка е твърде голямо; изберете по-малък или компресиран файл.');
  }

  let letterheadFileName = String(req.letterheadFileName != null ? req.letterheadFileName : (existing ? existing.letterheadFileName : '')).trim().slice(0, 160);
  let letterheadDriveFileId = existing ? String(existing.letterheadDriveFileId || '') : '';
  let letterheadUrl = existing ? String(existing.letterheadUrl || '') : '';

  if (!letterheadDataUrl) {
    letterheadFileName = '';
    letterheadDriveFileId = '';
    letterheadUrl = '';
  } else if (req.letterheadBase64 && req.letterheadFileName) {
    try {
      const appFolderId = PropertiesService.getScriptProperties().getProperty('APP_FOLDER_ID');
      if (appFolderId) {
        const appFolder = DriveApp.getFolderById(appFolderId);
        const tplFolder = getOrCreateChildFolder_(appFolder, 'Teklif_Sablonlari');
        const safeName = String(req.letterheadFileName)
          .replace(/[\\/:*?"<>|]/g, '_')
          .trim()
          .slice(0, 140) || ('antet_' + id + '.jpg');
        const mime = /^data:(image\/[a-z+]+);base64,/i.test(letterheadDataUrl)
          ? letterheadDataUrl.match(/^data:(image\/[a-z+]+);base64,/i)[1]
          : 'image/jpeg';
        const bytes = Utilities.base64Decode(String(req.letterheadBase64));
        if (bytes.length <= 5 * 1024 * 1024) {
          const driveFile = tplFolder.createFile(Utilities.newBlob(bytes, mime, safeName));
          letterheadDriveFileId = driveFile.getId();
          letterheadUrl = driveFile.getUrl();
        }
      }
    } catch (_e) {
      // Inline dataUrl still persists cleanly if optional Drive copy fails
    }
  }

  const row = {
    id: id,
    name: name,
    productGroup: productGroup,
    modelName: modelName,
    language: String(req.language || 'en') === 'tr' ? 'tr' : 'en',
    headerTitle: headerTitle,
    introText: String(req.introText || '').trim().slice(0, 4000),
    technicalSpecs: String(req.technicalSpecs || '').trim().slice(0, 8000),
    paymentTerms: String(req.paymentTerms || '').trim().slice(0, 3000),
    deliveryTerms: String(req.deliveryTerms || '').trim().slice(0, 3000),
    validityDays: Math.min(365, Math.max(1, Number(req.validityDays || 15) || 15)),
    footerNote: String(req.footerNote || '').trim().slice(0, 1000),
    letterheadDataUrl: letterheadDataUrl,
    letterheadFileName: letterheadFileName,
    letterheadDriveFileId: letterheadDriveFileId,
    letterheadUrl: letterheadUrl,
    createdBy: existing ? String(existing.createdBy || actor.id) : actor.id,
    createdAt: existing ? String(existing.createdAt || now) : now,
    updatedAt: now,
  };
  upsertRowById_(ss, 'quote_templates', id, row);
  return row;
}

function handleDeleteQuoteTemplate_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String((payload && payload.id) || '').trim();
  if (!id) throw new Error('Липсва ID на шаблона за изтриване.');
  deleteRowByField_(ss, 'quote_templates', 'id', id);
  return { deleted: true, id: id };
}

function handleSaveCustomerProject_(ss, actor, payload) {
  requireWrite_(actor);
  const req = payload || {};
  const customerId = String(req.customerId || '').trim();
  const projectName = String(req.projectName || '').trim().slice(0, 140);
  const country = String(req.country || '').trim().slice(0, 80);
  if (!customerId || projectName.length < 2 || country.length < 2) {
    throw new Error('Необходими са клиент, име на проект и държава за доставка.');
  }
  const customerExists = readTable_(ss, 'customers').some(function (c) { return c.id === customerId; });
  if (!customerExists) {
    throw new Error('Свързаният клиент не е намерен.');
  }
  const now = new Date().toISOString();
  const id = req.id ? String(req.id).trim() : 'prj_' + Utilities.getUuid().slice(0, 8);
  const existing = readTable_(ss, 'customer_projects').find(function (p) { return p.id === id; });
  if (existing && String(existing.customerId) !== customerId) {
    throw new Error('Този проект принадлежи на друг клиент.');
  }
  const productGroup = String(req.productGroup || 'prefab_materials').trim();
  if (VALID_PRODUCT_GROUPS.indexOf(productGroup) === -1) {
    throw new Error('Невалидна продуктова група.');
  }
  const stage = String(req.stage || 'new_lead').trim();
  if (VALID_CUSTOMER_STAGES.indexOf(stage) === -1) {
    throw new Error('Невалиден етап на проекта.');
  }

  const row = {
    id: id,
    customerId: customerId,
    projectName: projectName,
    productGroup: productGroup,
    modelName: String(req.modelName || '').trim().slice(0, 100),
    country: country,
    city: String(req.city || '').trim().slice(0, 80),
    deliveryAddress: String(req.deliveryAddress || '').trim().slice(0, 400),
    stage: stage,
    estimatedValueEur: Math.max(0, Number(req.estimatedValueEur || 0) || 0),
    includesInstallation: Boolean(req.includesInstallation),
    notes: String(req.notes || '').trim().slice(0, 4000),
    createdBy: existing ? String(existing.createdBy || actor.id) : actor.id,
    createdAt: existing ? String(existing.createdAt || now) : now,
    updatedAt: now,
  };
  upsertRowById_(ss, 'customer_projects', id, row);
  logActivity_(
    ss,
    customerId,
    actor.id,
    existing ? 'project_updated' : 'project_created',
    (existing ? 'Проектът е обновен: ' : 'Добавен е нов проект: ') +
      projectName +
      (row.city ? ' (' + row.city + ', ' + row.country + ')' : ' (' + row.country + ')'),
  );
  return row;
}

function handleDeleteCustomerProject_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String((payload && payload.id) || '').trim();
  if (!id) throw new Error('Липсва ID на проекта за изтриване.');
  const existing = readTable_(ss, 'customer_projects').find(function (p) { return p.id === id; });
  deleteRowByField_(ss, 'customer_projects', 'id', id);
  if (existing && existing.customerId) {
    logActivity_(ss, existing.customerId, actor.id, 'project_deleted', 'Проектът е изтрит: ' + existing.projectName);
  }
  return { deleted: true, id: id };
}

function handleSaveWorkspaceItem_(ss, actor, payload) {
  requireWrite_(actor);
  const now = new Date().toISOString();
  const existing = payload.id
    ? readTable_(ss, 'workspace_items').find(function (w) { return w.id === String(payload.id); })
    : null;
  const id = existing ? existing.id : 'wrk_' + Utilities.getUuid().slice(0, 8);
  const item = {
    id: id,
    customerId: String(payload.customerId),
    bucket: String(payload.bucket || 'note'),
    title: String(payload.title || '').trim(),
    content: String(payload.content || ''),
    color: String(payload.color || 'white'),
    pinned: Boolean(payload.pinned),
    fileName: String(payload.fileName || ''),
    mimeType: String(payload.mimeType || ''),
    fileSize: Number(payload.fileSize || 0),
    driveFileId: String(payload.driveFileId || ''),
    driveUrl: String(payload.driveUrl || ''),
    versionLabel: String(payload.versionLabel || ''),
    createdBy: existing ? String(existing.createdBy) : actor.id,
    createdAt: existing ? String(existing.createdAt) : now,
    updatedAt: now,
  };
  upsertRowById_(ss, 'workspace_items', id, item);
  return item;
}

function handleDeleteWorkspaceItem_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String(payload.id || '');
  deleteRowByField_(ss, 'workspace_items', 'id', id);
  deleteRowByField_(ss, 'item_comments', 'itemId', id);
  return { deleted: true };
}

function handleUploadWorkspaceFile_(ss, actor, payload) {
  requireWrite_(actor);
  const customerId = String(payload.customerId || '');
  const bucket = payload.bucket === 'our_doc' ? 'our_doc' : 'client_file';
  const fileName = String(payload.fileName || 'belge.pdf').replace(/[\\/:*?"<>|]/g, '_').trim();
  const mimeType = String(payload.mimeType || 'application/octet-stream').toLowerCase().split(';')[0].trim();
  const base64Data = String(payload.base64Data || '');

  validateUploadType_(fileName, mimeType);

  const maxUploadBase64Chars = Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 4096;
  if (base64Data.length > maxUploadBase64Chars) {
    throw new Error('Файлът надвишава ограничението от 25 MB. Големи CAD файлове могат да се добавят като връзка към Drive.');
  }

  const bytes = Utilities.base64Decode(base64Data);
  if (bytes.length > MAX_UPLOAD_BYTES) {
    throw new Error('Файлът надвишава ограничението от 25 MB. Големи CAD файлове могат да се добавят като връзка към Drive.');
  }

  const customer = readTable_(ss, 'customers').find(function (c) { return c.id === customerId; });
  if (!customer) throw new Error('Клиентът не е намерен.');

  const parentFolder = customer.driveFolderId
    ? DriveApp.getFolderById(customer.driveFolderId)
    : DriveApp.getFolderById(ensureCustomerDriveFolder_(customer.companyName).id);

  const subName = bucket === 'our_doc' ? '02_Teklif_Belgeleri' : '01_Gelen_Dosyalar';
  const subFolder = getOrCreateChildFolder_(parentFolder, subName);
  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const driveFile = subFolder.createFile(blob);

  const now = new Date().toISOString();
  const item = {
    id: 'wrk_' + Utilities.getUuid().slice(0, 8),
    customerId: customerId,
    bucket: bucket,
    title: String(payload.title || fileName),
    content: String(payload.content || ''),
    color: String(payload.color || 'white'),
    pinned: Boolean(payload.pinned),
    fileName: fileName,
    mimeType: mimeType,
    fileSize: bytes.length,
    driveFileId: driveFile.getId(),
    driveUrl: driveFile.getUrl(),
    versionLabel: String(payload.versionLabel || ''),
    createdBy: actor.id,
    createdAt: now,
    updatedAt: now,
  };
  appendRow_(ss, 'workspace_items', item);
  logActivity_(ss, customerId, actor.id, 'Качен документ', actor.fullName + ' качи: ' + fileName);
  return item;
}

function handleDownloadWorkspaceFile_(ss, payload) {
  const id = String(payload.id || '').trim();
  if (!id) throw new Error('Необходимо е ID на документа.');
  const item = readTable_(ss, 'workspace_items').find(function (w) { return w.id === id; });
  if (!item || !item.driveFileId) {
    throw new Error('Исканият документ не е намерен в Google Drive.');
  }
  const file = DriveApp.getFileById(String(item.driveFileId));
  const bytes = file.getBlob().getBytes();
  if (bytes.length > MAX_DOWNLOAD_PREVIEW_BYTES) {
    throw new Error('Файлът надвишава лимита за преглед от 18 MB; отворете го през Drive.');
  }
  return {
    id: item.id,
    fileName: String(item.fileName || file.getName()),
    mimeType: String(item.mimeType || file.getMimeType() || 'application/octet-stream'),
    base64Data: Utilities.base64Encode(bytes),
  };
}

function normalizeSafeAttachmentMime_(fileName, rawMime) {
  const cleanName = String(fileName || '').trim();
  const parts = cleanName.toLowerCase().split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1] : '';
  if (!ext || ALLOWED_UPLOAD_EXTENSIONS.indexOf(ext) === -1) {
    return null;
  }
  const normalized = String(rawMime || '').toLowerCase().split(';')[0].trim();
  if (normalized && BLOCKED_UPLOAD_MIME_TYPES.indexOf(normalized) !== -1) {
    return null;
  }
  const resolved =
    normalized && ALLOWED_UPLOAD_MIME_TYPES.indexOf(normalized) !== -1
      ? normalized
      : (EXTENSION_CANONICAL_MIMES[ext] || 'application/octet-stream');
  try {
    validateUploadType_(cleanName, resolved);
    return resolved;
  } catch (e) {
    return null;
  }
}

function serializeInboundEmailRow_(row) {
  return {
    id: String(row.id || ''),
    gmailMessageId: String(row.gmailMessageId || ''),
    threadId: String(row.threadId || ''),
    fromName: String(row.fromName || ''),
    fromEmail: String(row.fromEmail || ''),
    toEmail: String(row.toEmail || ''),
    subject: String(row.subject || ''),
    snippet: String(row.snippet || ''),
    attachments: parseJson_(row.attachmentsJson, []),
    status: String(row.status || 'pending'),
    matchedCustomerId: String(row.matchedCustomerId || ''),
    receivedAt: String(row.receivedAt || ''),
    processedAt: String(row.processedAt || ''),
    isSpam: toBool_(row.isSpam),
  };
}

function readInboundEmailsForBootstrap_(ss) {
  const all = readTable_(ss, 'inbound_emails').map(serializeInboundEmailRow_);
  all.sort(function (a, b) {
    return String(b.receivedAt || '').localeCompare(String(a.receivedAt || ''));
  });
  const pending = [];
  const settled = [];
  for (let i = 0; i < all.length; i++) {
    if (all[i].status === 'pending') {
      pending.push(all[i]);
    } else if (settled.length < 40) {
      settled.push(all[i]);
    }
  }
  return pending.slice(0, 120).concat(settled);
}

function serializeCustomerEmailRow_(row) {
  const dir = String(row.direction || 'inbound') === 'outbound' ? 'outbound' : 'inbound';
  const rawSource = String(row.source || 'gmail_sync');
  const validSources = ['gmail_sync', 'kcrm_send', 'candidate_approved', 'candidate_linked'];
  const source = validSources.indexOf(rawSource) !== -1 ? rawSource : 'gmail_sync';
  return {
    id: String(row.id || ''),
    customerId: String(row.customerId || ''),
    gmailMessageId: String(row.gmailMessageId || ''),
    threadId: String(row.threadId || ''),
    direction: dir,
    source: source,
    fromName: String(row.fromName || ''),
    fromEmail: String(row.fromEmail || ''),
    toEmail: String(row.toEmail || ''),
    ccEmail: String(row.ccEmail || ''),
    subject: String(row.subject || ''),
    bodyText: String(row.bodyText || ''),
    attachments: parseJson_(row.attachmentsJson, []),
    sentByUserId: String(row.sentByUserId || ''),
    occurredAt: String(row.occurredAt || row.createdAt || ''),
    createdAt: String(row.createdAt || row.occurredAt || ''),
    isSpam: toBool_(row.isSpam),
  };
}

function readCustomerEmailsForBootstrap_(ss) {
  const all = readTable_(ss, 'customer_emails').map(serializeCustomerEmailRow_);
  all.sort(function (a, b) {
    const cmp = String(b.occurredAt || '').localeCompare(String(a.occurredAt || ''));
    if (cmp !== 0) return cmp;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
  return all.slice(0, 600);
}

function syncInboundEmailsInternal_(ss, opts) {
  void ss;
  void opts;
  return {
    scannedMessages: 0,
    matchedCount: 0,
    outboundCount: 0,
    candidateCount: 0,
    attachmentsSaved: 0,
    gmailAvailable: false,
    warning: 'Пощата не е свързана в F CRM.',
  };
}

function handleAddItemComment_(ss, actor, payload) {
  requireWrite_(actor);
  const bodyText = String(payload.body || '').trim();
  if (!bodyText) throw new Error('Текстът на коментара не може да е празен.');
  const comment = {
    id: 'cmt_' + Utilities.getUuid().slice(0, 8),
    itemId: String(payload.itemId),
    customerId: String(payload.customerId),
    authorId: actor.id,
    body: bodyText,
    createdAt: new Date().toISOString(),
  };
  appendRow_(ss, 'item_comments', comment);
  const customer = readTable_(ss, 'customers').find(function (c) { return c.id === comment.customerId; });
  const item = readTable_(ss, 'workspace_items').find(function (w) { return w.id === comment.itemId; });
  const emailItem = item
    ? null
    : readTable_(ss, 'customer_emails').find(function (em) {
        return em.id === comment.itemId && em.customerId === comment.customerId;
      });
  const tabQuery = emailItem
    ? '?tab=emails'
    : item && item.bucket === 'client_file'
      ? '?tab=client_files'
      : item && item.bucket === 'our_doc'
        ? '?tab=our_docs'
        : '?tab=notes';
  const titlePrefix = customer ? customer.companyName + ' — ' : '';
  const notifLabel = emailItem ? 'E-posta Notu' : 'Belge / Not Yorumu';
  const itemHint = emailItem && emailItem.subject
    ? ' (' + String(emailItem.subject).slice(0, 32) + ')'
    : item && item.title
      ? ' (' + String(item.title).slice(0, 32) + ')'
      : '';
  notifyTeam_(ss, actor.id, null, {
    type: 'item_comment',
    title: titlePrefix + notifLabel,
    body: actor.fullName + itemHint + ': ' + comment.body.slice(0, 100),
    linkPath: '/customer/' + comment.customerId + tabQuery,
  });
  return comment;
}

function handleDeleteItemComment_(ss, actor, payload) {
  requireWrite_(actor);
  deleteRowByField_(ss, 'item_comments', 'id', String(payload.id || ''));
  return { deleted: true };
}

function handleSavePricingItem_(ss, actor, payload) {
  requireWrite_(actor);
  const canSeeCosts = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN' || Boolean(actor.canViewCosts);
  const now = new Date().toISOString();
  const id = payload.id ? String(payload.id) : 'prc_' + Utilities.getUuid().slice(0, 8);
  const existing = readTable_(ss, 'pricing_items').find(function (p) { return p.id === id; });

  const VALID_CURRENCIES = ['EUR', 'USD', 'TRY'];
  const sellCurrency = VALID_CURRENCIES.indexOf(String(payload.sellCurrency || 'EUR')) !== -1
    ? String(payload.sellCurrency || 'EUR')
    : 'EUR';
  const costCurrency = canSeeCosts
    ? (VALID_CURRENCIES.indexOf(String(payload.costCurrency || 'EUR')) !== -1
        ? String(payload.costCurrency || 'EUR')
        : 'EUR')
    : (existing ? existing.costCurrency : 'EUR');
  const costPrice = canSeeCosts
    ? Number(payload.costPrice || 0)
    : (existing ? Number(existing.costPrice || 0) : 0);
  const inputFxUsd = Number(payload.fxUsdToEur) > 0 ? Number(payload.fxUsdToEur) : 0;
  const inputFxTry = Number(payload.fxTryToEur) > 0 ? Number(payload.fxTryToEur) : 0;
  const fxUsdToEur = inputFxUsd > 0 ? inputFxUsd : (!canSeeCosts && existing ? Number(existing.fxUsdToEur || 0) : 0);
  const fxTryToEur = inputFxTry > 0 ? inputFxTry : (!canSeeCosts && existing ? Number(existing.fxTryToEur || 0) : 0);

  const needsUsd = sellCurrency === 'USD' || (canSeeCosts && costPrice > 0 && costCurrency === 'USD');
  const needsTry = sellCurrency === 'TRY' || (canSeeCosts && costPrice > 0 && costCurrency === 'TRY');
  if (needsUsd && !(fxUsdToEur > 0)) {
    throw new Error('За позиция в USD трябва да въведете актуален курс „1 USD = EUR“.');
  }
  if (needsTry && !(fxTryToEur > 0)) {
    throw new Error('За позиция в TRY трябва да въведете актуален курс „1 TRY = EUR“.');
  }

  const row = {
    id: id,
    customerId: String(payload.customerId),
    itemName: String(payload.itemName || '').trim(),
    unit: String(payload.unit || 'm²'),
    quantity: Number(payload.quantity || 1),
    supplierName: canSeeCosts ? String(payload.supplierName || '') : (existing ? existing.supplierName : ''),
    costPrice: costPrice,
    costCurrency: costCurrency,
    sellPrice: Number(payload.sellPrice || 0),
    sellCurrency: sellCurrency,
    fxUsdToEur: fxUsdToEur,
    fxTryToEur: fxTryToEur,
    notes: String(payload.notes || ''),
    updatedAt: now,
  };
  upsertRowById_(ss, 'pricing_items', id, row);
  if (!canSeeCosts) {
    delete row.supplierName;
    delete row.costPrice;
    delete row.costCurrency;
  }
  return row;
}

function handleDeletePricingItem_(ss, actor, payload) {
  requireWrite_(actor);
  const canSeeCosts = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN' || Boolean(actor.canViewCosts);
  if (!canSeeCosts) {
    throw new Error('Изтриването на ценови позиции е разрешено само за Админ или потребители с достъп до себестойност.');
  }
  const id = String(payload.id || '');
  if (!id) throw new Error('Невалидно ID на ценова позиция.');
  deleteRowByField_(ss, 'pricing_items', 'id', id);
  return { deleted: true };
}

function handleSaveLogisticsPayment_(ss, actor, payload) {
  requireWrite_(actor);
  const now = new Date().toISOString();
  const id = payload.id ? String(payload.id) : 'log_' + String(payload.customerId);
  const owner = VALID_LOGISTICS_OWNERS.indexOf(String(payload.logisticsOwner || '')) !== -1
    ? String(payload.logisticsOwner)
    : 'customer';
  const row = {
    id: id,
    customerId: String(payload.customerId),
    incoterms: String(payload.incoterms || 'EXW'),
    container40hcCount: Number(payload.container40hcCount || 0),
    truckCount: Number(payload.truckCount || 0),
    destinationPort: String(payload.destinationPort || ''),
    leadTimeDays: Number(payload.leadTimeDays || 21),
    notes: String(payload.notes || ''),
    milestonesJson: JSON.stringify(payload.milestones || []),
    updatedAt: now,
    logisticsOwner: owner,
  };
  upsertRowById_(ss, 'logistics_payments', id, row);
  return Object.assign({}, payload, { id: id, logisticsOwner: owner, updatedAt: now });
}

function sanitizeMessageReactions_(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i++) {
    const emoji = String(keys[i] || '').trim();
    if (VALID_CHAT_EMOJIS.indexOf(emoji) === -1) continue;
    const list = raw[keys[i]];
    if (!Array.isArray(list)) continue;
    const seen = {};
    const users = [];
    for (let j = 0; j < list.length && users.length < 50; j++) {
      const uid = String(list[j] || '').trim().slice(0, 64);
      if (uid && !seen[uid]) {
        seen[uid] = true;
        users.push(uid);
      }
    }
    if (users.length > 0) {
      out[emoji] = users;
    }
  }
  return out;
}

function handleSendCustomerMessage_(ss, actor, payload) {
  requireWrite_(actor);
  const bodyText = String(payload.body || '').trim();
  if (!bodyText) throw new Error('Текстът на съобщението не може да е празен.');
  const customerId = String(payload.customerId || '').trim();
  if (!customerId) throw new Error('Sohbet hedefi eksik.');
  const rawMentions = Array.isArray(payload.mentions) ? payload.mentions : [];
  const hasExplicitMentions = rawMentions.some(function (id) {
    return String(id || '').trim().length > 0;
  });
  const activeUserIds = readTable_(ss, 'users')
    .filter(function (u) { return toBool_(u.active); })
    .map(function (u) { return u.id; });
  const mentionIds = [];
  rawMentions.forEach(function (id) {
    const normalized = String(id || '').trim();
    if (!normalized || normalized === actor.id) return;
    if (activeUserIds.indexOf(normalized) === -1) return;
    if (mentionIds.indexOf(normalized) === -1) mentionIds.push(normalized);
  });

  const now = new Date().toISOString();
  const msg = {
    id: 'msg_' + Utilities.getUuid().slice(0, 8),
    customerId: customerId,
    authorId: actor.id,
    body: bodyText,
    mentionsJson: JSON.stringify(mentionIds),
    readByJson: JSON.stringify([actor.id]),
    createdAt: now,
    pinned: false,
    pinnedAt: '',
    pinnedBy: '',
    reactionsJson: '{}',
  };
  appendRow_(ss, 'customer_messages', msg);
  const isGeneralChat = customerId === GENERAL_CHAT_ID;
  const customer = isGeneralChat
    ? null
    : readTable_(ss, 'customers').find(function (c) { return c.id === msg.customerId; });
  const targetUserIds = hasExplicitMentions ? mentionIds : null;
  notifyTeam_(ss, actor.id, targetUserIds, {
    type: 'chat_message',
    title: isGeneralChat
      ? (hasExplicitMentions ? 'Genel Ekip Sohbeti — Etiketlendiniz' : 'Genel Ekip Sohbeti')
      : (customer ? customer.companyName : 'Клиент') + (hasExplicitMentions ? ' — Споменати сте' : ' — Екипно съобщение'),
    body: actor.fullName + ': ' + msg.body.slice(0, 120),
    linkPath: isGeneralChat ? '/general-chat' : '/customer/' + msg.customerId + '?chat=1',
  });
  return {
    id: msg.id,
    customerId: msg.customerId,
    authorId: msg.authorId,
    body: msg.body,
    mentions: mentionIds,
    readBy: [actor.id],
    reactions: {},
    pinned: false,
    pinnedAt: '',
    pinnedBy: '',
    createdAt: now,
  };
}

function handleToggleCustomerMessagePin_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String((payload && payload.id) || '').trim();
  if (!id) throw new Error('Липсва ID на съобщението.');
  const rows = readTable_(ss, 'customer_messages');
  const existing = rows.find(function (m) { return m.id === id; });
  if (!existing) throw new Error('Съобщението не е намерено.');
  const nextPinned = payload.pinned !== undefined ? Boolean(payload.pinned) : !toBool_(existing.pinned);
  const now = new Date().toISOString();
  const updates = {
    pinned: nextPinned,
    pinnedAt: nextPinned ? now : '',
    pinnedBy: nextPinned ? actor.id : '',
  };
  updateRowById_(ss, 'customer_messages', id, updates);
  return {
    id: id,
    pinned: nextPinned,
    pinnedAt: updates.pinnedAt,
    pinnedBy: updates.pinnedBy,
  };
}

function handleToggleCustomerMessageReaction_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String((payload && payload.id) || '').trim();
  const emoji = String((payload && payload.emoji) || '').trim();
  if (!id) throw new Error('Липсва ID на съобщението.');
  if (VALID_CHAT_EMOJIS.indexOf(emoji) === -1) {
    throw new Error('Невалидна емоджи реакция.');
  }
  const rows = readTable_(ss, 'customer_messages');
  const existing = rows.find(function (m) { return m.id === id; });
  if (!existing) throw new Error('Съобщението не е намерено.');
  const reactions = sanitizeMessageReactions_(parseJson_(existing.reactionsJson, {}));
  const currentUsers = Array.isArray(reactions[emoji]) ? reactions[emoji].slice() : [];
  const existingIdx = currentUsers.indexOf(actor.id);
  const shouldBeActive =
    payload && typeof payload.active === 'boolean' ? payload.active : existingIdx === -1;
  if (shouldBeActive && existingIdx === -1) {
    currentUsers.push(actor.id);
  } else if (!shouldBeActive && existingIdx !== -1) {
    currentUsers.splice(existingIdx, 1);
  }
  if (currentUsers.length > 0) {
    reactions[emoji] = currentUsers;
  } else {
    delete reactions[emoji];
  }
  updateRowById_(ss, 'customer_messages', id, {
    reactionsJson: JSON.stringify(reactions),
  });
  return { id: id, reactions: reactions };
}

function handleMarkMessagesRead_(ss, actor, payload) {
  const customerId = String(payload.customerId || '');
  const sh = ss.getSheetByName('customer_messages');
  const rows = readTable_(ss, 'customer_messages');
  rows.forEach(function (r) {
    if (r.customerId !== customerId) return;
    const readBy = parseJson_(r.readByJson, []);
    if (readBy.indexOf(actor.id) === -1) {
      readBy.push(actor.id);
      updateRowById_(ss, 'customer_messages', r.id, { readByJson: JSON.stringify(readBy) });
    }
  });
  return { marked: true, sheetName: sh.getName() };
}

function handleSaveTask_(ss, actor, payload) {
  requireWrite_(actor);
  const now = new Date().toISOString();
  const isAdmin = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN';
  const id = payload.id ? String(payload.id) : 'tsk_' + Utilities.getUuid().slice(0, 8);
  const existing = payload.id
    ? readTable_(ss, 'tasks').find(function (t) { return t.id === id; })
    : null;
  if (
    existing &&
    !isAdmin &&
    String(existing.createdBy) !== actor.id &&
    String(existing.assignedTo) !== actor.id
  ) {
    throw new Error('Само създателят, отговорникът или Админ може да редактира тази задача.');
  }
  const activeUserIds = {};
  readTable_(ss, 'users').forEach(function (u) {
    if (toBool_(u.active)) activeUserIds[u.id] = true;
  });
  const requestedAssignee = String(payload.assignedTo || actor.id);
  const assignedTo = activeUserIds[requestedAssignee] ? requestedAssignee : actor.id;
  const rawNotify = Array.isArray(payload.notifyUsers) ? payload.notifyUsers : [];
  const validNotifySet = {};
  rawNotify.forEach(function (uid) {
    const s = String(uid || '');
    if (activeUserIds[s]) validNotifySet[s] = true;
  });
  validNotifySet[assignedTo] = true;
  const notifyUsers = Object.keys(validNotifySet);

  const customerId = String(payload.customerId || '');
  const row = {
    id: id,
    customerId: customerId,
    title: String(payload.title || '').trim(),
    notes: String(payload.notes || ''),
    dueAt: String(payload.dueAt || ''),
    assignedTo: assignedTo,
    notifyUsersJson: JSON.stringify(notifyUsers),
    completed: Boolean(payload.completed),
    completedAt: String(payload.completedAt || ''),
    remindedAt: '',
    createdBy: existing ? String(existing.createdBy) : actor.id,
    createdAt: existing ? String(existing.createdAt) : now,
  };
  upsertRowById_(ss, 'tasks', id, row);

  const reassignedOrNew = !existing || String(existing.assignedTo) !== assignedTo;
  if (reassignedOrNew && assignedTo && assignedTo !== actor.id) {
    const customer = customerId
      ? readTable_(ss, 'customers').find(function (c) { return c.id === customerId; })
      : null;
    notifyTeam_(ss, actor.id, [assignedTo], {
      type: 'task_assigned',
      title: customer ? 'Нова задача: ' + customer.companyName : 'Възложена ви е нова задача',
      body: actor.fullName + ' ви възложи задача: ' + row.title + (row.dueAt ? ' (' + formatScheduleLabel_(row.dueAt) + ')' : ''),
      linkPath: customerId ? '/customer/' + customerId + '?tab=tasks' : '/tasks',
      sendEmail: true,
    });
  }
  return Object.assign({}, payload, {
    id: id,
    customerId: customerId,
    assignedTo: assignedTo,
    notifyUsers: notifyUsers,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  });
}

function handleToggleTask_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String(payload.id || '');
  const existing = readTable_(ss, 'tasks').find(function (t) { return t.id === id; });
  if (!existing) throw new Error('Задачата не е намерена.');
  const isAdmin = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN';
  if (!isAdmin && String(existing.createdBy) !== actor.id && String(existing.assignedTo) !== actor.id) {
    throw new Error('Само създателят, отговорникът или Админ може да променя статуса на тази задача.');
  }
  const completed = Boolean(payload.completed);
  const completedAt = completed ? new Date().toISOString() : '';
  updateRowById_(ss, 'tasks', id, { completed: completed, completedAt: completedAt });
  if (completed && existing.createdBy && String(existing.createdBy) !== actor.id) {
    notifyTeam_(ss, actor.id, [String(existing.createdBy)], {
      type: 'task_assigned',
      title: 'Възложената задача е завършена',
      body: actor.fullName + ' завърши задачата: ' + existing.title,
      linkPath: existing.customerId ? '/customer/' + existing.customerId + '?tab=tasks' : '/tasks',
      sendEmail: false,
    });
  }
  return { id: id, completed: completed, completedAt: completedAt };
}

function handleDeleteTask_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String(payload.id || '');
  const existing = readTable_(ss, 'tasks').find(function (t) { return t.id === id; });
  if (!existing) throw new Error('Задачата не е намерена.');
  const isAdmin = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN';
  if (!isAdmin && String(existing.createdBy) !== actor.id && String(existing.assignedTo) !== actor.id) {
    throw new Error('Само създателят, отговорникът или Админ може да изтрие тази задача.');
  }
  deleteRowByField_(ss, 'tasks', 'id', id);
  return { deleted: true };
}

function handleSaveCalendarEvent_(ss, actor, payload) {
  requireWrite_(actor);
  const now = new Date().toISOString();
  const isAdmin = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN';
  const existing = payload.id
    ? readTable_(ss, 'calendar_events').find(function (e) { return e.id === String(payload.id); })
    : null;

  if (existing && !isAdmin && String(existing.createdBy) !== actor.id) {
    throw new Error('Само създателят или Админ може да редактира това събитие.');
  }

  const id = existing ? existing.id : 'cal_' + Utilities.getUuid().slice(0, 8);
  const rawVisible = Array.isArray(payload.visibleTo) && payload.visibleTo.length > 0 ? payload.visibleTo : ['ALL'];
  let visibleTo;
  if (rawVisible.indexOf('ALL') !== -1) {
    visibleTo = ['ALL'];
  } else {
    const activeUserIds = {};
    readTable_(ss, 'users').forEach(function (u) {
      if (toBool_(u.active)) activeUserIds[u.id] = true;
    });
    const unique = {};
    rawVisible.forEach(function (uid) {
      const s = String(uid || '');
      if (activeUserIds[s]) unique[s] = true;
    });
    const ownerId = existing ? String(existing.createdBy) : actor.id;
    unique[ownerId] = true;
    visibleTo = Object.keys(unique);
  }

  const row = {
    id: id,
    title: String(payload.title || '').trim(),
    type: String(payload.type || 'meeting'),
    customerId: String(payload.customerId || ''),
    startAt: String(payload.startAt || ''),
    endAt: String(payload.endAt || ''),
    description: String(payload.description || ''),
    visibleToJson: JSON.stringify(visibleTo),
    notifyEmail: Boolean(payload.notifyEmail),
    remindedAt: '',
    createdBy: existing ? String(existing.createdBy) : actor.id,
    createdAt: existing ? String(existing.createdAt) : now,
  };
  upsertRowById_(ss, 'calendar_events', id, row);

  const targets = visibleTo.indexOf('ALL') !== -1 ? null : visibleTo;
  notifyTeam_(ss, actor.id, targets, {
    type: 'calendar_event',
    title: 'Takvim: ' + row.title,
    body: actor.fullName + ' добави събитие в календара (' + formatScheduleLabel_(row.startAt) + ')',
    linkPath: '/calendar',
  });
  return Object.assign({}, payload, {
    id: id,
    visibleTo: visibleTo,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  });
}

function handleDeleteCalendarEvent_(ss, actor, payload) {
  requireWrite_(actor);
  const id = String(payload.id || '');
  const existing = readTable_(ss, 'calendar_events').find(function (e) { return e.id === id; });
  if (!existing) throw new Error('Събитието не е намерено.');
  const isAdmin = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN';
  if (!isAdmin && String(existing.createdBy) !== actor.id) {
    throw new Error('Само създателят или Админ може да изтрие това събитие.');
  }
  deleteRowByField_(ss, 'calendar_events', 'id', id);
  return { deleted: true };
}

function handleSaveJournalEntry_(ss, actor, payload) {
  requireWrite_(actor);
  const now = new Date().toISOString();
  const existing = payload.id
    ? readTable_(ss, 'management_journal').find(function (j) { return j.id === String(payload.id); })
    : null;
  const id = existing ? existing.id : 'jrn_' + Utilities.getUuid().slice(0, 8);
  const row = {
    id: id,
    date: String(payload.date || now.slice(0, 10)),
    title: String(payload.title || '').trim(),
    attendeesJson: JSON.stringify(payload.attendees || []),
    summary: String(payload.summary || ''),
    decisionsJson: JSON.stringify(payload.decisions || []),
    isMilestone: Boolean(payload.isMilestone),
    milestoneTag: String(payload.milestoneTag || ''),
    pinned: Boolean(payload.pinned),
    color: String(payload.color || 'white'),
    createdBy: existing ? String(existing.createdBy) : actor.id,
    createdAt: existing ? String(existing.createdAt) : now,
    updatedAt: now,
  };
  upsertRowById_(ss, 'management_journal', id, row);
  return Object.assign({}, payload, { id: id, createdBy: row.createdBy, createdAt: row.createdAt, updatedAt: now });
}

function handleDeleteJournalEntry_(ss, actor, payload) {
  requireWrite_(actor);
  deleteRowByField_(ss, 'management_journal', 'id', String(payload.id || ''));
  return { deleted: true };
}

function handleMarkNotificationsRead_(ss, actor, payload) {
  const ids = Array.isArray(payload.ids) ? payload.ids : null;
  const rows = readTable_(ss, 'notifications');
  rows.forEach(function (n) {
    if (n.recipientUserId !== actor.id || toBool_(n.read)) return;
    if (!ids || ids.indexOf(n.id) !== -1) {
      updateRowById_(ss, 'notifications', n.id, { read: true });
    }
  });
  return { ok: true };
}

function handleImportCustomersBatch_(ss, actor, payload) {
  requireWrite_(actor);
  const incoming = Array.isArray(payload.customers) ? payload.customers : [];
  const existing = readTable_(ss, 'customers');
  const existingPhones = {};
  const existingEmails = {};
  existing.forEach(function (c) {
    const p = normalizePhone_(c.phone);
    if (p) existingPhones[p] = true;
    const e = String(c.email || '').trim().toLowerCase();
    if (e) existingEmails[e] = true;
  });

  const added = [];
  let skipped = 0;
  const now = new Date().toISOString();
  incoming.forEach(function (item) {
    const p = normalizePhone_(item.phone);
    const e = String(item.email || '').trim().toLowerCase();
    if ((p && existingPhones[p]) || (e && existingEmails[e])) {
      skipped++;
      return;
    }
    const id = 'cus_' + Utilities.getUuid().slice(0, 8);
    const row = {
      id: id,
      companyName: String(item.companyName || '').trim(),
      contactName: String(item.contactName || '').trim(),
      phone: String(item.phone || '').trim(),
      email: String(item.email || '').trim(),
      country: String(item.country || 'България').trim(),
      city: String(item.city || '').trim(),
      address: String(item.address || '').trim(),
      productGroup: String(item.productGroup || 'prefab_materials'),
      stage: 'new_lead',
      rejectionReason: '',
      includesInstallation: false,
      assignedTo: actor.id,
      driveFolderId: '',
      driveFolderUrl: '',
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    };
    appendRow_(ss, 'customers', row);
    if (p) existingPhones[p] = true;
    if (e) existingEmails[e] = true;
    added.push(row);
  });

  return { addedCount: added.length, skippedCount: skipped, added: added };
}

/* =========================================================================
 * 6. PUSH SUBSCRIPTIONS, REMINDERS & NIGHTLY GOOGLE DRIVE BACKUP
 * ========================================================================= */

function handleSavePushSub_(ss, actor, payload) {
  const endpoint = String(payload.endpoint || '').trim();
  if (!endpoint || !/^https:\/\/[^/\s]+/.test(endpoint)) {
    throw new Error('Невалиден Push endpoint адрес.');
  }
  const allSubs = readTable_(ss, 'push_subscriptions');
  let existingOwn = null;
  allSubs.forEach(function (s) {
    if (s.endpoint !== endpoint) return;
    if (s.userId === actor.id && !existingOwn) {
      existingOwn = s;
    } else {
      // Ensure one browser device endpoint is bound exclusively to the current signed-in user
      deleteRowByField_(ss, 'push_subscriptions', 'id', s.id);
    }
  });
  const now = new Date().toISOString();
  const row = {
    id: existingOwn ? existingOwn.id : 'sub_' + Utilities.getUuid().slice(0, 8),
    userId: actor.id,
    endpoint: endpoint,
    p256dh: String(payload.p256dh || '').trim(),
    auth: String(payload.auth || '').trim(),
    updatedAt: now,
  };
  upsertRowById_(ss, 'push_subscriptions', row.id, row);
  return { subscribed: true, id: row.id };
}

function handleRemovePushSub_(ss, actor, payload) {
  const endpoint = String((payload && payload.endpoint) || '').trim();
  const subs = readTable_(ss, 'push_subscriptions');
  subs.forEach(function (s) {
    if (s.userId === actor.id && (!endpoint || s.endpoint === endpoint)) {
      deleteRowByField_(ss, 'push_subscriptions', 'id', s.id);
    }
  });
  return { unsubscribed: true };
}

function handleSendTestPush_(ss, actor) {
  const now = new Date().toISOString();
  const notifId = 'ntf_' + Utilities.getUuid().slice(0, 8);
  const notifPayload = {
    id: notifId,
    type: 'system',
    title: 'F CRM Test Bildirimi',
    body: 'Bildirimler aktif.',
    linkPath: '/general-chat',
    createdAt: now,
  };
  appendRow_(ss, 'notifications', {
    id: notifId,
    recipientUserId: actor.id,
    type: notifPayload.type,
    title: notifPayload.title,
    body: notifPayload.body,
    linkPath: notifPayload.linkPath,
    read: false,
    pushDelivered: false,
    createdAt: now,
  });

  const userSubs = readTable_(ss, 'push_subscriptions').filter(function (s) {
    return s.userId === actor.id;
  });
  let sentCount = 0;
  let failedCount = 0;
  let encryptedCount = 0;
  const statuses = [];
  const encryptErrors = [];
  const staleSubIds = [];

  userSubs.forEach(function (s) {
    try {
      const res = sendWebPushMessage_(s, notifPayload);
      statuses.push(res.status || 0);
      if (res.encryptError) {
        encryptErrors.push(String(res.encryptError).slice(0, 120));
      }
      if (res.ok) {
        sentCount++;
        if (res.encrypted) encryptedCount++;
      } else {
        failedCount++;
      }
      if (res.stale) {
        staleSubIds.push(s.id);
      }
    } catch (e) {
      failedCount++;
      statuses.push(0);
      encryptErrors.push(String(e && e.message ? e.message : e).slice(0, 120));
    }
  });

  if (sentCount > 0) {
    updateRowById_(ss, 'notifications', notifId, { pushDelivered: true });
  }

  staleSubIds.forEach(function (subId) {
    deleteRowByField_(ss, 'push_subscriptions', 'id', subId);
  });

  return {
    subscriptionCount: userSubs.length,
    sentCount: sentCount,
    failedCount: failedCount,
    encryptedCount: encryptedCount,
    statuses: statuses,
    encryptErrors: encryptErrors,
  };
}

function handleGetPendingPush_(ss, actor, payload) {
  const rows = readTable_(ss, 'notifications');
  const endpoint = String((payload && payload.endpoint) || '').trim();
  if (endpoint) {
    // Per-device tracking prevents laptop + phone from stealing each other's fallback notifications
    const cache = CacheService.getScriptCache();
    const cacheKey = 'fcrm_push_seen_' + actor.id + '_' + sha256Hex_(endpoint).slice(0, 12);
    const seenIds = parseJson_(cache.get(cacheKey), []);
    const seenMap = {};
    seenIds.forEach(function (sid) { seenMap[sid] = true; });
    const recentCutoffMs = Date.now() - 10 * 60 * 1000;
    const pendingForDevice = rows.filter(function (n) {
      if (n.recipientUserId !== actor.id) return false;
      if (seenMap[n.id]) return false;
      if (!toBool_(n.pushDelivered)) return true;
      if (toBool_(n.read)) return false;
      const ts = Date.parse(String(n.createdAt || '')) || 0;
      return ts >= recentCutoffMs;
    });
    const deliveredBatch = pendingForDevice.slice(-5);
    deliveredBatch.forEach(function (n) {
      seenIds.push(n.id);
      if (!toBool_(n.pushDelivered)) {
        updateRowById_(ss, 'notifications', n.id, { pushDelivered: true });
      }
    });
    if (deliveredBatch.length > 0) {
      try {
        cache.put(cacheKey, JSON.stringify(seenIds.slice(-40)), 21600);
      } catch (e) {}
    }
    return deliveredBatch.map(function (n) {
      return { id: n.id, type: n.type || 'system', title: n.title, body: n.body, linkPath: n.linkPath };
    });
  }

  const pending = rows.filter(function (n) {
    return n.recipientUserId === actor.id && !toBool_(n.pushDelivered);
  });
  pending.forEach(function (n) {
    updateRowById_(ss, 'notifications', n.id, { pushDelivered: true });
  });
  return pending.slice(-5).map(function (n) {
    return { id: n.id, type: n.type || 'system', title: n.title, body: n.body, linkPath: n.linkPath };
  });
}

function runReminderDispatcher(nowOverride) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { skipped: true };
  try {
    const ss = getDb_();
    const now = nowOverride instanceof Date ? nowOverride : new Date();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const windowEndMs = nowMs + 15 * 60000;
    const lookbackMs = nowMs - 24 * 3600000;
    let calendarSent = 0;
    let tasksSent = 0;
    let staleQuotesSent = 0;

    // Calendar reminders (Istanbul UTC+3 aware comparison for naive datetime-local values)
    readTable_(ss, 'calendar_events').forEach(function (ev) {
      if (ev.remindedAt || !ev.startAt) return;
      const startMs = parseScheduleEpochMs_(ev.startAt);
      if (isNaN(startMs)) return;
      if (startMs <= windowEndMs && startMs >= lookbackMs) {
        const visibleTo = parseJson_(ev.visibleToJson, ['ALL']);
        const targets = visibleTo.indexOf('ALL') !== -1 ? null : visibleTo;
        notifyTeam_(ss, '', targets, {
          type: 'calendar_event',
          title: 'Предстоящо събитие: ' + ev.title,
          body: formatScheduleLabel_(ev.startAt) + (ev.description ? ' — ' + String(ev.description).slice(0, 80) : ''),
          linkPath: '/calendar',
          sendEmail: false,
        });
        updateRowById_(ss, 'calendar_events', ev.id, { remindedAt: nowIso });
        calendarSent++;
      }
    });

    // Task reminders (Istanbul UTC+3 aware comparison)
    readTable_(ss, 'tasks').forEach(function (t) {
      if (toBool_(t.completed) || t.remindedAt || !t.dueAt) return;
      const dueMs = parseScheduleEpochMs_(t.dueAt);
      if (isNaN(dueMs)) return;
      if (dueMs <= windowEndMs && dueMs >= lookbackMs) {
        const targets = parseJson_(t.notifyUsersJson, t.assignedTo ? [t.assignedTo] : []);
        if (targets.length > 0) {
          notifyTeam_(ss, '', targets, {
            type: 'task_reminder',
            title: 'Напомняне за задача: ' + t.title,
            body: 'Настъпи срокът (' + formatScheduleLabel_(t.dueAt) + ')',
            linkPath: t.customerId ? '/customer/' + t.customerId + '?tab=tasks' : '/tasks',
            sendEmail: false,
          });
        }
        updateRowById_(ss, 'tasks', t.id, { remindedAt: nowIso });
        tasksSent++;
      }
    });

    // Stale quote reminders: customers in 'quote_sent' with no activity for 3+ days
    const quoteSentCustomers = readTable_(ss, 'customers').filter(function (c) {
      return String(c.stage || '') === 'quote_sent';
    });
    const metaRowsForStale = readTable_(ss, 'app_meta');
    const notifiedRow = metaRowsForStale.find(function (r) { return r.key === 'staleQuoteNotifiedJson'; });
    const prevNotifiedMap = notifiedRow ? parseJson_(notifiedRow.value, {}) : {};

    if (quoteSentCustomers.length === 0) {
      if (Object.keys(prevNotifiedMap).length > 0) {
        setMeta_(ss, 'staleQuoteNotifiedJson', '{}');
      }
    } else {
      const staleThresholdMs = STALE_QUOTE_DAYS * 24 * 3600000;
      const latestByCustomer = {};
      quoteSentCustomers.forEach(function (c) {
        const uMs = Date.parse(String(c.updatedAt || '')) || 0;
        const cMs = Date.parse(String(c.createdAt || '')) || 0;
        latestByCustomer[c.id] = Math.max(uMs, cMs);
      });

      const bumpLast = function (cid, iso) {
        if (latestByCustomer[cid] === undefined) return;
        const ms = Date.parse(String(iso || '')) || 0;
        if (ms > latestByCustomer[cid]) latestByCustomer[cid] = ms;
      };

      readTable_(ss, 'activity_logs').forEach(function (a) { bumpLast(a.customerId, a.createdAt); });
      readTable_(ss, 'customer_messages').forEach(function (m) { bumpLast(m.customerId, m.createdAt); });
      readTable_(ss, 'customer_emails').forEach(function (em) { bumpLast(em.customerId, em.occurredAt || em.createdAt); });
      readTable_(ss, 'workspace_items').forEach(function (w) { bumpLast(w.customerId, w.updatedAt || w.createdAt); });

      const nextNotifiedMap = {};
      const activeUsers = readTable_(ss, 'users').filter(function (u) { return toBool_(u.active); });
      const activeUserIdSet = {};
      activeUsers.forEach(function (u) { activeUserIdSet[u.id] = true; });
      const adminIds = activeUsers
        .filter(function (u) { return u.role === 'SUPER_ADMIN' || u.role === 'ADMIN'; })
        .map(function (u) { return u.id; });

      quoteSentCustomers.forEach(function (c) {
        if (prevNotifiedMap[c.id]) {
          nextNotifiedMap[c.id] = prevNotifiedMap[c.id];
        }
        const lastMs = latestByCustomer[c.id] || 0;
        if (lastMs <= 0) return;
        const silentMs = nowMs - lastMs;
        if (silentMs < staleThresholdMs) return;

        const lastNotifiedMs = Date.parse(String(prevNotifiedMap[c.id] || '')) || 0;
        if (lastNotifiedMs >= lastMs && nowMs - lastNotifiedMs < staleThresholdMs) {
          return;
        }

        const daysSilent = Math.floor(silentMs / (24 * 3600000));
        const targetIds = adminIds.slice();
        if (c.assignedTo && activeUserIdSet[c.assignedTo] && targetIds.indexOf(c.assignedTo) === -1) {
          targetIds.push(c.assignedTo);
        }
        if (targetIds.length > 0) {
          notifyTeam_(ss, '', targetIds, {
            type: 'task_reminder',
            title: 'Оферта без отговор (' + daysSilent + ' дни): ' + c.companyName,
            body:
              c.companyName +
              (c.country ? ' (' + c.country + ')' : '') +
              ' ' +
              daysSilent +
              ' дни няма активност — време е за проследяване.',
            linkPath: '/customer/' + c.id,
            sendEmail: false,
          });
        }
        nextNotifiedMap[c.id] = nowIso;
        staleQuotesSent++;
      });

      if (staleQuotesSent > 0 || Object.keys(prevNotifiedMap).length !== Object.keys(nextNotifiedMap).length) {
        setMeta_(ss, 'staleQuoteNotifiedJson', JSON.stringify(nextNotifiedMap));
      }
    }

    const bumped = [];
    if (calendarSent > 0 || tasksSent > 0 || staleQuotesSent > 0) {
      bumped.push('tasks', 'calendarEvents', 'notifications');
    }
    if (bumped.length > 0) {
      bumpDomainVersions_(bumped);
    }

    return {
      calendarSent: calendarSent,
      tasksSent: tasksSent,
      staleQuotesSent: staleQuotesSent,
      inboundMatched: { matchedCount: 0, outboundCount: 0, candidateCount: 0, attachmentsSaved: 0 }.matchedCount,
      outboundSynced: { matchedCount: 0, outboundCount: 0, candidateCount: 0, attachmentsSaved: 0 }.outboundCount || 0,
      inboundCandidates: { matchedCount: 0, outboundCount: 0, candidateCount: 0, attachmentsSaved: 0 }.candidateCount,
    };
  } finally {
    lock.releaseLock();
  }
}

function runNightlyBackup() {
  const ss = getDb_();
  const props = PropertiesService.getScriptProperties();
  const backupsFolder = DriveApp.getFolderById(props.getProperty('BACKUPS_FOLDER_ID'));
  const stamp = Utilities.formatDate(new Date(), APP_TIMEZONE, 'yyyy-MM-dd_HHmm');

  const snapshot = {
    exportedAt: new Date().toISOString(),
    version: FCRM_VERSION,
    tables: {},
  };
  Object.keys(SHEET_SCHEMAS).forEach(function (name) {
    if (name === 'sessions') return; // Never dump live session tokens into backup JSON
    snapshot.tables[name] = readTable_(ss, name);
  });

  const jsonFile = backupsFolder.createFile(
    'F_CRM_Backup_' + stamp + '.json',
    JSON.stringify(snapshot, null, 2),
    MimeType.PLAIN_TEXT
  );

  // Prune old backups beyond 60 snapshots
  const files = [];
  const iter = backupsFolder.getFiles();
  while (iter.hasNext()) files.push(iter.next());
  files.sort(function (a, b) { return b.getDateCreated().getTime() - a.getDateCreated().getTime(); });
  for (let i = 60; i < files.length; i++) {
    files[i].setTrashed(true);
  }

  const now = new Date().toISOString();
  setMeta_(ss, 'lastBackupAt', now);
  setMeta_(ss, 'lastBackupUrl', jsonFile.getUrl());
  setMeta_(ss, 'backupCount', String(Math.min(files.length, 60)));
  bumpDomainVersions_(['backupStatus']);

  return {
    lastBackupAt: now,
    lastBackupUrl: jsonFile.getUrl(),
    backupCount: Math.min(files.length, 60),
    autoSchedule: 'Her gece 03:00 (Google Drive)',
  };
}

/* =========================================================================
 * 7. PURE-JS P-256 ECDSA VAPID + RFC 8291 (aes128gcm) WEB PUSH
 * ========================================================================= */

function notifyTeam_(ss, excludeUserId, targetUserIds, opts) {
  const users = readTable_(ss, 'users').filter(function (u) { return toBool_(u.active); });
  const recipients = users.filter(function (u) {
    if (excludeUserId && u.id === excludeUserId) return false;
    if (targetUserIds && targetUserIds.indexOf(u.id) === -1) return false;
    return true;
  });

  const now = new Date().toISOString();
  const subs = readTable_(ss, 'push_subscriptions');
  const staleSubIds = [];

  recipients.forEach(function (u) {
    const notifId = 'ntf_' + Utilities.getUuid().slice(0, 8);
    const notifRow = {
      id: notifId,
      recipientUserId: u.id,
      type: opts.type || 'system',
      title: opts.title || 'F CRM',
      body: opts.body || '',
      linkPath: opts.linkPath || '/',
      read: false,
      pushDelivered: false,
      createdAt: now,
    };
    appendRow_(ss, 'notifications', notifRow);

    const pushPayload = {
      id: notifId,
      type: notifRow.type,
      title: String(notifRow.title).slice(0, 120),
      body: String(notifRow.body).slice(0, 240),
      linkPath: notifRow.linkPath,
      createdAt: now,
    };

    const userSubs = subs.filter(function (s) { return s.userId === u.id; });
    userSubs.forEach(function (s) {
      try {
        const res = sendWebPushMessage_(s, pushPayload);
        if (res && res.stale) {
          staleSubIds.push(s.id);
        }
      } catch (e) {
        // Transient network errors do not delete active subscriptions
      }
    });

    // Connected email is disabled in F CRM — reminders deliver via in-app & Web Push only.
  });

  staleSubIds.forEach(function (subId) {
    deleteRowByField_(ss, 'push_subscriptions', 'id', subId);
  });
}

function sendWebPushMessage_(sub, payloadObj) {
  const endpoint = String((sub && sub.endpoint) || '').trim();
  const props = PropertiesService.getScriptProperties();
  const pubKey = props.getProperty('VAPID_PUBLIC_KEY');
  const privKey = props.getProperty('VAPID_PRIVATE_KEY');
  const subject = props.getProperty('VAPID_SUBJECT') || 'mailto:admin@example.com';
  if (!pubKey || !privKey || !endpoint) return { ok: false, status: 0, stale: false, encrypted: false };

  const match = endpoint.match(/^(https:\/\/[^/\s]+)/);
  if (!match) return { ok: false, status: 0, stale: false, encrypted: false };
  const aud = match[1];
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const jwt = signVapidJwt_(aud, exp, subject, privKey);

  const p256dh = String((sub && sub.p256dh) || '').trim();
  const auth = String((sub && sub.auth) || '').trim();
  let encryptedSignedBytes = null;
  let encryptError = '';
  if (p256dh && auth && payloadObj) {
    try {
      encryptedSignedBytes = encryptWebPushPayload_(p256dh, auth, JSON.stringify(payloadObj));
    } catch (e) {
      encryptedSignedBytes = null;
      encryptError = String(e && e.message ? e.message : e).slice(0, 120);
    }
  }

  let res;
  if (encryptedSignedBytes) {
    const payloadBlob = Utilities.newBlob(encryptedSignedBytes, 'application/octet-stream');
    res = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/octet-stream',
      payload: payloadBlob,
      muteHttpExceptions: true,
      headers: {
        'Content-Encoding': 'aes128gcm',
        TTL: '86400',
        Urgency: 'high',
        Authorization: 'vapid t=' + jwt + ', k=' + pubKey,
      },
    });
  } else {
    res = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      payload: '',
      muteHttpExceptions: true,
      headers: {
        TTL: '86400',
        Urgency: 'high',
        Authorization: 'vapid t=' + jwt + ', k=' + pubKey,
      },
    });
  }

  const code = res.getResponseCode();
  return {
    ok: code >= 200 && code < 300,
    status: code,
    stale: code === 404 || code === 410,
    encrypted: Boolean(encryptedSignedBytes),
    encryptError: encryptError,
  };
}

function sendWebPushTickle_(endpoint) {
  return sendWebPushMessage_({ endpoint: endpoint, p256dh: '', auth: '' }, null);
}

// NIST P-256 constants (use BigInt() constructor — Apps Script upload parser rejects `0n` literals)
const BI_0 = BigInt(0);
const BI_1 = BigInt(1);
const BI_2 = BigInt(2);
const BI_3 = BigInt(3);
const BI_8 = BigInt(8);
const BI_FF = BigInt(255);
const P256_P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
const P256_A = P256_P - BI_3;
const P256_B = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b');
const P256_N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
const P256_GX = BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296');
const P256_GY = BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5');

// Pure-JS SHA-256 + HMAC-SHA256 + AES-128-GCM for RFC 8291 (aes128gcm) Web Push encryption
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256Bytes_(inputBytes) {
  const msg = inputBytes.slice();
  const bitLenHi = Math.floor((msg.length * 8) / 0x100000000);
  const bitLenLo = (msg.length * 8) >>> 0;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  msg.push(
    (bitLenHi >>> 24) & 0xff, (bitLenHi >>> 16) & 0xff, (bitLenHi >>> 8) & 0xff, bitLenHi & 0xff,
    (bitLenLo >>> 24) & 0xff, (bitLenLo >>> 16) & 0xff, (bitLenLo >>> 8) & 0xff, bitLenLo & 0xff
  );

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Array(64);

  for (let off = 0; off < msg.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = ((msg[off + i * 4] << 24) | (msg[off + i * 4 + 1] << 16) | (msg[off + i * 4 + 2] << 8) | msg[off + i * 4 + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = (((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3)) >>> 0;
      const s1 = (((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10)) >>> 0;
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) >>> 0;
      const ch = ((e & f) ^ ((~e) & g)) >>> 0;
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  const words = [h0, h1, h2, h3, h4, h5, h6, h7];
  const out = [];
  for (let i = 0; i < 8; i++) {
    out.push((words[i] >>> 24) & 0xff, (words[i] >>> 16) & 0xff, (words[i] >>> 8) & 0xff, words[i] & 0xff);
  }
  return out;
}

function hmacSha256Bytes_(keyBytes, dataBytes) {
  let k = keyBytes.slice();
  if (k.length > 64) k = sha256Bytes_(k);
  while (k.length < 64) k.push(0);
  const ipad = new Array(64);
  const opad = new Array(64);
  for (let i = 0; i < 64; i++) {
    ipad[i] = k[i] ^ 0x36;
    opad[i] = k[i] ^ 0x5c;
  }
  return sha256Bytes_(opad.concat(sha256Bytes_(ipad.concat(dataBytes))));
}

const AES_SBOX = [
  0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
  0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
  0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
  0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
  0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
  0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
  0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
  0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
  0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
  0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
  0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
  0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
  0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
  0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
  0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
  0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16,
];
const AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function aesXtime_(a) {
  return ((a << 1) ^ ((a & 0x80) ? 0x1b : 0)) & 0xff;
}

function aes128ExpandKey_(keyBytes) {
  const rk = keyBytes.slice(0, 16);
  for (let i = 4; i < 44; i++) {
    let t0 = rk[(i - 1) * 4];
    let t1 = rk[(i - 1) * 4 + 1];
    let t2 = rk[(i - 1) * 4 + 2];
    let t3 = rk[(i - 1) * 4 + 3];
    if (i % 4 === 0) {
      const tmp = t0;
      t0 = AES_SBOX[t1] ^ AES_RCON[(i / 4) - 1];
      t1 = AES_SBOX[t2];
      t2 = AES_SBOX[t3];
      t3 = AES_SBOX[tmp];
    }
    rk.push(
      rk[(i - 4) * 4] ^ t0,
      rk[(i - 4) * 4 + 1] ^ t1,
      rk[(i - 4) * 4 + 2] ^ t2,
      rk[(i - 4) * 4 + 3] ^ t3
    );
  }
  return rk;
}

function aes128EncryptBlock_(rk, input16) {
  const s = new Array(16);
  for (let i = 0; i < 16; i++) s[i] = (input16[i] ^ rk[i]) & 0xff;

  for (let r = 1; r <= 10; r++) {
    // SubBytes
    for (let i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];
    // ShiftRows (column-major state)
    let tmp = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = tmp;
    tmp = s[2]; s[2] = s[10]; s[10] = tmp; tmp = s[6]; s[6] = s[14]; s[14] = tmp;
    tmp = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = tmp;
    // MixColumns (rounds 1..9)
    if (r < 10) {
      for (let c = 0; c < 4; c++) {
        const i = c * 4;
        const a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
        const t = a0 ^ a1 ^ a2 ^ a3;
        s[i] = a0 ^ t ^ aesXtime_(a0 ^ a1);
        s[i + 1] = a1 ^ t ^ aesXtime_(a1 ^ a2);
        s[i + 2] = a2 ^ t ^ aesXtime_(a2 ^ a3);
        s[i + 3] = a3 ^ t ^ aesXtime_(a3 ^ a0);
      }
    }
    // AddRoundKey
    const off = r * 16;
    for (let i = 0; i < 16; i++) s[i] = (s[i] ^ rk[off + i]) & 0xff;
  }
  return s;
}

function gcmMul_(x, y) {
  const z = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const v = y.slice();
  for (let i = 0; i < 16; i++) {
    const xi = x[i];
    for (let bit = 7; bit >= 0; bit--) {
      if ((xi >> bit) & 1) {
        for (let j = 0; j < 16; j++) z[j] ^= v[j];
      }
      const lsb = v[15] & 1;
      for (let j = 15; j > 0; j--) {
        v[j] = ((v[j] >> 1) | ((v[j - 1] & 1) << 7)) & 0xff;
      }
      v[0] = (v[0] >> 1) & 0xff;
      if (lsb) v[0] ^= 0xe1;
    }
  }
  return z;
}

function aes128GcmEncrypt_(key16, nonce12, plaintextBytes) {
  const rk = aes128ExpandKey_(key16);
  const H = aes128EncryptBlock_(rk, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const j0 = nonce12.slice(0, 12).concat([0, 0, 0, 1]);
  const cipher = new Array(plaintextBytes.length);

  for (let off = 0, ctr = 2; off < plaintextBytes.length; off += 16, ctr++) {
    const cb = nonce12.slice(0, 12).concat([
      (ctr >>> 24) & 0xff, (ctr >>> 16) & 0xff, (ctr >>> 8) & 0xff, ctr & 0xff,
    ]);
    const ks = aes128EncryptBlock_(rk, cb);
    const len = Math.min(16, plaintextBytes.length - off);
    for (let i = 0; i < len; i++) {
      cipher[off + i] = (plaintextBytes[off + i] ^ ks[i]) & 0xff;
    }
  }

  let y = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let off = 0; off < cipher.length; off += 16) {
    const blk = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const len = Math.min(16, cipher.length - off);
    for (let i = 0; i < len; i++) blk[i] = cipher[off + i];
    for (let i = 0; i < 16; i++) y[i] ^= blk[i];
    y = gcmMul_(y, H);
  }
  const cBits = cipher.length * 8;
  const cBitsHi = Math.floor(cBits / 0x100000000);
  const cBitsLo = cBits >>> 0;
  const lenBlk = [
    0, 0, 0, 0, 0, 0, 0, 0,
    (cBitsHi >>> 24) & 0xff, (cBitsHi >>> 16) & 0xff, (cBitsHi >>> 8) & 0xff, cBitsHi & 0xff,
    (cBitsLo >>> 24) & 0xff, (cBitsLo >>> 16) & 0xff, (cBitsLo >>> 8) & 0xff, cBitsLo & 0xff,
  ];
  for (let i = 0; i < 16; i++) y[i] ^= lenBlk[i];
  y = gcmMul_(y, H);

  const s0 = aes128EncryptBlock_(rk, j0);
  const tag = new Array(16);
  for (let i = 0; i < 16; i++) tag[i] = (y[i] ^ s0[i]) & 0xff;
  return cipher.concat(tag);
}

function utf8ToUnsignedBytes_(str) {
  const out = [];
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    let cp = s.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < s.length) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    }
  }
  return out;
}

function signedToUnsignedBytes_(signedArr) {
  const out = new Array(signedArr.length);
  for (let i = 0; i < signedArr.length; i++) out[i] = signedArr[i] & 0xff;
  return out;
}

function unsignedToSignedBytes_(unsignedArr) {
  const out = new Array(unsignedArr.length);
  for (let i = 0; i < unsignedArr.length; i++) {
    out[i] = unsignedArr[i] > 127 ? unsignedArr[i] - 256 : unsignedArr[i];
  }
  return out;
}

function bigTo32Unsigned_(v) {
  const out = new Array(32);
  let cur = v;
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(cur & BI_FF);
    cur >>= BI_8;
  }
  return out;
}

function isPointOnP256_(x, y) {
  if (x < BI_0 || x >= P256_P || y < BI_0 || y >= P256_P) return false;
  const lhs = p256Mod_(y * y, P256_P);
  const rhs = p256Mod_(x * x * x + P256_A * x + P256_B, P256_P);
  return lhs === rhs;
}

function encryptWebPushPayload_(uaPublicB64Url, authSecretB64Url, plaintextUtf8) {
  const uaPublicBytes = signedToUnsignedBytes_(Utilities.base64DecodeWebSafe(uaPublicB64Url));
  const authSecretBytes = signedToUnsignedBytes_(Utilities.base64DecodeWebSafe(authSecretB64Url));
  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 4 || authSecretBytes.length !== 16) {
    throw new Error('Невалидни ключове за Web Push абонамент.');
  }
  const uaX = bytesToBig_(uaPublicBytes.slice(1, 33));
  const uaY = bytesToBig_(uaPublicBytes.slice(33, 65));
  if (!isPointOnP256_(uaX, uaY)) {
    throw new Error('Невалидна P-256 точка на получател.');
  }

  const asPriv = p256Mod_(bytesToBig_(random32Signed_()), P256_N - BI_1) + BI_1;
  const asPubPt = p256Mul_(asPriv);
  if (!asPubPt) throw new Error('Неуспешно генериране на временен сървърен ключ.');
  const asPubBytes = [4].concat(bigTo32Unsigned_(asPubPt[0]), bigTo32Unsigned_(asPubPt[1]));

  const sharedPt = p256Mul_(asPriv, [uaX, uaY]);
  if (!sharedPt) throw new Error('Неуспешно генериране на ECDH споделен ключ.');
  const ecdhSecret = bigTo32Unsigned_(sharedPt[0]);

  const salt = signedToUnsignedBytes_(random32Signed_()).slice(0, 16);
  const prkKey = hmacSha256Bytes_(authSecretBytes, ecdhSecret);
  const keyInfo = utf8ToUnsignedBytes_('WebPush: info\x00').concat(uaPublicBytes, asPubBytes, [1]);
  const ikm = hmacSha256Bytes_(prkKey, keyInfo);

  const prk = hmacSha256Bytes_(salt, ikm);
  const cek = hmacSha256Bytes_(prk, utf8ToUnsignedBytes_('Content-Encoding: aes128gcm\x00').concat([1])).slice(0, 16);
  const nonce = hmacSha256Bytes_(prk, utf8ToUnsignedBytes_('Content-Encoding: nonce\x00').concat([1])).slice(0, 12);

  const ptBytes = utf8ToUnsignedBytes_(plaintextUtf8);
  if (ptBytes.length > 3600) {
    throw new Error('Push съобщението надвишава лимита RFC 8291.');
  }
  const recordPlaintext = ptBytes.concat([2]);
  const cipherAndTag = aes128GcmEncrypt_(cek, nonce, recordPlaintext);
  const header = salt.concat([0, 0, 16, 0, 65], asPubBytes); // rs = 4096, idlen = 65
  return unsignedToSignedBytes_(header.concat(cipherAndTag));
}

function p256Mod_(a, m) { const r = a % m; return r >= BI_0 ? r : r + m; }

function p256Inv_(a, m) {
  let t = BI_0, nt = BI_1, r = m, nr = p256Mod_(a, m);
  while (nr !== BI_0) {
    const q = r / nr;
    const tmpT = t - q * nt; t = nt; nt = tmpT;
    const tmpR = r - q * nr; r = nr; nr = tmpR;
  }
  return t < BI_0 ? t + m : t;
}

function p256Add_(p1, p2) {
  if (!p1) return p2;
  if (!p2) return p1;
  if (p1[0] === p2[0] && p256Mod_(p1[1] + p2[1], P256_P) === BI_0) return null;
  const slope = (p1[0] === p2[0] && p1[1] === p2[1])
    ? p256Mod_((BI_3 * p1[0] * p1[0] + P256_A) * p256Inv_(BI_2 * p1[1], P256_P), P256_P)
    : p256Mod_((p2[1] - p1[1]) * p256Inv_(p2[0] - p1[0], P256_P), P256_P);
  const x3 = p256Mod_(slope * slope - p1[0] - p2[0], P256_P);
  const y3 = p256Mod_(slope * (p1[0] - x3) - p1[1], P256_P);
  return [x3, y3];
}

function p256Mul_(k, pt) {
  let res = null, add = pt || [P256_GX, P256_GY], s = p256Mod_(k, P256_N);
  while (s > BI_0) {
    if (s & BI_1) res = p256Add_(res, add);
    add = p256Add_(add, add);
    s >>= BI_1;
  }
  return res;
}

function bytesToBig_(arr) {
  let v = BI_0;
  for (let i = 0; i < arr.length; i++) v = (v << BI_8) | BigInt(arr[i] & 0xff);
  return v;
}

function bigTo32Signed_(v) {
  const out = new Array(32);
  let cur = v;
  for (let i = 31; i >= 0; i--) {
    const b = Number(cur & BI_FF);
    out[i] = b > 127 ? b - 256 : b;
    cur >>= BI_8;
  }
  return out;
}

function random32Signed_() {
  _entropyCounter++;
  const seed = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now() + ':' + _entropyCounter;
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
}

function generateVapidKeys_() {
  const privBytes = random32Signed_();
  const d = p256Mod_(bytesToBig_(privBytes), P256_N - BI_1) + BI_1;
  const pt = p256Mul_(d);
  const pubBytes = [4].concat(bigTo32Signed_(pt[0]), bigTo32Signed_(pt[1]));
  return {
    privateKey: Utilities.base64EncodeWebSafe(bigTo32Signed_(d)).replace(/=+$/, ''),
    publicKey: Utilities.base64EncodeWebSafe(pubBytes).replace(/=+$/, ''),
  };
}

function signVapidJwt_(aud, exp, sub, privKeyB64Url) {
  const header = Utilities.base64EncodeWebSafe(JSON.stringify({ typ: 'JWT', alg: 'ES256' })).replace(/=+$/, '');
  const body = Utilities.base64EncodeWebSafe(JSON.stringify({ aud: aud, exp: exp, sub: sub })).replace(/=+$/, '');
  const signingInput = header + '.' + body;
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, signingInput, Utilities.Charset.UTF_8);
  const z = bytesToBig_(digest);
  const d = bytesToBig_(Utilities.base64DecodeWebSafe(privKeyB64Url));

  let r = BI_0;
  let s = BI_0;
  for (let attempt = 0; attempt < 16; attempt++) {
    // Mix CSPRNG UUIDs + private key + signing input to derive a hedged, unpredictable ECDSA nonce
    const nonceMaterial = privKeyB64Url + ':' + signingInput + ':' + bytesToHex_(random32Signed_()) + ':' + attempt;
    const nonceHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, nonceMaterial, Utilities.Charset.UTF_8);
    const k = p256Mod_(bytesToBig_(nonceHash), P256_N - BI_1) + BI_1;
    const pt = p256Mul_(k);
    if (!pt) continue;
    r = p256Mod_(pt[0], P256_N);
    if (r === BI_0) continue;
    s = p256Mod_(p256Inv_(k, P256_N) * (z + r * d), P256_N);
    if (s === BI_0) continue;
    if (s > (P256_N >> BI_1)) s = P256_N - s;
    break;
  }
  if (r === BI_0 || s === BI_0) throw new Error('Неуспешно създаване на VAPID подпис.');
  const sig = bigTo32Signed_(r).concat(bigTo32Signed_(s));
  return signingInput + '.' + Utilities.base64EncodeWebSafe(sig).replace(/=+$/, '');
}

/* =========================================================================
 * 8. SHEET & DRIVE HELPERS
 * ========================================================================= */

function getDb_() {
  const id = PropertiesService.getScriptProperties().getProperty('DB_SPREADSHEET_ID');
  if (!id) throw new Error('F CRM все още не е инсталиран. Първо стартирайте setupFCRM.');
  return SpreadsheetApp.openById(id);
}

function getOrCreateChildFolder_(parent, name) {
  const iter = parent.getFoldersByName(name);
  return iter.hasNext() ? iter.next() : parent.createFolder(name);
}

function ensureCustomerDriveFolder_(companyName) {
  const parentId = PropertiesService.getScriptProperties().getProperty('CUSTOMERS_FOLDER_ID');
  const parent = DriveApp.getFolderById(parentId);
  const clean = String(companyName || 'Musteri').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
  const folder = getOrCreateChildFolder_(parent, clean);
  getOrCreateChildFolder_(folder, '01_Gelen_Dosyalar');
  getOrCreateChildFolder_(folder, '02_Teklif_Belgeleri');
  return { id: folder.getId(), url: folder.getUrl() };
}

function readTable_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() <= 1) return [];
  const data = sh.getDataRange().getValues();
  const headers = data[0];
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    const obj = {};
    for (let j = 0; j < headers.length; j++) obj[headers[j]] = data[i][j];
    rows.push(obj);
  }
  return rows;
}

function ensureSheetHeaders_(sh, expectedHeaders) {
  if (!sh || sh.getLastRow() === 0) return;
  const current = sh.getDataRange().getValues()[0] || [];
  if (current.length < expectedHeaders.length) {
    sh.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
  }
}

function getOrCreateSheet_(ss, name) {
  let sh = ss.getSheetByName(name);
  const headers = SHEET_SCHEMAS[name];
  if (!sh) {
    sh = ss.insertSheet(name);
    if (headers && headers.length > 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.setFrozenRows(1);
    }
    return sh;
  }
  if (headers && headers.length > 0) {
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.setFrozenRows(1);
    } else {
      ensureSheetHeaders_(sh, headers);
    }
  }
  return sh;
}

function appendRow_(ss, name, obj) {
  const sh = getOrCreateSheet_(ss, name);
  const headers = SHEET_SCHEMAS[name];
  sh.appendRow(headers.map(function (h) {
    return sanitizeSheetCell_(obj[h] !== undefined ? obj[h] : '');
  }));
}

function updateRowById_(ss, name, id, updates) {
  const sh = getOrCreateSheet_(ss, name);
  const headers = SHEET_SCHEMAS[name];
  const data = sh.getDataRange().getValues();
  const idIdx = headers.indexOf('id');
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idIdx]) === String(id)) {
      const next = headers.map(function (h, col) {
        const val = updates[h] !== undefined ? updates[h] : (data[i][col] !== undefined ? data[i][col] : '');
        return sanitizeSheetCell_(val);
      });
      sh.getRange(i + 1, 1, 1, headers.length).setValues([next]);
      return true;
    }
  }
  return false;
}

function upsertRowById_(ss, name, id, fullObj) {
  if (!updateRowById_(ss, name, id, fullObj)) {
    appendRow_(ss, name, fullObj);
  }
}

function deleteRowByField_(ss, name, field, value) {
  const sh = ss.getSheetByName(name);
  const headers = SHEET_SCHEMAS[name];
  if (!sh || !headers) return;
  const idx = headers.indexOf(field);
  if (idx < 0 || sh.getLastRow() <= 1) return;
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][idx]) === String(value)) {
      sh.deleteRow(i + 1);
    }
  }
}

function isCustomerNotificationPath_(linkPath, customerId) {
  const cid = String(customerId || '').trim();
  if (!cid) return false;
  const lp = String(linkPath || '');
  const prefix = '/customer/' + cid;
  return lp === prefix || lp.indexOf(prefix + '?') === 0 || lp.indexOf(prefix + '/') === 0;
}

function deleteNotificationsForCustomer_(ss, customerId) {
  const sh = ss.getSheetByName('notifications');
  const headers = SHEET_SCHEMAS.notifications;
  if (!sh || !headers) return;
  const idx = headers.indexOf('linkPath');
  if (idx < 0 || sh.getLastRow() <= 1) return;
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (isCustomerNotificationPath_(data[i][idx], customerId)) {
      sh.deleteRow(i + 1);
    }
  }
}

function setMeta_(ss, key, value) {
  const now = new Date().toISOString();
  const safeVal = sanitizeSheetCell_(value);
  const rows = readTable_(ss, 'app_meta');
  const sh = ss.getSheetByName('app_meta');
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].key === key) {
      sh.getRange(i + 2, 1, 1, 3).setValues([[sanitizeSheetCell_(key), safeVal, now]]);
      return;
    }
  }
  sh.appendRow([sanitizeSheetCell_(key), safeVal, now]);
}

function logActivity_(ss, customerId, actorId, action, detail) {
  appendRow_(ss, 'activity_logs', {
    id: 'act_' + Utilities.getUuid().slice(0, 8),
    customerId: customerId,
    actorId: actorId,
    action: action,
    detail: detail,
    createdAt: new Date().toISOString(),
  });
}

function validateTeamPhone_(raw) {
  const phone = String(raw || '').trim();
  if (!phone) return '';
  if (phone.length > 40) {
    throw new Error('Телефонният номер може да е максимум 40 символа.');
  }
  const digits = normalizePhone_(phone);
  if (digits.length < 7 || digits.length > 20) {
    throw new Error('Въведете валиден телефон/WhatsApp номер (с код на държавата).');
  }
  return phone;
}

function sanitizeUser_(u) {
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    email: u.email || '',
    phone: u.phone ? String(u.phone).trim() : '',
    role: u.role,
    canViewCosts: u.role === 'SUPER_ADMIN' || u.role === 'ADMIN' || toBool_(u.canViewCosts),
    active: toBool_(u.active),
    createdAt: u.createdAt || '',
  };
}

function requireAdmin_(actor) {
  if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
    throw new Error('За това действие се изискват администраторски права.');
  }
}

function requireWrite_(actor) {
  if (actor.role === 'VIEWER') {
    throw new Error('Акаунт с роля Наблюдател не може да прави промени.');
  }
}

function hashPassword_(pwd, salt, iterations) {
  const rounds = iterations || PASSWORD_HASH_ITERATIONS;
  let acc = sha256Hex_(salt + ':kcrm:' + pwd);
  for (let i = 1; i < rounds; i++) {
    acc = sha256Hex_(acc + ':' + salt + ':' + pwd);
  }
  return 'v2$' + rounds + '$' + acc;
}

function verifyPassword_(pwd, salt, storedHash) {
  const target = String(storedHash || '');
  if (!target) return false;
  if (target.indexOf('v2$') === 0) {
    const parts = target.split('$');
    const rounds = Number(parts[1] || PASSWORD_HASH_ITERATIONS);
    if (!Number.isFinite(rounds) || rounds < 1 || rounds > 50000) return false;
    const computed = hashPassword_(pwd, salt, rounds);
    return constantTimeEquals_(computed, target);
  }
  // Legacy single-round SHA-256 verification (upgraded automatically on login)
  return constantTimeEquals_(sha256Hex_(salt + ':kcrm:' + pwd), target);
}

function constantTimeEquals_(a, b) {
  const sa = String(a);
  const sb = String(b);
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function bytesToHex_(bytes) {
  return bytes.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

function sha256Hex_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytesToHex_(bytes);
}

function randomHex_(len) {
  let out = '';
  while (out.length < len * 2) {
    out += bytesToHex_(random32Signed_());
  }
  return out.slice(0, len * 2);
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) on untrusted strings.
 * Google Sheets strips a single leading apostrophe on read while storing the cell strictly as text.
 */
function sanitizeSheetCell_(val) {
  if (typeof val !== 'string' || val.length === 0) return val;
  if (/^[\s\t\r]*[=+\-@]/.test(val) || val.charAt(0) === '\t' || val.charAt(0) === '\r') {
    return "'" + val;
  }
  return val;
}

function validateUploadType_(fileName, mimeType) {
  const parts = String(fileName || '').toLowerCase().split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1] : '';
  if (!ext || ALLOWED_UPLOAD_EXTENSIONS.indexOf(ext) === -1) {
    throw new Error('Неразрешено файлово разширение (.' + (ext || '?') + '). Разрешени: PDF, DWG, DXF, PNG, JPG, WEBP, XLSX, CSV, DOC, DOCX, ZIP.');
  }
  const normalizedMime = String(mimeType || 'application/octet-stream').toLowerCase().split(';')[0].trim();
  if (BLOCKED_UPLOAD_MIME_TYPES.indexOf(normalizedMime) !== -1) {
    throw new Error('По съображения за сигурност този тип файл (' + normalizedMime + ') не е разрешен.');
  }
  if (normalizedMime && ALLOWED_UPLOAD_MIME_TYPES.indexOf(normalizedMime) === -1) {
    throw new Error('Неподдържан файлов формат (' + normalizedMime + ').');
  }
}

function lastSundayOfMonthUtcDay_(year, monthIndex0) {
  const last = new Date(Date.UTC(year, monthIndex0 + 1, 0));
  return last.getUTCDate() - last.getUTCDay();
}

/**
 * Returns Bulgaria (Europe/Sofia) UTC offset dynamically ('+02:00' winter / '+03:00' summer EEST).
 * Uses Utilities.formatDate when available, with exact EU DST fallback (last Sun Mar 01:00 UTC to last Sun Oct 01:00 UTC).
 */
function getSofiaUtcOffset_(year, month1, day, hour) {
  const approxUtc = Date.UTC(year, month1 - 1, day, Math.max(0, hour - 2), 0, 0);
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
      const formatted = String(Utilities.formatDate(new Date(approxUtc), APP_TIMEZONE, 'XXX') || '');
      if (/^[+-]\d{2}:\d{2}$/.test(formatted)) {
        return formatted;
      }
    }
  } catch (e) {
    // Fallback to pure-JS EU DST rule below
  }
  const dstStartUtc = Date.UTC(year, 2, lastSundayOfMonthUtcDay_(year, 2), 1, 0, 0);
  const dstEndUtc = Date.UTC(year, 9, lastSundayOfMonthUtcDay_(year, 9), 1, 0, 0);
  const probeUtc = Date.UTC(year, month1 - 1, day, hour - 2, 0, 0);
  return probeUtc >= dstStartUtc && probeUtc < dstEndUtc ? '+03:00' : '+02:00';
}

/**
 * Parses both timezone-aware ISO strings and naive `datetime-local` values (interpreted in Europe/Sofia)
 * into UTC epoch milliseconds with accurate winter (+02:00) and summer (+03:00) DST offsets.
 */
function parseScheduleEpochMs_(rawValue) {
  if (rawValue instanceof Date) return rawValue.getTime();
  const s = String(rawValue || '').trim();
  if (!s) return NaN;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (dateOnly) {
    const y = Number(dateOnly[1]);
    const m = Number(dateOnly[2]);
    const d = Number(dateOnly[3]);
    return Date.parse(s + 'T09:00:00' + getSofiaUtcOffset_(y, m, d, 9));
  }
  const dateTime = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (dateTime) {
    const y = Number(dateTime[1]);
    const m = Number(dateTime[2]);
    const d = Number(dateTime[3]);
    const hh = Number(dateTime[4]);
    const isoLocal = s.replace(' ', 'T');
    const withSeconds = isoLocal.length === 16 ? isoLocal + ':00' : isoLocal;
    return Date.parse(withSeconds + getSofiaUtcOffset_(y, m, d, hh));
  }
  return Date.parse(s);
}

function normalizeScheduleString_(rawValue) {
  if (rawValue instanceof Date) {
    return Utilities.formatDate(rawValue, APP_TIMEZONE, "yyyy-MM-dd'T'HH:mm");
  }
  return String(rawValue || '');
}

function formatScheduleLabel_(rawValue) {
  if (rawValue instanceof Date) {
    return Utilities.formatDate(rawValue, APP_TIMEZONE, 'yyyy-MM-dd HH:mm');
  }
  return String(rawValue || '').replace('T', ' ').slice(0, 16);
}

function normalizePhone_(phone) {
  return String(phone || '').replace(/[^\d]/g, '');
}

function toBool_(v) {
  return v === true || String(v).toLowerCase() === 'true' || v === 1;
}

function parseJson_(raw, fallback) {
  try {
    return raw ? JSON.parse(String(raw)) : fallback;
  } catch (e) {
    return fallback;
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
