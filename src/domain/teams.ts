export interface GeneratedTeamDraft {
  name: string;
  colorIndex: number;
  playerIds: string[];
}

export const TEAM_COLORS = [
  { solid: '#2563eb', soft: '#dbeafe', text: '#1d4ed8', name: 'Azul' },
  { solid: '#e8590c', soft: '#ffedd5', text: '#c2410c', name: 'Naranja' },
  { solid: '#0d9488', soft: '#ccfbf1', text: '#0f766e', name: 'Verde azulado' },
  { solid: '#7c3aed', soft: '#ede9fe', text: '#6d28d9', name: 'Violeta' },
  { solid: '#db2777', soft: '#fce7f3', text: '#be185d', name: 'Rosa' },
  { solid: '#65a30d', soft: '#ecfccb', text: '#4d7c0f', name: 'Lima' },
  { solid: '#0891b2', soft: '#cffafe', text: '#0e7490', name: 'Cian' },
  { solid: '#b45309', soft: '#fef3c7', text: '#92400e', name: 'Ámbar' },
];

export function teamColor(index: number) {
  return TEAM_COLORS[((index % TEAM_COLORS.length) + TEAM_COLORS.length) % TEAM_COLORS.length];
}

export function teamLetter(index: number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return letters[index % letters.length];
}

export function teamDefaultName(index: number): string {
  return `Equipo ${teamLetter(index)}`;
}

export const DEFAULT_TEAM_NAMES = ['Equipo A', 'Equipo B', 'Equipo C', 'Equipo D', 'Equipo E', 'Equipo F'];

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Reparte jugadores en equipos de forma aleatoria con reparto en serpentina.
 * El balanceo por nivel fue retirado por petición del producto: el generador
 * solo hace grupos al azar; el ajuste fino se hace manualmente.
 */
export function generateTeams(
  playerIds: string[],
  teamCount: number,
  rng: () => number = Math.random,
  teamNames?: string[]
): GeneratedTeamDraft[] {
  const k = Math.max(2, Math.floor(teamCount));
  const unique = Array.from(new Set(playerIds));
  const teams: GeneratedTeamDraft[] = Array.from({ length: k }, (_, i) => ({
    name: teamNames?.[i]?.trim() || teamDefaultName(i),
    colorIndex: i,
    playerIds: [],
  }));
  if (unique.length === 0) return teams;

  const ordered = shuffle(unique, rng);

  // Serpentina: 0,1,...,k-1, k-1,...,1,0, ...
  let round = 0;
  let idx = 0;
  while (idx < ordered.length) {
    const forward = round % 2 === 0;
    for (let step = 0; step < k && idx < ordered.length; step++) {
      const teamIdx = forward ? step : k - 1 - step;
      teams[teamIdx].playerIds.push(ordered[idx]);
      idx += 1;
    }
    round += 1;
  }
  return teams;
}
