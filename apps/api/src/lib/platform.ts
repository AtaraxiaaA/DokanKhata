// platform_settings (the switches admins change from the admin panel)
import { query, type Conn } from '../db';

export interface PlatformSettings {
  registrationsOpen: boolean;
  requireTradeLicence: boolean;
  verificationSlaHours: number;
  maxFailedLogins: number;
  lockoutMinutes: number;
  sessionDays: number;
  newShopCreditLimit: number;
  newShopDueDays: number;
  supportPhone: string;
  supportEmail: string;
}

const KEYS: Record<keyof PlatformSettings, string> = {
  registrationsOpen: 'registrations_open',
  requireTradeLicence: 'require_trade_licence',
  verificationSlaHours: 'verification_sla_hours',
  maxFailedLogins: 'max_failed_logins',
  lockoutMinutes: 'lockout_minutes',
  sessionDays: 'session_days',
  newShopCreditLimit: 'new_shop_credit_limit',
  newShopDueDays: 'new_shop_due_days',
  supportPhone: 'support_phone',
  supportEmail: 'support_email',
};

// the table is tiny so we just read all of it every time, no caching to go stale
export async function getPlatformSettings(conn?: Conn): Promise<PlatformSettings> {
  const rows = await query<{ settingKey: string; settingValue: string; valueType: string }>(
    'SELECT setting_key, setting_value, value_type FROM platform_settings',
    [],
    conn,
  );
  const byKey = new Map(rows.map((r) => [r.settingKey, r]));
  const out: Record<string, unknown> = {};
  for (const [name, key] of Object.entries(KEYS)) {
    const r = byKey.get(key);
    if (!r) continue;
    out[name] =
      r.valueType === 'bool'
        ? r.settingValue === '1'
        : r.valueType === 'int'
          ? Number(r.settingValue)
          : r.settingValue;
  }
  return out as unknown as PlatformSettings;
}
