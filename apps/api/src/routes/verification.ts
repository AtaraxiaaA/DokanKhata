// shop verification from the shop's side, mounted at /api/shops/:shopId/verification
// the owner fills in the application, an admin approves or declines it (admin.ts).
// the rules (owner only, shop must be pending, one open request, licence needed) are
// in trg_shop_verifications_bi/bu, so here we mostly just pass things through
import { Hono } from 'hono';
import { verificationRequestSchema } from '@dokankhata/shared';
import { requireOwner } from '../auth/guards';
import { execute, query, queryOne, withConn } from '../db';
import { AppError } from '../errors';
import type { AppEnv } from '../lib/env-types';
import { getPlatformSettings } from '../lib/platform';
import { validate } from '../lib/validate';

export interface VerificationRow {
  verificationId: number;
  legalName: string;
  businessType: string;
  tradeLicenceNo: string | null;
  licenceAuthority: string | null;
  licenceExpiry: string | null;
  tinNo: string | null;
  establishedYear: number | null;
  ownerNameOnNid: string;
  ownerNid: string;
  ownerDob: string;
  ownerAddress: string;
  shopAddress: string;
  areaId: number;
  areaName: string;
  thana: string;
  district: string;
  landmark: string | null;
  noteToAdmin: string | null;
  status: 'submitted' | 'approved' | 'rejected' | 'withdrawn';
  submittedAt: string;
  submittedByName: string;
  reviewedAt: string | null;
  reviewedByName: string | null;
  reviewNote: string | null;
  flaggedSections: string | null;
}

// used here and by the admin side
export const sqlVerificationSelect = `
  SELECT v.verification_id, v.legal_name, v.business_type, v.trade_licence_no, v.licence_authority,
         v.licence_expiry, v.tin_no, v.established_year, v.owner_name_on_nid, v.owner_nid, v.owner_dob,
         v.owner_address, v.shop_address, v.area_id, a.name AS area_name, a.thana, a.district, v.landmark,
         v.note_to_admin, v.status, v.submitted_at, su.full_name AS submitted_by_name, v.reviewed_at,
         ru.full_name AS reviewed_by_name, v.review_note, v.flagged_sections
    FROM shop_verifications v
    JOIN areas a ON a.area_id = v.area_id
    JOIN users su ON su.user_id = v.submitted_by
    LEFT JOIN users ru ON ru.user_id = v.reviewed_by`;

export const verificationRoutes = new Hono<AppEnv>()
  // GET / - where the shop is with verification, every request it sent, and what
  // to prefill the form with (the last request, or the shop's own profile)
  .get('/', async (c) => {
    const shopId = c.get('shop').shopId;
    const [shop, history, platform] = await Promise.all([
      queryOne<{
        name: string;
        status: 'pending' | 'active' | 'suspended' | 'closed';
        statusNote: string | null;
        verifiedAt: string | null;
        verifiedByName: string | null;
        tradeLicenceNo: string | null;
        address: string;
        areaId: number;
        ownerName: string;
        createdAt: string;
      }>(
        `SELECT s.name, s.status, s.status_note, s.verified_at, vu.full_name AS verified_by_name,
                s.trade_licence_no, s.address, s.area_id, u.full_name AS owner_name, s.created_at
           FROM shops s
           JOIN users u ON u.user_id = s.owner_user_id
           LEFT JOIN users vu ON vu.user_id = s.verified_by
          WHERE s.shop_id = ?`,
        [shopId],
      ),
      query<VerificationRow>(
        `${sqlVerificationSelect}
          WHERE v.shop_id = ?
          ORDER BY v.submitted_at DESC, v.verification_id DESC`,
        [shopId],
      ),
      getPlatformSettings(),
    ]);
    return c.json({
      shop: shop!,
      latest: history[0] ?? null,
      history,
      rules: {
        requireTradeLicence: platform.requireTradeLicence,
        slaHours: platform.verificationSlaHours,
        supportPhone: platform.supportPhone,
        supportEmail: platform.supportEmail,
      },
    });
  })

  // POST / - send the application (owner only)
  .post('/', requireOwner, validate('json', verificationRequestSchema), async (c) => {
    const b = c.req.valid('json');
    const shopId = c.get('shop').shopId;
    const user = c.get('user');
    const area = await queryOne<{ areaId: number }>('SELECT area_id FROM areas WHERE area_id = ?', [
      b.areaId,
    ]);
    if (!area) throw new AppError(422, 'BAD_REFERENCE', 'Pick an area from the list');
    const r = await withConn(user.fullName, (conn) =>
      execute(
        `INSERT INTO shop_verifications
           (shop_id, submitted_by, legal_name, business_type, trade_licence_no, licence_authority,
            licence_expiry, tin_no, established_year, owner_name_on_nid, owner_nid, owner_dob,
            owner_address, shop_address, area_id, landmark, note_to_admin)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          shopId,
          user.userId,
          b.legalName,
          b.businessType,
          b.tradeLicenceNo ?? null,
          b.tradeLicenceNo ? (b.licenceAuthority ?? null) : null,
          b.tradeLicenceNo ? (b.licenceExpiry ?? null) : null,
          b.tinNo ?? null,
          b.establishedYear ?? null,
          b.ownerNameOnNid,
          b.ownerNid,
          b.ownerDob,
          b.ownerAddress,
          b.shopAddress,
          b.areaId,
          b.landmark ?? null,
          b.noteToAdmin ?? null,
        ],
        conn,
      ),
    );
    return c.json({ verificationId: r.insertId }, 201);
  })

  // POST /withdraw - take back the request that's waiting (to fix something before review)
  .post('/withdraw', requireOwner, async (c) => {
    const r = await withConn(c.get('user').fullName, (conn) =>
      execute(
        `UPDATE shop_verifications SET status = 'withdrawn'
          WHERE shop_id = ? AND status = 'submitted'`,
        [c.get('shop').shopId],
        conn,
      ),
    );
    if (!r.affectedRows)
      throw new AppError(422, 'BUSINESS_RULE', 'There is no request waiting for review');
    return c.json({ ok: true });
  });
