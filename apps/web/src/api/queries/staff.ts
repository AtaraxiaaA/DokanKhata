// react-query hooks for the staff module
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, call } from '@/api/client';
import type { StaffRole } from '@dokankhata/shared';

export const staffKeys = {
  all: (shopId: number) => ['staff', shopId] as const,
};

export function useStaff(shopId: number) {
  return useQuery({
    queryKey: staffKeys.all(shopId),
    queryFn: () =>
      call(api.shops[':shopId'].staff.$get({ param: { shopId: String(shopId) } })),
  });
}

export function useAddStaff(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      phone: string;
      fullName: string;
      password?: string;
      staffRole: StaffRole;
      canGiveCredit: boolean;
    }) =>
      call(
        api.shops[':shopId'].staff.$post({
          param: { shopId: String(shopId) },
          json: body,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: staffKeys.all(shopId) }),
  });
}

export function useUpdateStaff(shopId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      ...body
    }: {
      userId: number;
      staffRole?: StaffRole;
      canGiveCredit?: boolean;
      left?: boolean;
    }) =>
      call(
        api.shops[':shopId'].staff[':userId'].$patch({
          param: { shopId: String(shopId), userId: String(userId) },
          json: body,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: staffKeys.all(shopId) }),
  });
}
