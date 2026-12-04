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
): string {
  const params = new URLSearchParams({
    deckId,
    returnTo,
  });
  return `${ROUTES.REVIEW}?${params.toString()}`;
}
