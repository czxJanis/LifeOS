import { useCallback, useEffect, useRef, useState } from 'react';
import { api, DATA_CHANGED } from './http';
import { ROUTES, type Route } from './routes';
export type { Route } from './routes';

export function useFetch<T>(path: string, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const initialRef = useRef(true);

  // 任意写操作后自动刷新当前页面（60ms 合并连续请求）
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const handler = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setTick((t) => t + 1), 60);
    };
    window.addEventListener(DATA_CHANGED, handler);
    return () => {
      window.removeEventListener(DATA_CHANGED, handler);
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    // 仅首次加载显示 loading，后续刷新静默更新数据，避免整页闪烁
    if (initialRef.current) setLoading(true);
    api.get<T>(path, { signal: controller.signal })
      .then((json) => {
        if (!alive) return;
        setData(json);
        setError(null);
      })
      .catch((err) => {
        if (!alive || err.name === 'AbortError') return;
        setError(err.message);
      })
      .finally(() => {
        if (alive) {
          setLoading(false);
          initialRef.current = false;
        }
      });
    return () => {
      alive = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick, ...deps]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, refresh };
}

function currentRoute(): Route {
  const hash = window.location.hash.replace('#/', '').replace('#', '');
  return (ROUTES.includes(hash as Route) ? hash : 'cover') as Route;
}

export function useHashRoute() {
  const [route, setRoute] = useState<Route>(currentRoute);
  useEffect(() => {
    const handler = () => {
      setRoute(currentRoute());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);
  const navigate = useCallback((next: Route) => {
    window.location.hash = `/${next}`;
  }, []);
  return { route, navigate };
}
