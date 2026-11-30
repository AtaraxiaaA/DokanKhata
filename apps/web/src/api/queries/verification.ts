// react-query hooks for the shop's verification tab
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { VerificationRequestInput } from '@dokankhata/shared';
import { api, call } from '@/api/client';

export const verificationKeys = {
  shop: (shopId: number) => ['verification', shopId] as const,
};

export function useShopVerification(shopId: number) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: verificationKeys.shop(shopId),
    queryFn: async () => {
      const data = await call(
        api.shops[':shopId'].verification.$get({ param: { shopId: String(shopId) } }),
      );
      // once an admin approves, the shop status in the session is out of date
      const me = qc.getQueryData<{ shops: { shopId: number; shopStatus: string }[] }>(['me']);
      const inSession = me?.shops.find((s) => s.shopId === shopId)?.shopStatus;
      if (inSession && inSession !== data.shop.status) qc.invalidateQueries({ queryKey: ['me'] });
      return data;
    },
    // while a request waits for review, check now and then so the result shows up by itself
    refetchInterval: (q) => (q.state.data?.latest?.status === 'submitted' ? 30_000 : false),
  });
}

export function useSubmitVerification(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: VerificationRequestInput) =>
      call(
        api.shops[':shopId'].verification.$post({
          param: { shopId: String(shopId) },
          json,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: verificationKeys.shop(shopId) }),
  });
}

export function useWithdrawVerification(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      call(api.shops[':shopId'].verification.withdraw.$post({ param: { shopId: String(shopId) } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: verificationKeys.shop(shopId) }),
  });
}
