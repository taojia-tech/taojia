// Minimal fetch router and JSON helpers. No framework: the Worker runs one
// fetch handler plus three Durable Objects, so a ~60-line matcher is enough.
import type { Env } from "../env";
import { ApiError, notFound } from "./errors";

export interface RouteContext {
  request: Request;
  env: Env;
  ctx: ExecutionContext;
  url: URL;
  params: Record<string, string>;
}

export type Handler = (context: RouteContext) => Response | Promise<Response>;

export interface Route {
  method: string;
  segments: string[];
  handler: Handler;
}

export function route(method: string, path: string, handler: Handler): Route {
  return { method: method.toUpperCase(), segments: split(path), handler };
}

function split(path: string): string[] {
  return path.split("/").filter((part) => part.length > 0);
}

function match(routeSegments: string[], pathSegments: string[]): Record<string, string> | null {
  if (routeSegments.length !== pathSegments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < routeSegments.length; i += 1) {
    const expected = routeSegments[i]!;
    const actual = pathSegments[i]!;
    if (expected.startsWith(":")) {
      params[expected.slice(1)] = decodeURIComponent(actual);
      continue;
    }
    if (expected !== actual) return null;
  }
  return params;
}

export function createRouter(routes: Route[]): (context: RouteContext) => Promise<Response> {
  return async (context: RouteContext): Promise<Response> => {
    const pathSegments = split(context.url.pathname);
    let methodMismatch = false;
    for (const candidate of routes) {
      const params = match(candidate.segments, pathSegments);
      if (!params) continue;
      if (candidate.method !== context.request.method.toUpperCase()) {
        methodMismatch = true;
        continue;
      }
      return candidate.handler({ ...context, params });
    }
    if (methodMismatch) throw new ApiError(405, "MethodNotAllowed", "method not allowed for this path");
    throw notFound("NoRoute", `no route for ${context.request.method} ${context.url.pathname}`);
  };
}

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  for (const [key, value] of Object.entries(JSON_HEADERS)) headers.set(key, value);
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function ok(data: unknown): Response {
  return json({ ok: true, ...(data as Record<string, unknown>) });
}

export function errorResponse(error: ApiError): Response {
  return json({ ok: false, error: { code: error.code, message: error.message } }, { status: error.status });
}

export function redirect(location: string, status = 302): Response {
  return new Response(null, { status, headers: { location } });
}

/** Compose multiple Response headers (used by SSE + cookies). */
export function withHeaders(response: Response, extra: Record<string, string>): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
