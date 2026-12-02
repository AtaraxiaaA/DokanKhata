// react-query hooks for monthly statements
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, call } from '@/api/client';

export const statementKeys = {
  all: (shopId: number) => ['statements', shopId] as const,
  months: (shopId: number) => ['statements', shopId, 'months'] as const,
  list: (shopId: number, month: string | undefined) =>
    ['statements', shopId, 'list', month] as const,
};

// months that already have statements, newest first
export function useStatementMonths(shopId: number) {
  return useQuery({
    queryKey: statementKeys.months(shopId),
    queryFn: () =>
      call(api.shops[':shopId'].statements.months.$get({ param: { shopId: String(shopId) } })),
  });
}

// month looks like '2026-10-01'. Waits until a month is picked.
export function useStatements(shopId: number, month: string | undefined) {
  return useQuery({
    queryKey: statementKeys.list(shopId, month),
    queryFn: () =>
      call(
        api.shops[':shopId'].statements.$get({
          param: { shopId: String(shopId) },
          query: { month },
        }),
      ),
    enabled: month != null,
  });
}

// owner / manager only. Safe to run again for the same month.
export function useGenerateStatements(shopId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (month: string) =>
      call(
        api.shops[':shopId'].statements.generate.$post({
          param: { shopId: String(shopId) },
          json: { month },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: statementKeys.all(shopId) }),
  });
}