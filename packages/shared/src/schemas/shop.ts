import { z } from 'zod';
import {
  ACCOUNT_STATUSES,
  BUSINESS_TYPES,
  REMINDER_STATUSES,
  SHOP_TYPES,
  STAFF_ROLES,
} from '../enums';
import { dateSchema, idParam, moneySchema, optionalText, phoneSchema } from './common';

// POST /customers: finds the person by phone (or creates them) and opens an account here
export const newCustomerSchema = z.object({
  phone: phoneSchema,
  fullName: z.string().trim().min(3, 'Enter the customer name').max(100),
  nid: z
    .string()
    .trim()
    .regex(/^(\d{10}|\d{13}|\d{17})$/, 'NID must be 10, 13 or 17 digits')
    .optional()
    .or(z.literal('')),
  areaId: z.coerce.number().int().positive().optional(),
  address: optionalText(255),
  // left empty = use the shop's defaults
  creditLimit: z.coerce.number().min(0).optional(),
  dueDays: z.coerce.number().int().min(1).max(90).optional(),
});
export type NewCustomerInput = z.input<typeof newCustomerSchema>;

// PATCH /customers/:shopCustomerId
export const updateAccountSchema = z
  .object({
    creditLimit: z.coerce.number().min(0).optional(),
    dueDays: z.coerce.number().int().min(1).max(90).optional(),
    status: z.enum(ACCOUNT_STATUSES).optional(),
    blockedReason: optionalText(150),
  })
  .refine((v) => v.status !== 'blocked' || !!v.blockedReason, {
    message: 'Give a reason for blocking',
    path: ['blockedReason'],
  });
export type UpdateAccountInput = z.input<typeof updateAccountSchema>;

// POST /customers/:shopCustomerId/guarantors
export const newGuarantorSchema = z.object({
  guarantorCustomerId: idParam,
  guaranteeLimit: moneySchema,
});

// POST /products: start selling a catalog product
export const addShopProductSchema = z.object({
  productId: idParam,
  sellPrice: moneySchema,
  stockQty: z.coerce.number().min(0).default(0),
  reorderLevel: z.coerce.number().min(0).default(0),
  trackStock: z.boolean().default(true),
});

