// react-query hooks for the admin pages
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminRole,
  AnnouncementInput,
  NewAdminInput,
  ReviewVerificationInput,
  ShopStatusInput,
  VerificationStatus,
} from '@dokankhata/shared';
import { api, call } from '@/api/client';

export const adminKeys = {
  all: ['admin'] as const,
  overview: ['admin', 'overview'] as const,
  shops: (status?: string, q?: string) => ['admin', 'shops', status ?? 'all', q ?? ''] as const,
  users: (f: Record<string, string | undefined>) => ['admin', 'users', f] as const,
  audit: (f: Record<string, string | undefined>) => ['admin', 'audit', f] as const,
  areaRisk: (level: string) => ['admin', 'area-risk', level] as const,
  exposure: (minShops: number) => ['admin', 'exposure', minShops] as const,
};

export function useAdminOverview() {
  return useQuery({ queryKey: adminKeys.overview, queryFn: () => call(api.admin.overview.$get()) });
}

export function useAdminShops(status?: 'pending' | 'active' | 'suspended' | 'closed', q?: string) {
  return useQuery({
    queryKey: adminKeys.shops(status, q),
    queryFn: () => call(api.admin.shops.$get({ query: { status, q: q || undefined } })),
    placeholderData: keepPreviousData,
  });
}

// suspend / reactivate / close (approving goes through a verification review)
export function useShopStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { shopId: number } & ShopStatusInput) =>
      call(
        api.admin.shops[':shopId'].status.$patch({
          param: { shopId: String(v.shopId) },
          json: { action: v.action, note: v.note },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

export function useAdminShop(shopId: number) {
  return useQuery({
    queryKey: ['admin', 'shop', shopId],
    queryFn: () => call(api.admin.shops[':shopId'].$get({ param: { shopId: String(shopId) } })),
  });
}

// ---- verification queue

export function useVerifications(status?: VerificationStatus, q?: string) {
  return useQuery({
    queryKey: ['admin', 'verifications', status ?? 'all', q ?? ''],
    queryFn: () => call(api.admin.verifications.$get({ query: { status, q: q || undefined } })),
    placeholderData: keepPreviousData,
  });
}

export function useVerification(verificationId: number) {
  return useQuery({
    queryKey: ['admin', 'verification', verificationId],
    queryFn: () =>
      call(
        api.admin.verifications[':verificationId'].$get({
          param: { verificationId: String(verificationId) },
        }),
      ),
  });
}

export function useReviewVerification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { verificationId: number } & ReviewVerificationInput) =>
      call(
        api.admin.verifications[':verificationId'].review.$post({
          param: { verificationId: String(v.verificationId) },
          json: { decision: v.decision, note: v.note, flaggedSections: v.flaggedSections },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

// the bell in the top bar. polls so new requests "pop up" without a reload
export function useAdminNotifications() {
  return useQuery({
    queryKey: ['admin', 'notifications'],
    queryFn: () => call(api.admin.notifications.$get()),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}

export function useAdminUsers(f: {
  role?: 'owner' | 'staff' | 'customer' | 'admin';
  status?: 'active' | 'suspended';
  q?: string;
  offset?: number;
}) {
  const query = {
    role: f.role,
    status: f.status,
    q: f.q || undefined,
    limit: '50',
    offset: String(f.offset ?? 0),
  };
  return useQuery({
    queryKey: adminKeys.users(query),
    queryFn: () => call(api.admin.users.$get({ query })),
    placeholderData: keepPreviousData,
  });
}

export function useSetUserStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { userId: number; status: 'active' | 'suspended' }) =>
      call(
        api.admin.users[':userId'].$patch({
          param: { userId: String(v.userId) },
          json: { status: v.status },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

export function useAdminUser(userId: number | null) {
  return useQuery({
    queryKey: ['admin', 'user', userId],
    queryFn: () => call(api.admin.users[':userId'].$get({ param: { userId: String(userId) } })),
    enabled: userId !== null,
  });
}

export function useResetPassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: number) =>
      call(
        api.admin.users[':userId']['reset-password'].$post({ param: { userId: String(userId) } }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

export function useLogoutUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: number) =>
      call(api.admin.users[':userId'].logout.$post({ param: { userId: String(userId) } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

// ---- admin team

export function useAdmins() {
  return useQuery({ queryKey: ['admin', 'admins'], queryFn: () => call(api.admin.admins.$get()) });
}

export function useAddAdmin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: NewAdminInput) => call(api.admin.admins.$post({ json })),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

export function useUpdateAdmin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { userId: number; adminRole?: AdminRole; jobTitle?: string }) =>
      call(
        api.admin.admins[':userId'].$patch({
          param: { userId: String(v.userId) },
          json: { adminRole: v.adminRole, jobTitle: v.jobTitle },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

// ---- security

export function useLoginEvents(f: {
  success?: '0' | '1';
  role?: 'owner' | 'staff' | 'customer' | 'admin';
  q?: string;
  offset?: number;
}) {
  const query = {
    success: f.success,
    role: f.role,
    q: f.q || undefined,
    limit: '50',
    offset: String(f.offset ?? 0),
  };
  return useQuery({
    queryKey: ['admin', 'logins', query],
    queryFn: () => call(api.admin.logins.$get({ query })),
    placeholderData: keepPreviousData,
  });
}

export function useActiveSessions(q?: string) {
  return useQuery({
    queryKey: ['admin', 'sessions', q ?? ''],
    queryFn: () => call(api.admin.sessions.$get({ query: { q: q || undefined } })),
    placeholderData: keepPreviousData,
  });
}

export function useEndSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) =>
      call(api.admin.sessions[':sessionId'].$delete({ param: { sessionId } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

// ---- platform settings + announcements

export function usePlatformSettings() {
  return useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => call(api.admin.settings.$get()),
  });
}

export function useSavePlatformSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: Record<string, string>) => call(api.admin.settings.$patch({ json })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: adminKeys.all });
      qc.invalidateQueries({ queryKey: ['meta', 'platform'] });
    },
  });
}

export function useAdminAnnouncements() {
  return useQuery({
    queryKey: ['admin', 'announcements'],
    queryFn: () => call(api.admin.announcements.$get()),
  });
}

export function useSaveAnnouncement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...json }: AnnouncementInput & { id?: number }) => {
      if (id)
        await call(
          api.admin.announcements[':announcementId'].$patch({
            param: { announcementId: String(id) },
            json,
          }),
        );
      else await call(api.admin.announcements.$post({ json }));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: adminKeys.all });
      qc.invalidateQueries({ queryKey: ['account', 'announcements'] });
    },
  });
}

