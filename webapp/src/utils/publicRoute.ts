export type PublicRoute = 'landing' | 'privacy' | 'terms' | 'not_found';

export function classifyPublicRoute(pathname: string): PublicRoute {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (normalized === '/' || normalized === '/landing') return 'landing';
  if (normalized === '/privacy') return 'privacy';
  if (normalized === '/terms') return 'terms';
  return 'not_found';
}
