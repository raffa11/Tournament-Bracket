import type {
  AdminAccessStatus,
  AdminProfile,
  PublicPage,
} from '../types/tournament';

export type AppEnvironment = 'public' | 'admin';

/**
 * Checks whether a profile has active administrator privileges.
 */
export function isAuthorizedAdminProfile(
  profile: AdminProfile | null | undefined
): boolean {
  if (!profile) return false;
  if (!profile.isActive) return false;
  return profile.role === 'admin' || profile.role === 'super_admin';
}

/**
 * Resolves the protected admin route access state cleanly without leaking
 * admin views before session & role verification complete.
 */
export function resolveAdminAccessStatus(params: {
  loading: boolean;
  configured: boolean;
  hasSession: boolean;
  profile: AdminProfile | null;
}): AdminAccessStatus {
  if (!params.configured) return 'unconfigured';
  if (params.loading) return 'loading';
  if (!params.hasSession) return 'unauthenticated';
  if (!isAuthorizedAdminProfile(params.profile)) return 'forbidden';
  return 'authorized';
}

const PATH_TO_PUBLIC_PAGE: Record<string, PublicPage> = {
  '/': 'home',
  '/register': 'register',
  '/daftar': 'register',
  '/participants': 'participants',
  '/peserta': 'participants',
  '/bracket': 'bracket',
  '/matches': 'matches',
  '/pertandingan': 'matches',
  '/results': 'results',
  '/hasil': 'results',
  '/rules': 'rules',
  '/peraturan': 'rules',
  '/champion': 'champion',
  '/juara': 'champion',
};

const PUBLIC_PAGE_TO_PATH: Record<PublicPage, string> = {
  home: '/',
  register: '/register',
  participants: '/participants',
  bracket: '/bracket',
  matches: '/matches',
  results: '/results',
  rules: '/rules',
  champion: '/champion',
};

/**
 * Parses browser pathname into public page or protected admin environment.
 */
export function parseAppRoute(pathname: string): {
  environment: AppEnvironment;
  publicPage: PublicPage;
} {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/admin' || normalized.startsWith('/admin/')) {
    return { environment: 'admin', publicPage: 'home' };
  }
  return {
    environment: 'public',
    publicPage: PATH_TO_PUBLIC_PAGE[normalized] || 'home',
  };
}

/**
 * Converts active app environment & page into a canonical URL path.
 */
export function routeToPath(
  environment: AppEnvironment,
  publicPage: PublicPage
): string {
  if (environment === 'admin') return '/admin';
  return PUBLIC_PAGE_TO_PATH[publicPage] || '/';
}
