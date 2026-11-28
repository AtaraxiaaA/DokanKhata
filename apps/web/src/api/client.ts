// typed API client. the types come from apps/api/src/app.ts, so if someone changes
// an endpoint the pages using it stop compiling instead of breaking at runtime
//
//   const data = await call(api.shops[':shopId'].customers.$get({ param: { shopId }, query: {} }));
import type { AppType } from '@dokankhata/api';
import { hc, type ClientResponse } from 'hono/client';
import { DEMO_MODE, demoFetch } from './demo';

// on the github pages demo there's no server, so calls are answered from the demo data (see demo.ts)
export const api = hc<AppType>('/', {
  init: { credentials: 'include' },
  ...(DEMO_MODE ? { fetch: demoFetch } : {}),
}).api;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRes = ClientResponse<any, any, any>;
type JsonOf<R> = R extends ClientResponse<infer T, infer _S, infer _F> ? T : never;
// whatever the endpoint returns, minus the { error } shape
type OkJson<R> = Exclude<JsonOf<R>, { error: unknown }>;

// wrap every api call in this. gives you the data, or throws ApiError with the server's message
export async function call<R extends AnyRes>(request: Promise<R>): Promise<OkJson<R>> {
  let res: R;
  try {
    res = await request;
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Is `npm run dev` running?');
  }
  if (res.ok) return (await res.json()) as OkJson<R>;
  let body: { error?: { code?: string; message?: string; details?: unknown } } | undefined;
  try {
    body = (await res.json()) as typeof body;
  } catch {
    /* not JSON */
  }
  throw new ApiError(
    res.status,
    body?.error?.code ?? 'HTTP',
    body?.error?.message ?? `Request failed (${res.status})`,
    body?.error?.details,
  );
}

export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : 'Something went wrong. Please try again.';
