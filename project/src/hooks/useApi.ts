"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { toast } from "sonner";

export type QueryParamValue = string | number | boolean | null | undefined;
export type QueryParams = Record<string, QueryParamValue>;

export function buildQueryString(params?: QueryParams): string {
  if (!params) return "";
  const sp = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null || val === "") continue;
    sp.set(key, String(val));
  }
  return sp.toString();
}

export interface UseApiQueryOptions<T, R = T> {
  enabled?: boolean;
  initialData?: T;
  select?: (raw: R) => T;
  toastError?: boolean | string;
  cache?: RequestCache;
  /** Optional opt-in in-memory TTL cache duration in ms (default 0: always fresh on mount, concurrent GETs still deduplicated). */
  staleTimeMs?: number;
  deps?: readonly unknown[];
}

export interface UseApiQueryResult<T> {
  data: T | undefined;
  setData: Dispatch<SetStateAction<T | undefined>>;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  status: number | null;
  refetch: (opts?: { silent?: boolean }) => Promise<T | undefined>;
}

type SharedGetResult = {
  ok: boolean;
  status: number;
  raw: Record<string, unknown>;
};

const MAX_QUERY_CACHE_ENTRIES = 200;
const getResponseCache = new Map<string, { expiresAt: number; result: SharedGetResult }>();
const inflightGets = new Map<string, Promise<SharedGetResult>>();
let queryCacheVersion = 0;

/** Clear cached GET responses for one URL prefix, or all entries when omitted. */
export function invalidateApiQueryCache(urlPrefix?: string): void {
  queryCacheVersion++;
  if (!urlPrefix) {
    getResponseCache.clear();
    return;
  }
  for (const key of getResponseCache.keys()) {
    if (key.startsWith(urlPrefix)) {
      getResponseCache.delete(key);
    }
  }
}

export function clearApiQueryCache(): void {
  invalidateApiQueryCache();
}

async function fetchGetShared(
  fullUrl: string,
  cache: RequestCache | undefined,
  staleTimeMs: number,
  bypassCache: boolean
): Promise<SharedGetResult> {
  const canUseCache = cache !== "no-store" && cache !== "reload";

  if (!bypassCache && canUseCache && staleTimeMs > 0) {
    const cached = getResponseCache.get(fullUrl);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.result;
    }
    if (cached) getResponseCache.delete(fullUrl);
  }

  if (!bypassCache) {
    const existing = inflightGets.get(fullUrl);
    if (existing) return existing;
  }

  const startVersion = queryCacheVersion;
  const reqPromise = (async (): Promise<SharedGetResult> => {
    const res = await fetch(fullUrl, {
      ...(cache ? { cache } : {}),
    });
    const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const result: SharedGetResult = {
      ok: res.ok,
      status: res.status,
      raw,
    };

    if (res.ok && canUseCache && staleTimeMs > 0 && queryCacheVersion === startVersion) {
      if (getResponseCache.size >= MAX_QUERY_CACHE_ENTRIES) {
        const oldestKey = getResponseCache.keys().next().value;
        if (oldestKey !== undefined) getResponseCache.delete(oldestKey);
      }
      getResponseCache.set(fullUrl, {
        expiresAt: Date.now() + staleTimeMs,
        result,
      });
    }
    return result;
  })().finally(() => {
    if (inflightGets.get(fullUrl) === reqPromise) {
      inflightGets.delete(fullUrl);
    }
  });

  if (!bypassCache) {
    inflightGets.set(fullUrl, reqPromise);
  }
  return reqPromise;
}

/**
 * Unified GET query hook with in-flight deduplication, optional short TTL cache,
 * monotonic generation guard (prevents stale out-of-order responses),
 * loading/refreshing states, and optional Sonner error toasts.
 */
