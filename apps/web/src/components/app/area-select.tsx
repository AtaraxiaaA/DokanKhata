// area dropdown grouped by district, the same one the register page uses
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAreas } from '@/api/queries/meta';

export function AreaSelect({
  value,
  onChange,
  disabled,
  invalid,
  id,
}: {
  value: string;
  onChange: (areaId: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
}) {
  const areas = useAreas();
  if (areas.isPending) return <Skeleton className="h-9 w-full" />;

  const groups = new Map<string, { areaId: number; name: string; thana: string }[]>();
  for (const a of areas.data ?? []) {
    const key = `${a.district}, ${a.division}`;
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }

  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className="w-full" aria-invalid={invalid}>
        <SelectValue placeholder="Pick area" />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {[...groups.entries()].map(([group, list]) => (
          <div key={group}>
            <p className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{group}</p>
            {list.map((a) => (
              <SelectItem key={a.areaId} value={String(a.areaId)}>
                {a.name} <span className="text-xs text-muted-foreground">· {a.thana}</span>
              </SelectItem>
            ))}
          </div>
        ))}
      </SelectContent>
    </Select>
  );
}
