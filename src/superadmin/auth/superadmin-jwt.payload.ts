export type PlatformRole = 'platform_owner' | 'support' | 'billing' | 'owner';

export interface SuperAdminJwtPayload {
  sub: string;
  email: string;
  name: string;
  role: PlatformRole;
  type: 'superadmin';
}

export const SUPERADMIN_AUTH_COOKIE = 'keystone_superadmin_token';
