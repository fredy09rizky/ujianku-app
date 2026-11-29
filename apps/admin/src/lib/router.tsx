import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

interface LocationState {
  path: string;
  search: string;
}

interface RouterValue extends LocationState {
  navigate: (to: string, options?: { replace?: boolean }) => void;
}

const RouterContext = createContext<RouterValue | null>(null);

function readLocation(): LocationState {
  return { path: window.location.pathname, search: window.location.search };
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<LocationState>(readLocation);

  useEffect(() => {
    const onPop = (): void => setLocation(readLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    if (options?.replace) {
      window.history.replaceState(null, "", to);
    } else {
      window.history.pushState(null, "", to);
    }
    setLocation(readLocation());
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const value = useMemo<RouterValue>(
    () => ({ ...location, navigate }),
    [location, navigate],
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): RouterValue {
  const value = useContext(RouterContext);
  if (!value) {
    throw new Error("useRouter harus dipakai di dalam RouterProvider");
  }
  return value;
}

export function useQueryParam(name: string): string | null {
  const { search } = useRouter();
  return useMemo(() => new URLSearchParams(search).get(name), [search, name]);
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    // A malformed escape sequence (e.g. "/ujian/%/tokens") must not throw during render.
    return null;
  }
}

export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const patternParts = pattern.split("/").filter(Boolean);
  const pathParts = path.split("/").filter(Boolean);
  if (patternParts.length !== pathParts.length) {
    return null;
  }
  const params: Record<string, string> = {};
  for (let index = 0; index < patternParts.length; index += 1) {
    const patternPart = patternParts[index] ?? "";
    const pathPart = pathParts[index] ?? "";
    if (patternPart.startsWith(":")) {
      const decoded = safeDecode(pathPart);
      if (decoded === null) {
        return null;
      }
      params[patternPart.slice(1)] = decoded;
      continue;
    }
    if (patternPart !== pathPart) {
      return null;
    }
  }
  return params;
}
