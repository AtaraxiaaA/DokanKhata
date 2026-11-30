// react-query hooks for the shop settings module (settings page + the shop dashboard)
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, call } from '@/api/client';

export const settingsKeys = {
  dashboard: (shopId: number) => ['settings', shopId, 'dashboard'] as const,
  shop: (shopId: number) => ['settings', shopId, 'shop'] as const,
};

// everything on the shop's home page in one request
export function useShopDashboard(shopId: number) {
  return useQuery({
    queryKey: settingsKeys.dashboard(shopId),
    queryFn: () =>
      call(api.shops[':shopId'].settings.dashboard.$get({ param: { shopId: String(shopId) } })),
  });
}

// the shop's profile and its default credit limit / due days
export function useShopSettings(shopId: number) {
  return useQuery({
    queryKey: settingsKeys.shop(shopId),
    queryFn: () =>
      call(api.shops[':shopId'].settings.$get({ param: { shopId: String(shopId) } })),
    staleTime: 5 * 60_000,
  });
}

// save changes to shop profile / credit defaults
export function useUpdateShopSettings(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      name?: string;
      shopType?: string;
      tradeLicenceNo?: string;
      areaId?: number;
      address?: string;
      phone?: string;
      defaultCreditLimit?: number;
      defaultDueDays?: number;
    }) =>
      call(
        api.shops[':shopId'].settings.$patch({
          param: { shopId: String(shopId) },
          json: body,
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: settingsKeys.shop(shopId) });
      qc.invalidateQueries({ queryKey: settingsKeys.dashboard(shopId) });
    },
  });
}
