/**
 * Shared by every admin screen that writes settings through the bulk endpoint
 * (LivePreview, BrandingSettings): keeps each key's last-known optimistic-lock
 * version so a save never silently overwrites a change made from another tab/session.
 */

export type VersionMap = Record<string, number>;
export type BulkUpdate = { value: string; expectedVersion?: number };

/** Builds a PUT /api/admin/settings/bulk body, attaching each key's last-known version. */
export function toBulkPayload(updates: Record<string, string>, versions: VersionMap): Record<string, BulkUpdate> {
  const payload: Record<string, BulkUpdate> = {};
  Object.entries(updates).forEach(([key, value]) => {
    payload[key] = versions[key] != null ? { value, expectedVersion: versions[key] } : { value };
  });
  return payload;
}

/** Folds the versions a successful bulk save returned into a version map (does not mutate). */
export function mergeVersions(versions: VersionMap, data: Record<string, { version: number }> | undefined): VersionMap {
  if (!data) return versions;
  const next = { ...versions };
  Object.entries(data).forEach(([key, setting]) => { next[key] = setting.version; });
  return next;
}
