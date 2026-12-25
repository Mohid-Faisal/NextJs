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

/**
 * Unified GET query hook with AbortController cancellation, monotonic generation
 * guard (prevents stale out-of-order responses), loading/refreshing states, and
 * optional Sonner error toasts.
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
    deps = [],
  } = options;

  const [data, setData] = useState<T | undefined>(initialData);
  const [loading, setLoading] = useState<boolean>(Boolean(enabled && url));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const genRef = useRef(0);
  const selectRef = useRef(select);
  selectRef.current = select;
  const toastErrorRef = useRef(toastError);
  toastErrorRef.current = toastError;
  const hasLoadedRef = useRef(initialData !== undefined);

  const queryString = useMemo(() => buildQueryString(params), [params]);
  const fullUrl = useMemo(() => {
    if (!url) return null;
    if (!queryString) return url;
    return url.includes("?") ? `${url}&${queryString}` : `${url}?${queryString}`;
  }, [url, queryString]);

  const execute = useCallback(
    async (opts?: { silent?: boolean }): Promise<T | undefined> => {
      if (!fullUrl) return undefined;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const gen = ++genRef.current;

      if (opts?.silent || hasLoadedRef.current) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await fetch(fullUrl, {
          signal: controller.signal,
          ...(cache ? { cache } : {}),
        });
        if (gen !== genRef.current) return undefined;
        setStatus(res.status);

        const raw = await res.json().catch(() => ({}));
        if (gen !== genRef.current) return undefined;

        if (!res.ok) {
          const msg =
            (raw && (raw.error || raw.message)) ||
            `Request failed (${res.status})`;
          throw new Error(String(msg));
        }

        const next = selectRef.current ? selectRef.current(raw as R) : (raw as T);
        hasLoadedRef.current = true;
        setData(next);
        return next;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return undefined;
        }
        if (gen !== genRef.current) return undefined;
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
        if (gen === genRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [fullUrl, cache]
  );

  const depsKey = useMemo(() => JSON.stringify(deps), [deps]);

  useEffect(() => {
    if (!enabled || !fullUrl) {
      setLoading(false);
      return;
    }
    void execute();
    return () => {
      abortRef.current?.abort();
    };
  }, [enabled, fullUrl, execute, depsKey]);

  const refetch = useCallback(
    (opts?: { silent?: boolean }) => execute({ silent: opts?.silent ?? true }),
    [execute]
  );

  return { data, setData, loading, refreshing, error, status, refetch };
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

  return { mutate, loading, error, reset };
}
