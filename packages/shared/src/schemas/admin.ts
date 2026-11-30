import { z } from 'zod';
import {
  ADMIN_ROLES,
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_TONES,
  VERIFICATION_SECTIONS,
} from '../enums';
import { optionalText, phoneSchema } from './common';

// PATCH /admin/shops/:shopId/status. approving happens through a verification review now
export const shopStatusSchema = z
  .object({
    action: z.enum(['suspend', 'reactivate', 'close']),
    note: optionalText(255),
  })
  .refine((v) => v.action === 'reactivate' || (v.note?.length ?? 0) >= 5, {
    message: 'Give a reason (the shop owner will see it)',
    path: ['note'],
  });
export type ShopStatusInput = z.input<typeof shopStatusSchema>;

// POST /admin/verifications/:verificationId/review
export const reviewVerificationSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    note: optionalText(1000),
    flaggedSections: z.array(z.enum(VERIFICATION_SECTIONS)).default([]),
  })
  .refine((v) => v.decision === 'approve' || (v.note?.length ?? 0) >= 10, {
    message: 'Tell the shop what to fix (at least 10 characters)',
    path: ['note'],
  });
export type ReviewVerificationInput = z.input<typeof reviewVerificationSchema>;

// PATCH /admin/users/:userId
export const updateUserStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
});

// POST /admin/admins: a brand new admin login
export const newAdminSchema = z.object({
  fullName: z.string().trim().min(3, 'Enter their full name').max(100),
  phone: phoneSchema,
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(120),
  adminRole: z.enum(ADMIN_ROLES),
  jobTitle: optionalText(60),
  // left empty = we make a temporary one and show it once
  password: z
    .string()
    .max(72)
    .optional()
    .refine((v) => !v || v.length >= 8, 'Use at least 8 characters'),
});
export type NewAdminInput = z.input<typeof newAdminSchema>;

// PATCH /admin/admins/:userId
export const updateAdminSchema = z.object({
  adminRole: z.enum(ADMIN_ROLES).optional(),
  jobTitle: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
});

// PATCH /admin/settings: { key: value } for the ones that changed
export const platformSettingsSchema = z.record(
  z.string().regex(/^[a-z_]{3,50}$/),
  z.string().trim().max(500),
);

// POST /admin/announcements and PATCH /admin/announcements/:id
export const announcementSchema = z
  .object({
    title: z.string().trim().min(3, 'Add a short title').max(120),
    body: z.string().trim().min(5, 'Write the message').max(1000),
    audience: z.enum(ANNOUNCEMENT_AUDIENCES).default('everyone'),
    tone: z.enum(ANNOUNCEMENT_TONES).default('info'),
    // 'YYYY-MM-DDTHH:mm' from a datetime-local input, empty = now / no end
    startsAt: z
      .string()
      .optional()
      .transform((v) => v || undefined),
    endsAt: z
      .string()
      .optional()
      .transform((v) => v || undefined),
  })
  .refine((v) => !v.endsAt || !v.startsAt || v.endsAt > v.startsAt, {
    message: 'The end has to be after the start',
    path: ['endsAt'],
  });
export type AnnouncementInput = z.input<typeof announcementSchema>;

export const announcementActiveSchema = z.object({ isActive: z.boolean() });
