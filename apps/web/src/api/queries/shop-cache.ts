// after anything that moves money (a sale, a payment, a limit change) lots of pages are stale:
// balances, the ledger, the dashboard, the histories. all our shop query keys look like
// [module, shopId, ...], so this refreshes everything for that shop in one go
import type { QueryClient } from '@tanstack/react-query';

export function refreshShop(qc: QueryClient, shopId: number) {
  return qc.invalidateQueries({ predicate: (q) => q.queryKey[1] === shopId });
}
