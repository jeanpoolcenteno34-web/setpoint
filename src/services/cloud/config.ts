/*
 * Configuración pública por defecto de la nube (Supabase).
 *
 * La URL del proyecto y la clave ANÓNIMA/publishable son públicas por diseño:
 * cualquiera puede verlas en la app instalada, y la seguridad real la dan
 * RLS (solo miembros autorizados) + el inicio de sesión de cada persona.
 * Con estos valores integrados, en un celular nuevo solo hay que iniciar
 * sesión una vez; no se pega ninguna clave a mano.
 *
 * Nunca pongas aquí la clave service_role (secreta).
 */

const env = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}) as Record<
  string,
  string | undefined
>;

export const DEFAULT_CLOUD_URL: string =
  env.VITE_SUPABASE_URL || 'https://bmrkkfayzjhpdlocbrno.supabase.co';

export const DEFAULT_CLOUD_ANON_KEY: string =
  env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJtcmtrZmF5empocGRsb2Nicm5vIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg3Njc2NDMsImV4cCI6MjExNDM0MzY0M30.A8ezn08P4hBx8POkpx2BmMkayBD84AH03MtSjLUUdCA';

export interface EffectiveCloudConfig {
  url: string;
  key: string;
  /** true cuando se está usando el valor integrado (no uno guardado a mano). */
  usingDefaults: boolean;
}

/** Valores guardados por la persona (si los cambió) o los integrados por defecto. */
export function effectiveCloudConfig(settings?: {
  cloudUrl?: string | null;
  cloudAnonKey?: string | null;
} | null): EffectiveCloudConfig {
  const savedUrl = settings?.cloudUrl?.trim() ?? '';
  const savedKey = settings?.cloudAnonKey?.trim() ?? '';
  return {
    url: savedUrl || DEFAULT_CLOUD_URL,
    key: savedKey || DEFAULT_CLOUD_ANON_KEY,
    usingDefaults: !savedUrl && !savedKey,
  };
}
