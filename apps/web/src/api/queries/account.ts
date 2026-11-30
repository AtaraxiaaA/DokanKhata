// react-query hooks for "my account" (every role) and the announcement banner
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChangePasswordInput, UpdateProfileInput } from '@dokankhata/shared';
import { api, call } from '@/api/client';

export const accountKeys = {
  account: ['account'] as const,
  announcements: ['account', 'announcements'] as const,
};

export function useAccount() {
  return useQuery({ queryKey: accountKeys.account, queryFn: () => call(api.account.$get()) });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: UpdateProfileInput) => call(api.account.$patch({ json })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: accountKeys.account });
      qc.invalidateQueries({ queryKey: ['me'] });
    },
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: ChangePasswordInput) => call(api.account.password.$post({ json })),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.account }),
  });
}

export function useRevokeSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) =>
      call(api.account.sessions[':sessionId'].$delete({ param: { sessionId } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.account }),
  });
}

export function useRevokeOtherSessions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call(api.account.sessions['revoke-others'].$post()),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.account }),
  });
}

// notices from the DokanKhata team for this kind of account
export function useAnnouncements(enabled = true) {
  return useQuery({
    queryKey: accountKeys.announcements,
    queryFn: () => call(api.account.announcements.$get()),
    staleTime: 5 * 60_000,
    enabled,
  });
}