// PATCH /products/:shopProductId
export const updateShopProductSchema = z.object({
  sellPrice: moneySchema.optional(),
  stockQty: z.coerce.number().min(0).optional(),
  reorderLevel: z.coerce.number().min(0).optional(),
  trackStock: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

// POST /staff
export const newStaffSchema = z.object({
  phone: phoneSchema,
  fullName: z.string().trim().min(3).max(100),
  // only needed when this phone has no account yet
  password: z.string().min(8, 'Use at least 8 characters').max(72).optional(),
  staffRole: z.enum(STAFF_ROLES).default('cashier'),
  canGiveCredit: z.boolean().default(false),
});

// PATCH /staff/:userId
export const updateStaffSchema = z.object({
  staffRole: z.enum(STAFF_ROLES).optional(),
  canGiveCredit: z.boolean().optional(),
  // true = they left today
  left: z.boolean().optional(),
});

// wallet numbers: '' from the form = take it off
const walletNumber = (digits: 11 | 12) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    .pipe(
      z
        .string()
        .regex(
          digits === 11 ? /^(01[3-9]\d{8})?$/ : /^(01[3-9]\d{9})?$/,
          digits === 11
            ? 'Enter an 11 digit number (01XXXXXXXXX)'
            : 'Rocket numbers have 12 digits',
        ),
    )
    .transform((v) => v || null)
    .optional();

// PATCH /settings. every field is optional so each settings tab sends only its own part
export const updateShopSchema = z.object({
  // profile
  name: z.string().trim().min(3, 'Enter the shop name').max(100).optional(),
  shopType: z.enum(SHOP_TYPES).optional(),
  areaId: z.coerce.number().int().positive().optional(),
  address: z.string().trim().min(5, 'Enter the address').max(255).optional(),
  phone: phoneSchema.optional(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid email')
    .max(120)
    .optional()
    .or(z.literal('').transform(() => null)),
  // credit defaults
  defaultCreditLimit: z.coerce.number().min(0, "Can't be negative").max(10000000).optional(),
  defaultDueDays: z.coerce.number().int().min(1, '1 to 90 days').max(90, '1 to 90 days').optional(),
  // payments
  acceptBkash: z.boolean().optional(),
  acceptNagad: z.boolean().optional(),
  acceptRocket: z.boolean().optional(),
  bkashNumber: walletNumber(11),
  nagadNumber: walletNumber(11),
  rocketNumber: walletNumber(12),
  // reminders & receipts
  remindersEnabled: z.boolean().optional(),
  reminderDaysBefore: z.coerce
    .number()
    .int()
    .min(1, '1 to 7 days')
    .max(7, '1 to 7 days')
    .optional(),
  overdueReminderDays: z.coerce
    .number()
    .int()
    .min(1, '1 to 60 days')
    .max(60, '1 to 60 days')
    .optional(),
  receiptNote: z
    .string()
    .trim()
    .max(160, 'Keep it under 160 characters')
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
});
export type UpdateShopInput = z.input<typeof updateShopSchema>;

// POST /settings/close: owner only, type the shop name to confirm
export const closeShopSchema = z.object({
  confirmName: z.string().trim().min(1, 'Type the shop name'),
  reason: z.string().trim().min(5, 'Say why (at least 5 characters)').max(255),
});

// POST /verification: the owner's application to get the shop verified
export const verificationRequestSchema = z
  .object({
    // business
    legalName: z.string().trim().min(3, 'Enter the name on your trade licence').max(120),
    businessType: z.enum(BUSINESS_TYPES),
    tradeLicenceNo: optionalText(30),
    licenceAuthority: optionalText(80),
    licenceExpiry: dateSchema.optional().or(z.literal('').transform(() => undefined)),
    tinNo: z
      .string()
      .trim()
      .regex(/^(\d{12})?$/, 'e-TIN is 12 digits')
      .optional()
      .transform((v) => v || undefined),
    establishedYear: z.coerce
      .number()
      .int()
      .min(1950, 'Enter a year after 1950')
      .max(new Date().getFullYear(), "Can't be in the future")
      .optional()
      .or(z.literal('').transform(() => undefined)),
    // owner identity
    ownerNameOnNid: z.string().trim().min(3, 'Enter your name exactly as on the NID').max(100),
    ownerNid: z
      .string()
      .trim()
      .regex(/^(\d{10}|\d{13}|\d{17})$/, 'NID must be 10, 13 or 17 digits'),
    ownerDob: dateSchema,
    ownerAddress: z.string().trim().min(5, 'Enter your present address').max(255),
    // location
    shopAddress: z.string().trim().min(5, 'Enter the shop address').max(255),
    areaId: z.coerce.number().int().positive('Pick an area'),
    landmark: optionalText(120),
    noteToAdmin: optionalText(500),
    declaration: z.literal(true, { error: 'Tick the box to confirm the details are true' }),
  })
  .refine((v) => !v.tradeLicenceNo || (!!v.licenceAuthority && !!v.licenceExpiry), {
    message: 'Add the issuing authority and expiry date for the licence',
    path: ['licenceAuthority'],
  })
  .refine((v) => !v.licenceExpiry || v.licenceExpiry > new Date().toISOString().slice(0, 10), {
    message: 'This licence has expired. Renew it first.',
    path: ['licenceExpiry'],
  })
  .refine(
    (v) => {
      // owner has to be 18+
      const d = new Date(v.ownerDob + 'T00:00:00');
      const adult = new Date();
      adult.setFullYear(adult.getFullYear() - 18);
      return d <= adult;
    },
    { message: 'The owner must be at least 18', path: ['ownerDob'] },
  );
export type VerificationRequestInput = z.input<typeof verificationRequestSchema>;

// PATCH /reminders/:reminderId
export const updateReminderSchema = z.object({
  status: z.enum(REMINDER_STATUSES).exclude(['queued']),
});

// shared filter for date ranges on list pages
export const dateRangeQuery = {
  from: dateSchema.optional(),
  to: dateSchema.optional(),
};
