import { z } from 'zod';
import { dateSchema, idParam, moneySchema, optionalText } from './common';

// POST /portal/pay (prototype, no real gateway)
export const portalPaySchema = z.object({
  shopCustomerId: idParam,
  amount: moneySchema,
  method: z.enum(['bkash', 'nagad', 'rocket']),
});
export type PortalPayInput = z.input<typeof portalPaySchema>;

// POST /portal/promises: "I'll pay this much by this date"
export const customerPromiseSchema = z.object({
  shopCustomerId: idParam,
  promisedAmount: moneySchema,
  promisedDate: dateSchema,
});
export type CustomerPromiseInput = z.input<typeof customerPromiseSchema>;

// PATCH /portal/profile: where I live and my NID. the name stays what the shops know me by
export const customerProfileSchema = z.object({
  address: optionalText(255),
  areaId: z.coerce.number().int().positive().optional(),
  nid: z
    .string()
    .trim()
    .regex(/^(\d{10}|\d{13}|\d{17})?$/, 'NID must be 10, 13 or 17 digits')
    .optional()
    .transform((v) => v || undefined),
});
export type CustomerProfileInput = z.input<typeof customerProfileSchema>;
