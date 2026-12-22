/**
 * Profile roles that open the Restaurant Portal. 'restaurant' is the current value;
 * 'owner' is the legacy value still allowed by profiles_role_check.
 */
export const WORKSPACE_ROLES = ['restaurant', 'owner'] as const

type WorkspaceProfile = { role?: string | null; restaurant_id?: string | null; status?: string | null } | null | undefined

export function isWorkspaceRole(role: string | null | undefined): boolean {
  return role === 'restaurant' || role === 'owner'
}

/** A restaurant account that is linked to a restaurant and not suspended. */
export function canUseWorkspace(profile: WorkspaceProfile): profile is { role: string; restaurant_id: string; status?: string | null } {
  return Boolean(profile && isWorkspaceRole(profile.role) && profile.restaurant_id && profile.status !== 'suspended')
}
