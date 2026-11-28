// demo mode, only for the github pages build (VITE_DEMO_MODE=true).
// there's no server on github pages, so instead of calling the API we answer from the
// snapshot files in public/demo/ (made in CI by scripts/snapshot-api.ts from the real API).
// reads show the sample data, anything that saves gets a friendly "nothing is saved" error.
// locally this file does nothing and the app talks to the real API.

export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

export const DEMO_ROLES = [
  { role: 'owner', label: 'Shop owner', who: 'Rahim Uddin · Rahim General Store' },
  { role: 'manager', label: 'Manager', who: 'Jamal Hossain · Rahim General Store' },
  { role: 'customer', label: 'Customer', who: 'Fahim Sikder · buys at 2 shops' },
  { role: 'admin', label: 'Platform admin', who: 'Tanvir Ahmed · DokanKhata team' },
] as const;
export type DemoRole = (typeof DEMO_ROLES)[number]['role'];

const ROLE_KEY = 'dk_demo_role';
const SAVE_MESSAGE =
  'This is the demo on GitHub Pages, so nothing is saved. Run DokanKhata on your own computer to try it for real.';

export function getDemoRole(): DemoRole | null {
  try {
    return (localStorage.getItem(ROLE_KEY) as DemoRole | null) ?? null;
  } catch {
    return null;
  }
}

export function setDemoRole(role: DemoRole | null) {
  try {
    if (role) localStorage.setItem(ROLE_KEY, role);
    else localStorage.removeItem(ROLE_KEY);
  } catch {
    /* storage blocked, the demo just won't remember the role */
  }
}

// has to match demoKey() in scripts/snapshot-api.ts
export function demoKey(path: string, query: Record<string, string> = {}) {
  const q = new URLSearchParams(
    Object.entries(query)
      .filter(([, v]) => v !== undefined && v !== '' && v !== 'undefined')
      .sort(([a], [b]) => a.localeCompare(b)),
  ).toString();
  return q ? `${path}?${q}` : path;
}

type Snapshot = Record<string, { status: number; body: unknown }>;
const loaded = new Map<DemoRole, Promise<Snapshot>>();

function snapshotFor(role: DemoRole) {
  if (!loaded.has(role)) {
    loaded.set(
      role,
      fetch(`${import.meta.env.BASE_URL}demo/${role}.json`).then((r) => (r.ok ? r.json() : {})),
    );
  }
  return loaded.get(role)!;
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// used as the `fetch` of the typed API client in demo mode
export async function demoFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const req = input instanceof Request ? input : null;
  const url = new URL(req ? req.url : String(input), window.location.origin);
  const method = (init?.method ?? req?.method ?? 'GET').toUpperCase();

  if (method !== 'GET') return json({ error: { code: 'DEMO', message: SAVE_MESSAGE } }, 403);

  // /meta/* (areas, categories) is public, so it works before picking a role too
  // (the register page needs the area list). every snapshot has it, use the owner's
  const isPublic = url.pathname.startsWith('/api/meta/');
  const role = getDemoRole() ?? (isPublic ? 'owner' : null);
  if (!role)
    return json({ error: { code: 'UNAUTHORIZED', message: 'Pick a demo role first' } }, 401);

  const data = await snapshotFor(role);
  const query = Object.fromEntries(url.searchParams.entries());
  // exact match first, then the same page without its filters
  const hit = data[demoKey(url.pathname, query)] ?? data[url.pathname];
  if (!hit)
    return json({ error: { code: 'DEMO', message: 'There is no demo data for this yet.' } }, 404);
  return json(hit.body, hit.status);
}
