export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'SALES' | 'VIEWER';

export type CustomerStage =
  | 'new_lead'
  | 'quote_preparing'
  | 'quote_sent'
  | 'accepted'
  | 'in_production'
  | 'delivered'
  | 'in_installation'
  | 'completed'
  | 'passive'
  | 'lost_customer'
  | 'lost_quote'
  | 'rejected';

export type LostCustomerStage = 'lost_customer' | 'lost_quote';

export type ProductGroup =
  | 'prefab_materials'
  | 'light_steel'
  | 'flatpack_container'
  | 'steel_hangar'
  | 'workforce_camp'
  | 'other';

export type CardColor =
  | 'white'
  | 'amber'
  | 'sand'
  | 'sage'
  | 'ice'
  | 'coral';

export type WorkspaceBucket = 'note' | 'client_file' | 'our_doc';

export type CurrencyCode = 'EUR' | 'USD' | 'TRY';

export type PricingUnit = 'm²' | 'm³' | 'Adet';

export type IncotermsCode = 'EXW' | 'FOB' | 'CIF' | 'DAP' | 'DDP';

export type LogisticsResponsibility = 'customer' | 'kadnar' | 'shared';

export type CustomerDetailTab =
  | 'timeline'
  | 'projects'
  | 'notes'
  | 'emails'
  | 'client_files'
  | 'our_docs'
  | 'pricing'
  | 'logistics'
  | 'tasks';

export type CalendarEventType =
  | 'shipment'
  | 'meeting'
  | 'installation'
  | 'team_meeting'
  | 'payment';

export type DecisionStatus = 'open' | 'in_progress' | 'done';

export type CustomerTagColor =
  | 'orange'
  | 'blue'
  | 'emerald'
  | 'purple'
  | 'rose'
  | 'amber'
  | 'cyan'
  | 'indigo'
  | 'teal'
  | 'slate';

export type CustomerCardColor =
  | 'default'
  | 'amber'
  | 'emerald'
  | 'sky'
  | 'violet'
  | 'rose'
  | 'cyan'
  | 'sand'
  | 'slate';

export interface CustomerTag {
  id: string;
  label: string;
  color: CustomerTagColor;
}

export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
  canViewCosts: boolean;
  active: boolean;
  createdAt: string;
}