export function useToggleAnnouncement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: number; isActive: boolean }) =>
      call(
        api.admin.announcements[':announcementId'].active.$patch({
          param: { announcementId: String(v.id) },
          json: { isActive: v.isActive },
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: adminKeys.all });
      qc.invalidateQueries({ queryKey: ['account', 'announcements'] });
    },
  });
}

export function useAuditLog(f: { table?: string; from?: string; to?: string; offset?: number }) {
  const query = {
    table: f.table || undefined,
    from: f.from || undefined,
    to: f.to || undefined,
    limit: '50',
    offset: String(f.offset ?? 0),
  };
  return useQuery({
    queryKey: adminKeys.audit(query),
    queryFn: () => call(api.admin['audit-log'].$get({ query })),
    placeholderData: keepPreviousData,
  });
}

export function useAreaRisk(level: 'area' | 'thana' | 'district') {
  return useQuery({
    queryKey: adminKeys.areaRisk(level),
    queryFn: () => call(api.admin.reports['area-risk'].$get({ query: { level } })),
    placeholderData: keepPreviousData,
  });
}

export function useExposure(minShops: number) {
  return useQuery({
    queryKey: adminKeys.exposure(minShops),
    queryFn: () => call(api.admin.reports.exposure.$get({ query: { minShops: String(minShops) } })),
    placeholderData: keepPreviousData,
  });
}
