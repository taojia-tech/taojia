// Taojia Cloudflare Worker entry point (Plan section 8).
//
// Responsibilities: HTTP API routing, SIWE auth, edge geo-block, D1 access, and the
// two cron handlers. Durable Objects are exported alongside; the platform never holds
// user keys and never pays gas.
import { CHAIN_ID, GEO_BLOCKED, TOKENS } from "./config";
import type { Env } from "./env";
import { ApiError, forbidden, serverError } from "./lib/errors";
import { geoDecision } from "./lib/geo";
import { createRouter, errorResponse, json, route, withHeaders, type Route } from "./lib/http";
import { authRoutes } from "./routes/auth";
import { tokenRoutes } from "./routes/tokens";
import { mandateRoutes } from "./routes/mandates";
import { negotiationRoutes } from "./routes/negotiations";
import { dealRoutes } from "./routes/deals";
import { historyRoutes } from "./routes/history";
import { houseRoutes } from "./routes/house";
import { premiumRoutes } from "./routes/premium";
import { runPriceCron } from "./cron/price";
import { runIndexerCron } from "./cron/indexer";
import { MandateBook } from "./do/mandate-book";
import { Negotiation } from "./do/negotiation";
import { House } from "./do/house";
import { Scheduler } from "./do/scheduler";

export { MandateBook, Negotiation, House, Scheduler };

export const CRON_PRICE = "* * * * *";
export const CRON_INDEXER = "*/5 * * * *";

const routes: Route[] = [
  route("GET", "/health", () => json({ ok: true, service: "taojia-worker" })),
  ...authRoutes,
  ...tokenRoutes,
  ...mandateRoutes,
  ...negotiationRoutes,
  ...dealRoutes,
  ...historyRoutes,
  ...houseRoutes,
  ...premiumRoutes,
];

const router = createRouter(routes);

function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  const stripScheme = (value: string): string => value.replace(/^https?:\/\//i, "").replace(/\/$/, "").toLowerCase();
  const configured = env.SIWE_DOMAIN;
  if (!configured) return env.ENVIRONMENT === "production" ? null : origin;
  return stripScheme(origin) === stripScheme(configured) ? origin : null;
}

function withCors(request: Request, env: Env, response: Response): Response {
  const origin = allowedOrigin(request, env);
  if (!origin) return response;
  return withHeaders(response, {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    vary: "Origin",
  });
}

/** Arm the self-rescheduling scheduler DO on first traffic (idempotent). */
async function ensureScheduler(env: Env): Promise<void> {
  const stub = env.SCHEDULER.get(env.SCHEDULER.idFromName("singleton"));
  await stub.fetch("https://scheduler/ensure");
}

async function handleFetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  try {
    if (request.method === "OPTIONS") {
      return withCors(request, env, new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
          "access-control-allow-headers": "content-type",
          "access-control-max-age": "86400",
        },
      }));
    }

    // A bundle built for one chain must never run with another chain's settings.
    if (env.CHAIN_ID && (Number(env.CHAIN_ID) !== CHAIN_ID || (env.ENVIRONMENT === "production" && /^0x0{40}$/.test(env.SETTLEMENT_ADDRESS)))) {
      throw serverError("ConfigMismatch", "chain configuration of this deployment is incomplete or inconsistent");
    }

    // Geo-block runs before any other logic (Plan section 8).
    // Testnet-only escape hatch: GEOFENCE_DISABLED="true" skips the check (no real assets).
    if (env.GEOFENCE_DISABLED !== "true") {
      const allowUnknown = env.ENVIRONMENT !== "production" || env.GEOFENCE_ALLOW_UNKNOWN === "true";
      const decision = geoDecision(request.headers.get("CF-IPCountry"), GEO_BLOCKED, allowUnknown);
      if (decision.blocked) {
        throw forbidden("GeoBlocked", `requests from ${decision.country ?? "an unknown region"} are not permitted`);
      }
    }

    // CORS only hides responses; a cross-site form POST would still carry the
    // SameSite=None session cookie. Browsers always send Origin on such requests.
    if (request.method !== "GET" && request.method !== "HEAD" && request.headers.get("origin") && !allowedOrigin(request, env)) {
      throw forbidden("OriginNotAllowed", "this origin may not change data");
    }

    const url = new URL(request.url);

    // Arm the scheduler DO (idempotent). Mode decides what it runs; "off" is inert.
    ctx.waitUntil(ensureScheduler(env).catch(() => undefined));

    const response = await router({ request, env, ctx, url, params: {} });
    return withCors(request, env, response);
  } catch (error) {
    const apiError =
      error instanceof ApiError ? error : serverError("Internal", error instanceof Error ? error.message : "unexpected error");
    return withCors(request, env, errorResponse(apiError));
  }
}

async function handleScheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
  // Active config decides the price source. Mock-only chains must never call
  // the Chainlink price cron (that would overwrite seeded mock prices with nulls).
  const hasLiveFeeds = TOKENS.some((token) => token.feed !== null);
  if (hasLiveFeeds) ctx.waitUntil(runPriceCron(env));
  else ctx.waitUntil(import("./cron/seed").then(({ refreshSeededPrices }) => refreshSeededPrices(env)));
  const minute = new Date(controller.scheduledTime).getUTCMinutes();
  if (minute % 5 === 0) ctx.waitUntil(runIndexerCron(env));
}

const worker: ExportedHandler<Env> = {
  fetch: handleFetch,
  scheduled: handleScheduled,
};

export default worker;
