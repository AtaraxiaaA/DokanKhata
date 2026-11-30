// react-query hooks for the shop reports (aging, top debtors, trend, festival...)
import { useQuery } from '@tanstack/react-query';
import { api, call } from '@/api/client';

export const reportKeys = {
  aging: (shopId: number) => ['reports', shopId, 'aging'] as const,
  topDebtors: (shopId: number, limit: number) =>
    ['reports', shopId, 'top-debtors', limit] as const,
  trend: (shopId: number, months: number) => ['reports', shopId, 'trend', months] as const,
  festival: (shopId: number) => ['reports', shopId, 'festival'] as const,
};

export function useAgingReport(shopId: number) {
  return useQuery({
    queryKey: reportKeys.aging(shopId),
    queryFn: () =>
      call(api.shops[':shopId'].reports.aging.$get({ param: { shopId: String(shopId) } })),
  });
}

export function useTopDebtors(shopId: number, limit = 10) {
  return useQuery({
    queryKey: reportKeys.topDebtors(shopId, limit),
    queryFn: () =>
      call(
        api.shops[':shopId'].reports['top-debtors'].$get({
          param: { shopId: String(shopId) },
          query: { limit: String(limit) },
        }),
      ),
  });
}

export function useTrend(shopId: number, months = 6) {
  return useQuery({
    queryKey: reportKeys.trend(shopId, months),
    queryFn: () =>
      call(
        api.shops[':shopId'].reports.trend.$get({
          param: { shopId: String(shopId) },
          query: { months: String(months) },
        }),
      ),
  });
}

export function useFestival(shopId: number) {
  return useQuery({
    queryKey: reportKeys.festival(shopId),
    queryFn: () =>
      call(api.shops[':shopId'].reports.festival.$get({ param: { shopId: String(shopId) } })),
  });
}