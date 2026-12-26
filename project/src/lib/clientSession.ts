"use client";

/**
 * Client-side session accessor.
 *
 * SECURITY: the session JWT is now an httpOnly cookie, so client code can no
 * longer decode identity/role claims from the token. Use this helper to fetch
 * the current session from the server instead. Result is cached per page load.
 */

export type ClientSessionUser = {
  id: number;
  name: string;
  email: string;
  organizationId: number;
  orgRole: string;
  platformRole: string | null;
};

export type ClientSession = {
  authenticated: boolean;
  user?: ClientSessionUser;
};

export type OrgCurrentResponse = {
  success?: boolean;
  organization?: {
    id: number;
    name: string;
    slug: string;
    status: string;
    currency?: string | null;
    logoUrl?: string | null;
    website?: string | null;
    createdAt?: string;
    subscription?: {
      status?: string | null;
      trialEndsAt?: string | null;
      plan?: {
        code?: string;
        name?: string;
        maxUsers?: number;
        maxShipmentsPerMonth?: number;
        features?: Record<string, unknown> | string;
      } | null;
    } | null;
  };
  regional?: {
    countryCode?: string;
    timeZone?: string;
    autoExchangeRates?: boolean;
  };
  role?: string;
};

const SESSION_CACHE_TTL_MS = 30_000;
const ORG_CURRENT_CACHE_TTL_MS = 30_000;

let cache: ClientSessionUser | null | undefined;
let cacheExpiresAt = 0;
let inflight: Promise<ClientSessionUser | null> | null = null;
let sessionVersion = 0;

let orgCurrentCache: OrgCurrentResponse | null | undefined;
let orgCurrentExpiresAt = 0;
let orgCurrentInflight: Promise<OrgCurrentResponse | null> | null = null;
let orgCurrentVersion = 0;

/** Fetch (and memoize) the current session user. Returns null when logged out. */
export async function getClientSession(opts?: {
  force?: boolean;
}): Promise<ClientSessionUser | null> {
  if (!opts?.force && cache && Date.now() < cacheExpiresAt) {
    return cache;
  }

  if (!opts?.force && inflight) {
    return inflight;
  }

  const startVersion = sessionVersion;
  const reqPromise: Promise<ClientSessionUser | null> = (async () => {
    try {
      const res = await fetch("/api/auth/session", { credentials: "same-origin" });
      if (!res.ok) {
        if (sessionVersion === startVersion) {
          cache = null;
          cacheExpiresAt = 0;
        }
        return null;
      }
      const data: ClientSession = await res.json();
      const user = data.user ?? null;
      if (sessionVersion === startVersion) {
        cache = user;
        cacheExpiresAt = user ? Date.now() + SESSION_CACHE_TTL_MS : 0;
      }
      return user;
    } catch {
      if (sessionVersion === startVersion) {
        cache = null;
        cacheExpiresAt = 0;
      }
      return null;
    } finally {
      if (sessionVersion === startVersion) {
        inflight = null;
      }
    }
  })();

  inflight = reqPromise;
  return reqPromise;
}

/**
 * Shared in-flight-deduplicated + 30s TTL cached fetcher for `/api/org/current`.
 * Reuse across PermissionContext, RegionalContext, Navbar, DemoBanner, etc.
 */
export async function fetchOrgCurrentCached(opts?: {
  force?: boolean;
}): Promise<OrgCurrentResponse | null> {
  if (!opts?.force && orgCurrentCache && Date.now() < orgCurrentExpiresAt) {
    return orgCurrentCache;
  }

  if (!opts?.force && orgCurrentInflight) {
    return orgCurrentInflight;
  }

  const startVersion = orgCurrentVersion;
  const reqPromise: Promise<OrgCurrentResponse | null> = (async () => {
    try {
      const res = await fetch("/api/org/current", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data: OrgCurrentResponse = await res.json();
      if (orgCurrentVersion === startVersion) {
        orgCurrentCache = data;
        orgCurrentExpiresAt = Date.now() + ORG_CURRENT_CACHE_TTL_MS;
      }
      return data;
    } catch {
      return null;
    } finally {
      if (orgCurrentVersion === startVersion) {
        orgCurrentInflight = null;
      }
    }
  })();

  orgCurrentInflight = reqPromise;
  return reqPromise;
}

/** Clear the cached `/api/org/current` response (call after org/plan updates or logout). */
export function clearOrgCurrentCache() {
  orgCurrentVersion++;
  orgCurrentCache = undefined;
  orgCurrentExpiresAt = 0;
  orgCurrentInflight = null;
}

/** Clear the memoized session and org cache (call after logout). */
export function clearClientSessionCache() {
  sessionVersion++;
  cache = undefined;
  cacheExpiresAt = 0;
  inflight = null;
  clearOrgCurrentCache();
}
