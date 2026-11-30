// copies of every ENUM in schema.sql. if you change one there, change it here in the same PR

export const USER_ROLES = ['owner', 'staff', 'customer', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['active', 'suspended'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const DIVISIONS = [
  'Dhaka',
  'Chattogram',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Sylhet',
  'Rangpur',
  'Mymensingh',
] as const;
export type Division = (typeof DIVISIONS)[number];

export const SHOP_TYPES = [
  'grocery',
  'pharmacy',
  'hardware',
  'stationery',
  'tea_stall',
  'cosmetics',
  'electronics',
  'other',
] as const;
export type ShopType = (typeof SHOP_TYPES)[number];

export const SHOP_STATUSES = ['pending', 'active', 'suspended', 'closed'] as const;
export type ShopStatus = (typeof SHOP_STATUSES)[number];

export const STAFF_ROLES = ['manager', 'cashier'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ACCOUNT_STATUSES = ['active', 'blocked', 'closed'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const UNITS = [
  'kg',
  'g',
  'litre',
  'ml',
  'piece',
  'packet',
  'dozen',
  'box',
  'strip',
  'bottle',
] as const;
export type Unit = (typeof UNITS)[number];

export const SALE_STATUSES = [
  'open',
  'partially_paid',
  'paid',
  'overdue',
  'disputed',
  'written_off',
] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

export const PAYMENT_METHODS = ['cash', 'bkash', 'nagad', 'rocket'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const ADJUSTMENT_TYPES = ['return', 'discount', 'correction', 'write_off'] as const;
export type AdjustmentType = (typeof ADJUSTMENT_TYPES)[number];

export const PROMISE_STATUSES = ['pending', 'kept', 'broken'] as const;
export type PromiseStatus = (typeof PROMISE_STATUSES)[number];

export const DISPUTE_STATUSES = ['open', 'accepted', 'rejected'] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

export const REMINDER_TYPES = ['before_due', 'on_due', 'overdue', 'promise'] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

export const REMINDER_CHANNELS = ['sms', 'app'] as const;
export type ReminderChannel = (typeof REMINDER_CHANNELS)[number];

export const REMINDER_STATUSES = ['queued', 'sent', 'failed', 'cancelled'] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

// labels for badges and dropdowns
export const SALE_STATUS_LABEL: Record<SaleStatus, string> = {
  open: 'Open',
  partially_paid: 'Partially paid',
  paid: 'Paid',
  overdue: 'Overdue',
  disputed: 'Disputed',
  written_off: 'Written off',
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Cash',
  bkash: 'bKash',
  nagad: 'Nagad',
  rocket: 'Rocket',
};

// ---- platform: verification, admin team, logins, notices

export const ADMIN_ROLES = ['super_admin', 'reviewer', 'support'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_ROLE_LABEL: Record<AdminRole, string> = {
  super_admin: 'Super admin',
  reviewer: 'Reviewer',
  support: 'Support',
};

// what each admin role can change. every admin can look at everything.
// the API checks these (requireAdmin) and the DB checks the review one again
export const ADMIN_PERMISSIONS = [
  'review_verifications',
  'manage_shops',
  'manage_users',
  'manage_admins',
  'manage_settings',
  'manage_announcements',
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const ADMIN_PERMISSION_LABEL: Record<AdminPermission, string> = {
  review_verifications: 'Approve or decline shop verifications',
  manage_shops: 'Suspend, reactivate or close shops',
  manage_users: 'Suspend users, reset passwords, end sessions',
  manage_admins: 'Add admins and change their roles',
  manage_settings: 'Change platform settings',
  manage_announcements: 'Post announcements',
};

export const ROLE_PERMISSIONS: Record<AdminRole, readonly AdminPermission[]> = {
  super_admin: ADMIN_PERMISSIONS,
  reviewer: ['review_verifications', 'manage_shops'],
  support: ['manage_users', 'manage_announcements'],
};

export const can = (role: AdminRole | null | undefined, p: AdminPermission) =>
  !!role && ROLE_PERMISSIONS[role].includes(p);

export const VERIFICATION_STATUSES = ['submitted', 'approved', 'rejected', 'withdrawn'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const VERIFICATION_STATUS_LABEL: Record<VerificationStatus, string> = {
  submitted: 'Waiting for review',
  approved: 'Approved',
  rejected: 'Declined',
  withdrawn: 'Withdrawn',
};

export const BUSINESS_TYPES = ['sole_proprietorship', 'partnership', 'private_limited'] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const BUSINESS_TYPE_LABEL: Record<BusinessType, string> = {
  sole_proprietorship: 'Sole proprietorship',
  partnership: 'Partnership',
  private_limited: 'Private limited company',
};

// parts of the verification form an admin can flag when declining
export const VERIFICATION_SECTIONS = ['business', 'owner', 'location'] as const;
export type VerificationSection = (typeof VERIFICATION_SECTIONS)[number];

export const VERIFICATION_SECTION_LABEL: Record<VerificationSection, string> = {
  business: 'Business & licence',
  owner: 'Owner identity',
  location: 'Shop location',
};

export const LOGIN_FAILURE_REASONS = [
  'bad_password',
  'unknown_user',
  'suspended',
  'locked',
] as const;
export type LoginFailureReason = (typeof LOGIN_FAILURE_REASONS)[number];

export const LOGIN_FAILURE_LABEL: Record<LoginFailureReason, string> = {
  bad_password: 'Wrong password',
  unknown_user: 'Unknown phone/email',
  suspended: 'Account suspended',
  locked: 'Locked (too many tries)',
};

export const ANNOUNCEMENT_AUDIENCES = ['everyone', 'shops', 'customers', 'admins'] as const;
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];

export const ANNOUNCEMENT_TONES = ['info', 'warning', 'success'] as const;
export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number];
