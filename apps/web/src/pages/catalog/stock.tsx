// Price list & stock page — editable table of this shop's products.
// Manager/owner only for edits. Low stock rows are highlighted.
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pencil,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { errorMessage } from '@/api/client';
import { useShopProductsFull, useUpdateShopProduct } from '@/api/queries/products';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { Pill } from '@/components/app/status-badge';
import { EmptyState, ErrorState } from '@/components/app/states';
import { useShop } from '@/lib/use-shop';
import { Skeleton } from '@/components/ui/skeleton';

type FullProduct = {
  shopProductId: number;
  productId: number;
  name: string;
  banglaName: string | null;
  brand: string;
  unit: string;
  category: string;
  sellPrice: number;
  stockQty: number;
  reorderLevel: number;
  trackStock: boolean;
  isActive: boolean;
  lowStock: boolean;
  updatedAt: string;
};

type EditState = {
  sellPrice: string;
  stockQty: string;
  reorderLevel: string;
  trackStock: boolean;
  isActive: boolean;
};

type SortKey = 'name' | 'category' | 'sellPrice' | 'stockQty';

export default function StockPage() {
  const shop = useShop();
  const products = useShopProductsFull(shop.shopId);
  const updateProduct = useUpdateShopProduct(shop.shopId);

  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editState, setEditState] = useState<EditState | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'name',
    dir: 'asc',
  });

  // start editing a row
  const startEdit = (p: FullProduct) => {
    setEditingId(p.shopProductId);
    setEditState({
      sellPrice: String(p.sellPrice),
      stockQty: String(p.stockQty),
      reorderLevel: String(p.reorderLevel),
      trackStock: p.trackStock,
      isActive: p.isActive,
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditState(null);
  };

  const saveEdit = async (p: FullProduct) => {
    if (!editState) return;
    const sellPrice = parseFloat(editState.sellPrice);
    if (!sellPrice || sellPrice <= 0) {
      toast.error('Enter a valid sell price');
      return;
    }
    try {
      await updateProduct.mutateAsync({
        shopProductId: p.shopProductId,
        sellPrice,
        stockQty: parseFloat(editState.stockQty) || 0,
        reorderLevel: parseFloat(editState.reorderLevel) || 0,
        trackStock: editState.trackStock,
        isActive: editState.isActive,
      });
      toast.success(`${p.name} updated`);
      cancelEdit();
    } catch (e) {
      toast.error('Could not update product', { description: errorMessage(e) });
    }
  };

  const toggleSort = (key: SortKey) => {
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    );
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = (products.data as FullProduct[] | undefined) ?? [];
    if (!showInactive) list = list.filter((p) => p.isActive);
    if (q)
      list = list.filter((p) =>
        [p.name, p.banglaName ?? '', p.brand, p.category].some((s) =>
          s.toLowerCase().includes(q),
        ),
      );
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sort.key === 'name') cmp = a.name.localeCompare(b.name);
      else if (sort.key === 'category') cmp = a.category.localeCompare(b.category);
      else if (sort.key === 'sellPrice') cmp = a.sellPrice - b.sellPrice;
      else if (sort.key === 'stockQty') cmp = a.stockQty - b.stockQty;
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [products.data, search, showInactive, sort]);

  const lowStockCount = useMemo(
    () => ((products.data as FullProduct[] | undefined) ?? []).filter((p) => p.isActive && p.lowStock).length,
    [products.data],
  );

  const SortIcon = ({ k }: { k: SortKey }) =>
    sort.key === k ? (
      sort.dir === 'asc' ? (
        <ChevronUp className="ml-1 inline size-3" />
      ) : (
        <ChevronDown className="ml-1 inline size-3" />
      )
    ) : null;

  return (
    <div>
      <PageHeader
        title="Price list & stock"
        description="Edit prices, stock levels and reorder thresholds. Only managers can save changes."
        actions={
          lowStockCount > 0 ? (
            <Pill t="red">
              <AlertTriangle className="size-3" />
              {lowStockCount} low stock
            </Pill>
          ) : undefined
        }
      />

      {/* toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products…"
            className="h-9 pl-9"
          />
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          <Switch checked={showInactive} onCheckedChange={setShowInactive} />
          Show inactive
        </label>
      </div>

      {/* table */}
      {products.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : products.isError ? (
        <ErrorState error={products.error} onRetry={() => products.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No products"
          description={
            showInactive
              ? 'No products match your search.'
              : 'No active products. Toggle "Show inactive" to see all.'
          }
        />
      ) : (
        <Card className="gap-0 p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead
                    className="cursor-pointer select-none"
                    onClick={() => toggleSort('name')}
                  >
                    Product <SortIcon k="name" />
                  </TableHead>
                  <TableHead
                    className="cursor-pointer select-none"
                    onClick={() => toggleSort('category')}
                  >
                    Category <SortIcon k="category" />
                  </TableHead>
                  <TableHead
                    className="cursor-pointer select-none text-right"
                    onClick={() => toggleSort('sellPrice')}
                  >
                    Price <SortIcon k="sellPrice" />
                  </TableHead>
                  <TableHead
                    className="cursor-pointer select-none text-right"
                    onClick={() => toggleSort('stockQty')}
                  >
                    Stock <SortIcon k="stockQty" />
                  </TableHead>
                  <TableHead className="text-right">Reorder at</TableHead>
                  <TableHead className="text-center">Track</TableHead>
                  <TableHead className="text-center">Active</TableHead>
                  {shop.isManager && <TableHead className="w-24" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => {
                  const isEditing = editingId === p.shopProductId;
                  return (
                    <TableRow
                      key={p.shopProductId}
                      className={
                        p.lowStock && p.isActive
                          ? 'bg-destructive/5 hover:bg-destructive/10'
                          : !p.isActive
                            ? 'opacity-50'
                            : ''
                      }
                    >
                      {/* name */}
                      <TableCell>
                        <p className="font-medium leading-tight">
                          {p.name}
                          {p.brand !== 'Loose' && (
                            <span className="ml-1 font-normal text-muted-foreground text-xs">
                              · {p.brand}
                            </span>
                          )}
                        </p>
                        {p.banglaName && (
                          <p className="font-bangla text-xs text-muted-foreground">
                            {p.banglaName}
                          </p>
                        )}
                      </TableCell>

                      {/* category */}
                      <TableCell className="text-sm text-muted-foreground">
                        {p.category}
                      </TableCell>

                      {/* sell price */}
                      <TableCell className="text-right">
                        {isEditing && editState ? (
                          <Input
                            type="number"
                            min={0}
                            step="0.5"
                            value={editState.sellPrice}
                            onChange={(e) =>
                              setEditState((s) => s && { ...s, sellPrice: e.target.value })
                            }
                            className="tabular h-8 w-24 text-right text-sm"
                          />
                        ) : (
                          <span className="tabular text-sm">
                            <Money value={p.sellPrice} />
                            <span className="text-xs text-muted-foreground">/{p.unit}</span>
                          </span>
                        )}
                      </TableCell>

                      {/* stock */}
                      <TableCell className="text-right">
                        {isEditing && editState ? (
                          <Input
                            type="number"
                            min={0}
                            value={editState.stockQty}
                            onChange={(e) =>
                              setEditState((s) => s && { ...s, stockQty: e.target.value })
                            }
                            className="tabular h-8 w-24 text-right text-sm"
                          />
                        ) : (
                          <span
                            className={`tabular text-sm ${p.lowStock && p.isActive ? 'font-semibold text-destructive' : ''}`}
                          >
                            {p.trackStock ? (
                              <>
                                {p.stockQty} {p.unit}
                                {p.lowStock && p.isActive && (
                                  <AlertTriangle className="ml-1 inline size-3" />
                                )}
                              </>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </span>
                        )}
                      </TableCell>

                      {/* reorder level */}
                      <TableCell className="text-right">
                        {isEditing && editState ? (
                          <Input
                            type="number"
                            min={0}
                            value={editState.reorderLevel}
                            onChange={(e) =>
                              setEditState((s) => s && { ...s, reorderLevel: e.target.value })
                            }
                            className="tabular h-8 w-24 text-right text-sm"
                          />
                        ) : (
                          <span className="tabular text-sm text-muted-foreground">
                            {p.trackStock ? p.reorderLevel : '—'}
                          </span>
                        )}
                      </TableCell>

                      {/* track stock */}
                      <TableCell className="text-center">
                        {isEditing && editState ? (
                          <Switch
                            checked={editState.trackStock}
                            onCheckedChange={(v) =>
                              setEditState((s) => s && { ...s, trackStock: v })
                            }
                          />
                        ) : (
                          <Badge variant={p.trackStock ? 'default' : 'secondary'} className="text-xs">
                            {p.trackStock ? 'Yes' : 'No'}
                          </Badge>
                        )}
                      </TableCell>

                      {/* active */}
                      <TableCell className="text-center">
                        {isEditing && editState ? (
                          <Switch
                            checked={editState.isActive}
                            onCheckedChange={(v) =>
                              setEditState((s) => s && { ...s, isActive: v })
                            }
                          />
                        ) : (
                          <Badge variant={p.isActive ? 'default' : 'secondary'} className="text-xs">
                            {p.isActive ? 'Active' : 'Off'}
                          </Badge>
                        )}
                      </TableCell>

                      {/* actions */}
                      {shop.isManager && (
                        <TableCell className="text-right">
                          {isEditing ? (
                            <div className="flex justify-end gap-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-8 text-muted-foreground"
                                onClick={cancelEdit}
                                disabled={updateProduct.isPending}
                              >
                                <X className="size-4" />
                              </Button>
                              <Button
                                size="icon"
                                className="size-8"
                                onClick={() => saveEdit(p)}
                                disabled={updateProduct.isPending}
                              >
                                {updateProduct.isPending ? (
                                  <Loader2 className="size-4 animate-spin" />
                                ) : (
                                  <Check className="size-4" />
                                )}
                              </Button>
                            </div>
                          ) : (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-8 text-muted-foreground"
                              onClick={() => startEdit(p)}
                            >
                              <Pencil className="size-4" />
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
    </div>
  );
}
