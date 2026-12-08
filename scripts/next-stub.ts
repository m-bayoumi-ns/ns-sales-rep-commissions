// The cache refresher runs outside Next: Next's request helpers are never called there (lib/odoo/cache.ts pulls
// directly on the server), so they are stubs in its bundle.
export function after(task: unknown) {
  if (typeof task === "function") void task();
}
export function cacheLife() {}
export function cacheTag() {}
export function revalidateTag() {}
export function updateTag() {}
