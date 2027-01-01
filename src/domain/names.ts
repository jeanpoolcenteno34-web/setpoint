/** Normaliza un nombre para comparar: minúsculas, sin tildes ni signos, espacios colapsados. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñü\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

export function nameInitials(name: string): string {
  const parts = cleanName(name).split(' ').filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function validatePlayerName(name: string): string | null {
  const clean = cleanName(name);
  if (clean.length < 2) return 'El nombre debe tener al menos 2 caracteres.';
  if (clean.length > 48) return 'El nombre no puede superar los 48 caracteres.';
  if (normalizeName(clean).length === 0) return 'Ingresa un nombre válido.';
  return null;
}

export function levenshtein(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  let prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    const cur = [i];
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[t.length];
}

export interface SimilarResult<T> {
  exact: T | null;
  similar: T[];
}

/**
 * Busca coincidencias exactas (normalizadas) y nombres muy parecidos
 * para evitar duplicados por errores accidentales de escritura.
 */
export function findSimilarPlayers<T extends { id: string; name: string }>(
  name: string,
  players: T[],
  excludeId?: string
): SimilarResult<T> {
  const norm = normalizeName(name);
  const compact = norm.replace(/\s+/g, '');
  const pool = players.filter((p) => p.id !== excludeId);
  let exact: T | null = null;
  const similar: T[] = [];
  for (const p of pool) {
    const pn = normalizeName(p.name);
    if (pn === norm) {
      exact = p;
      continue;
    }
    const pc = pn.replace(/\s+/g, '');
    // Los nombres con números (p. ej. "Jugador 1" y "Jugador 10") solo se bloquean si son idénticos.
    if (/\d/.test(compact) || /\d/.test(pc)) continue;
    const dist = levenshtein(compact, pc);
    const maxLen = Math.max(compact.length, pc.length);
    if (maxLen >= 5 && dist <= 1) {
      similar.push(p);
    } else if (maxLen >= 9 && dist <= 2) {
      similar.push(p);
    }
  }
  return { exact, similar };
}

const AVATAR_PALETTE = [
  '#2563eb', '#0d9488', '#d97706', '#7c3aed', '#db2777',
  '#0891b2', '#65a30d', '#dc2626', '#4f46e5', '#b45309',
];

export function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}
