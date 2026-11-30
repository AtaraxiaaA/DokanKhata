// react-query hooks for the shop settings module (settings page + the shop dashboard)
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UpdateShopInput } from '@dokankhata/shared';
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
    queryFn: () => call(api.shops[':shopId'].settings.$get({ param: { shopId: String(shopId) } })),
    staleTime: 5 * 60_000,
  });
}

// save any part of the settings (each tab sends only its own fields)
export function useUpdateShopSettings(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateShopInput) =>
      call(
        api.shops[':shopId'].settings.$patch({
          param: { shopId: String(shopId) },
          json: body,
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: settingsKeys.shop(shopId) });
      qc.invalidateQueries({ queryKey: settingsKeys.dashboard(shopId) });
      // the shop name shows in the sidebar, which comes from the session
      qc.invalidateQueries({ queryKey: ['me'] });
    },
  });
}

// owner closes the shop for good
export function useCloseShop(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (json: { confirmName: string; reason: string }) =>
      call(api.shops[':shopId'].settings.close.$post({ param: { shopId: String(shopId) }, json })),
    onSuccess: () => qc.invalidateQueries(),
  });
}
