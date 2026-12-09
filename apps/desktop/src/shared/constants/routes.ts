export const ROUTES = {
  DASHBOARD: '/dashboard',
  IMPORT: '/import',
  SETTINGS: '/settings',
  AUTH: '/auth',
  REVIEW: '/review',
} as const;

export type AppRoute = (typeof ROUTES)[keyof typeof ROUTES];

export function buildDeckReviewRoute(
  deckId: string,
  returnTo: AppRoute = ROUTES.DASHBOARD,
  limit?: number | null,
): string {
  const params = new URLSearchParams({
    deckId,
    returnTo,
  });
  if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) {
    params.set('limit', String(Math.floor(limit)));
  }
  return `${ROUTES.REVIEW}?${params.toString()}`;
}
