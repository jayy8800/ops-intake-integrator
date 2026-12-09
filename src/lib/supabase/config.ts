export function getSupabasePublicConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !key) return null;
  if (url.includes("YOUR_PROJECT_REF") || key.includes("YOUR_KEY_HERE")) return null;
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return getSupabasePublicConfig() !== null;
}

export function getSupabaseServiceRoleKey(): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key || key.includes("YOUR_SERVER_ONLY_KEY_HERE")) return null;
  return key;
}

export function isServiceRoleConfigured(): boolean {
  return getSupabasePublicConfig() !== null && getSupabaseServiceRoleKey() !== null;
}
