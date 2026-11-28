// react-query hooks for the shop settings module (settings page + the shop dashboard)
import { useQuery } from '@tanstack/react-query';
import { api, call } from '@/api/client';

export const settingsKeys = {
  dashboard: (shopId: number) => ['settings', shopId, 'dashboard'] as const,
};

// everything on the shop's home page in one request
export function useShopDashboard(shopId: number) {
  return useQuery({
    queryKey: settingsKeys.dashboard(shopId),
    queryFn: () =>
      call(api.shops[':shopId'].settings.dashboard.$get({ param: { shopId: String(shopId) } })),
  });
}
