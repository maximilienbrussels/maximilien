import { neonSupabaseCompat } from "./neon-auth-compat";
export const NEON_AUTH_URL = "";
export const NEON_DATA_API_URL = "";
export function getNeonClient() { return neonSupabaseCompat; }
