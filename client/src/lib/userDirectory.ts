/**
 * Where a Users-directory row may open. Only CLIENT accounts open the legacy client detail screen (/admin/clients/:id);
 * staff and any other role are listed for information only, so there is deliberately no link, chevron or action for them.
 * UI gating only: it does not change the legacy route or who may call it.
 */
export function userDetailHref(u: { id: string; role: string }): string | null {
  return u.role === "client" ? `/admin/clients/${u.id}` : null;
}