export function useApiQuery<T, R = T>(
  url: string | null,
  params?: QueryParams,
  options: UseApiQueryOptions<T, R> = {}
): UseApiQueryResult<T> {
  const {
    enabled = true,
    initialData,
    select,
    toastError = false,
    cache,
    staleTimeMs = 0,
    deps = [],
  } = options;

  const [data, setData] = useState<T | undefined>(initialData);
  const [loading, setLoading] = useState<boolean>(Boolean(enabled && url));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);

  const genRef = useRef(0);
  const mountedRef = useRef(true);
  const selectRef = useRef(select);
  selectRef.current = select;
  const toastErrorRef = useRef(toastError);
  toastErrorRef.current = toastError;
  const hasLoadedRef = useRef(initialData !== undefined);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const queryString = useMemo(() => buildQueryString(params), [params]);
  const fullUrl = useMemo(() => {
    if (!url) return null;
    if (!queryString) return url;
    return url.includes("?") ? `${url}&${queryString}` : `${url}?${queryString}`;
  }, [url, queryString]);

  const execute = useCallback(
    async (opts?: { silent?: boolean; force?: boolean }): Promise<T | undefined> => {
      if (!fullUrl) return undefined;

      const gen = ++genRef.current;

      if (opts?.silent || hasLoadedRef.current) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const result = await fetchGetShared(
          fullUrl,
          cache,
          staleTimeMs,
          Boolean(opts?.force)
        );
        if (!mountedRef.current || gen !== genRef.current) return undefined;
        setStatus(result.status);

        if (!result.ok) {
          const msg =
            (result.raw && (result.raw.error || result.raw.message)) ||
            `Request failed (${result.status})`;
          throw new Error(String(msg));
        }

        const next = selectRef.current
          ? selectRef.current(result.raw as R)
          : (result.raw as T);
        hasLoadedRef.current = true;
        setData(next);
        return next;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return undefined;
        }
        if (!mountedRef.current || gen !== genRef.current) return undefined;
        const msg =
          err instanceof Error ? err.message : "Failed to load data";
        setError(msg);
        if (toastErrorRef.current) {
          toast.error(
            typeof toastErrorRef.current === "string"
              ? toastErrorRef.current
              : msg
          );
        }
        return undefined;
      } finally {
        if (mountedRef.current && gen === genRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [fullUrl, cache, staleTimeMs]
  );

  const depsKey = useMemo(() => JSON.stringify(deps), [deps]);

  useEffect(() => {
    if (!enabled || !fullUrl) {
      setLoading(false);
      return;
    }
    const gRef = genRef;
    void execute();
    return () => {
      gRef.current++;
    };
  }, [enabled, fullUrl, execute, depsKey]);

  const refetch = useCallback(
    (opts?: { silent?: boolean }) =>
      execute({ silent: opts?.silent ?? true, force: true }),
    [execute]
  );

  return useMemo(
    () => ({ data, setData, loading, refreshing, error, status, refetch }),
    [data, setData, loading, refreshing, error, status, refetch]
  );
}

export type MutationMethod = "POST" | "PUT" | "PATCH" | "DELETE";

export interface UseApiMutationOptions<TRes> {
  method?: MutationMethod;
  successMessage?: string | ((res: TRes) => string);
  errorMessage?: string;
  toastError?: boolean;
  onSuccess?: (res: TRes) => void;
  onError?: (err: Error) => void;
}

export interface UseApiMutationResult<TBody, TRes> {
  mutate: (
    body?: TBody,
    overrides?: { url?: string; method?: MutationMethod }
  ) => Promise<TRes | null>;
  loading: boolean;
  error: string | null;
  reset: () => void;
}

/**
 * Unified POST/PUT/PATCH/DELETE mutation hook supporting both JSON and FormData
 * bodies with automatic toast notifications and error extraction.
 */
export function useApiMutation<TBody = unknown, TRes = Record<string, unknown>>(
  url: string | ((body: TBody) => string),
  options: UseApiMutationOptions<TRes> = {}
): UseApiMutationResult<TBody, TRes> {
  const {
    method = "POST",
    successMessage,
    errorMessage,
    toastError = true,
    onSuccess,
    onError,
  } = options;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutate = useCallback(
    async (
      body?: TBody,
      overrides?: { url?: string; method?: MutationMethod }
    ): Promise<TRes | null> => {
      const targetUrl =
        overrides?.url ??
        (typeof url === "function" ? url(body as TBody) : url);
      const targetMethod = overrides?.method ?? method;

      setLoading(true);
      setError(null);

      try {
        const isFormData =
          typeof FormData !== "undefined" && body instanceof FormData;
        const init: RequestInit = {
          method: targetMethod,
          ...(body !== undefined
            ? isFormData
              ? { body }
              : {
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(body),
                }
            : {}),
        };

        const res = await fetch(targetUrl, init);
        const json = await res.json().catch(() => ({}));

        if (!res.ok) {
          const msg =
            (json && (json.error || json.message)) ||
            errorMessage ||
            `Request failed (${res.status})`;
          throw new Error(String(msg));
        }

        const typed = json as TRes;
        clearApiQueryCache();
        if (successMessage) {
          const msg =
            typeof successMessage === "function"
              ? successMessage(typed)
              : successMessage;
          if (msg) toast.success(msg);
        }
        onSuccess?.(typed);
        return typed;
      } catch (err) {
        const errObj =
          err instanceof Error ? err : new Error(errorMessage || "Request failed");
        setError(errObj.message);
        if (toastError) {
          toast.error(errObj.message);
        }
        onError?.(errObj);
        return null;
      } finally {
        setLoading(false);
      }
    },
    [url, method, successMessage, errorMessage, toastError, onSuccess, onError]
  );

  const reset = useCallback(() => setError(null), []);

  return useMemo(
    () => ({ mutate, loading, error, reset }),
    [mutate, loading, error, reset]
  );
}