export interface Customer {
  id: string;
  companyName: string;
  contactName: string;
  phone: string;
  email: string;
  country: string;
  city: string;
  address: string;
  productGroup: ProductGroup;
  stage: CustomerStage;
  rejectionReason: string;
  includesInstallation: boolean;
  tags?: string[];
  cardColor?: CustomerCardColor;
  pinned?: boolean;
  pinnedAt?: string;
  assignedTo: string;
  driveFolderId: string;
  driveFolderUrl: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceItem {
  id: string;
  customerId: string;
  bucket: WorkspaceBucket;
  title: string;
  content: string;
  color: CardColor;
  pinned: boolean;
  fileName: string;
  mimeType: string;
  fileSize: number;
  driveFileId: string;
  driveUrl: string;
  previewDataUrl?: string;
  versionLabel: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ItemComment {
  id: string;
  itemId: string;
  customerId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface PricingItem {
  id: string;
  customerId: string;
  itemName: string;
  unit: string;
  quantity: number;
  supplierName?: string;
  costPrice?: number;
  costCurrency?: CurrencyCode;
  sellPrice: number;
  sellCurrency: CurrencyCode;
  fxUsdToEur: number;
  fxTryToEur: number;
  notes: string;
  updatedAt: string;
}

export interface PaymentMilestone {
  id: string;
  label: string;
  percentage: number;
  amountEur: number;
  dueDate: string;
  paid: boolean;
  paidAt: string;
}

export interface LogisticsPayment {
  id: string;
  customerId: string;
  logisticsOwner: LogisticsResponsibility;
  incoterms: IncotermsCode;
  container40hcCount: number;
  truckCount: number;
  destinationPort: string;
  leadTimeDays: number;
  notes: string;
  milestones: PaymentMilestone[];
  updatedAt: string;
}

export interface CustomerMessage {
  id: string;
  customerId: string;
  authorId: string;
  body: string;
  mentions: string[];
  readBy: string[];
  reactions?: Record<string, string[]>;
  pinned?: boolean;
  pinnedAt?: string;
  pinnedBy?: string;
  createdAt: string;
}

export interface CustomerTask {
  id: string;
  customerId: string;
  title: string;
  notes: string;
  dueAt: string;
  assignedTo: string;
  notifyUsers: string[];
  completed: boolean;
  completedAt: string;
  createdBy: string;
  createdAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  type: CalendarEventType;
  customerId: string;
  startAt: string;
  endAt: string;
  description: string;
  visibleTo: string[]; // ['ALL'] or array of userIds
  notifyEmail: boolean;
  createdBy: string;
  createdAt: string;
}

export interface JournalDecision {
  id: string;
  text: string;
  ownerId: string;
  dueDate: string;
  status: DecisionStatus;
}

export interface ManagementJournalEntry {
  id: string;
  date: string;
  title: string;
  attendees: string[];
  summary: string;
  decisions: JournalDecision[];
  isMilestone: boolean;
  milestoneTag: string;
  pinned: boolean;
  color: CardColor;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  recipientUserId: string;
  type:
    | 'new_customer'
    | 'stage_change'
    | 'chat_message'
    | 'item_comment'
    | 'task_assigned'
    | 'task_reminder'
    | 'calendar_event'
    | 'journal_decision'
    | 'system';
  title: string;
  body: string;
  linkPath: string;
  read: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  customerId: string;
  actorId: string;
  action: string;
  detail: string;
  createdAt: string;
}

export interface BackupStatus {
  lastBackupAt: string;
  lastBackupUrl: string;
  backupCount: number;
  autoSchedule: string;
}

export interface TestPushResult {
  subscriptionCount: number;
  sentCount: number;
  failedCount: number;
  encryptedCount: number;
  statuses: number[];
  encryptErrors?: string[];
}

export interface ChangelogRelease {
  version: string;
  releasedAt: string;
  title: string;
  highlights: string[];
}

export interface SyncMetadata {
  version: number;
  domainVersions: Record<string, number>;
  roleKey: string;
}

export interface QuoteTemplate {
  id: string;
  name: string;
  productGroup: ProductGroup;
  modelName: string;
  language: 'en' | 'tr';
  headerTitle: string;
  introText: string;
  technicalSpecs: string;
  paymentTerms: string;
  deliveryTerms: string;
  validityDays: number;
  footerNote: string;
  letterheadDataUrl: string;
  letterheadFileName: string;
  letterheadDriveFileId: string;
  letterheadUrl: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerProject {
  id: string;
  customerId: string;
  projectName: string;
  productGroup: ProductGroup;
  modelName: string;
  country: string;
  city: string;
  deliveryAddress: string;
  stage: CustomerStage;
  estimatedValueEur: number;
  includesInstallation: boolean;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface BootstrapPayload {
  user: UserProfile;
  users: UserProfile[];
  customers: Customer[];
  customerTags?: CustomerTag[];
  quoteTemplates?: QuoteTemplate[];
  customerProjects?: CustomerProject[];
  inboundEmails?: InboundEmailItem[];
  customerEmails?: CustomerEmailRecord[];
  workspaceItems: WorkspaceItem[];
  itemComments: ItemComment[];
  pricingItems: PricingItem[];
  logisticsPayments: LogisticsPayment[];
  customerMessages: CustomerMessage[];
  tasks: CustomerTask[];
  calendarEvents: CalendarEvent[];
  managementJournal: ManagementJournalEntry[];
  notifications: AppNotification[];
  activityLogs: ActivityLog[];
  backupStatus: BackupStatus;
  vapidPublicKey: string;
  version?: number;
  domainVersions?: Record<string, number>;
  roleKey?: string;
  unchanged?: boolean;
  partial?: boolean;
}

export interface DeltaBootstrapResponse extends Partial<BootstrapPayload> {
  user: UserProfile;
  unchanged?: boolean;
  partial?: boolean;
  version?: number;
  domainVersions?: Record<string, number>;
  roleKey?: string;
}

export interface EmailSenderInfo {
  senders: string[];
  defaultFrom: string;
  accountEmail: string;
  remainingQuota: number;
  gmailAvailable: boolean;
  gmailWarning: string;
  defaultSenderName: string;
  actorEmail: string;
}

export interface EmailLocalAttachmentInput {
  fileName: string;
  mimeType: string;
  fileSize: number;
  base64Data: string;
}

export interface SendCustomerEmailInput {
  customerId: string;
  to: string;
  cc?: string;
  from?: string;
  senderName?: string;
  replyTo?: string;
  subject: string;
  body: string;
  workspaceItemIds?: string[];
  localAttachments?: EmailLocalAttachmentInput[];
  saveLocalAttachmentsToDrive?: boolean;
  logAsNote?: boolean;
}

export interface SendCustomerEmailResult {
  sentAt: string;
  from: string;
  to: string;
  cc: string;
  subject: string;
  attachmentNames: string[];
  remainingQuota: number;
  activityLog?: ActivityLog;
  savedItems?: WorkspaceItem[];
  emailRecord?: CustomerEmailRecord;
}

export type CustomerEmailDirection = 'inbound' | 'outbound';

export type CustomerEmailSource =
  | 'gmail_sync'
  | 'kcrm_send'
  | 'candidate_approved'
  | 'candidate_linked';

export interface CustomerEmailAttachmentRef {
  fileName: string;
  mimeType: string;
  fileSize: number;
  workspaceItemId?: string;
  driveUrl?: string;
  skipped?: boolean;
}

export interface CustomerEmailRecord {
  id: string;
  customerId: string;
  gmailMessageId: string;
  threadId: string;
  direction: CustomerEmailDirection;
  source: CustomerEmailSource;
  fromName: string;
  fromEmail: string;
  toEmail: string;
  ccEmail: string;
  subject: string;
  bodyText: string;
  attachments: CustomerEmailAttachmentRef[];
  sentByUserId: string;
  occurredAt: string;
  createdAt: string;
  isSpam?: boolean;
}

export type InboundEmailStatus = 'pending' | 'matched' | 'approved' | 'linked' | 'dismissed';

export interface InboundEmailAttachmentMeta {
  index: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
  supported: boolean;
}

export interface InboundEmailItem {
  id: string;
  gmailMessageId: string;
  threadId: string;
  fromName: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  snippet: string;
  attachments: InboundEmailAttachmentMeta[];
  status: InboundEmailStatus;
  matchedCustomerId: string;
  receivedAt: string;
  processedAt: string;
  isSpam?: boolean;
}

export interface ApproveInboundEmailInput {
  id: string;
  companyName: string;
  contactName?: string;
  phone?: string;
  country: string;
  city?: string;
  productGroup: ProductGroup;
  assignedTo?: string;
}

export interface InboundEmailSyncResult {
  scannedMessages: number;
  matchedCount: number;
  outboundCount?: number;
  candidateCount: number;
  attachmentsSaved: number;
  gmailAvailable: boolean;
  warning?: string;
  inboundEmails?: InboundEmailItem[];
  customerEmails?: CustomerEmailRecord[];
}

export interface InboundEmailResolutionResult {
  inboundEmail: InboundEmailItem;
  customer?: Customer;
  savedItems: WorkspaceItem[];
  emailRecord?: CustomerEmailRecord;
  activityLog?: ActivityLog;
}
