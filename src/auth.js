export function isAllowed(userId, env) {
  const ids = (env.ALLOWED_USER_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return ids.includes(String(userId));
}
