import { db, loadSettings } from '../db/db';
import type { AppSettings } from '../domain/types';
import { validatePin } from '../domain/validation';
import { assert, nowIso } from './common';

export async function getSettings(): Promise<AppSettings> {
  return loadSettings();
}

export interface SettingsPatch {
  hourlyRateCents?: number;
  defaultDurationMinutes?: number;
  pointsWin?: number;
  pointsDraw?: number;
  pointsLoss?: number;
  cloudUrl?: string | null;
  cloudAnonKey?: string | null;
  cloudEnabled?: boolean;
  cloudEmail?: string | null;
}

export async function updateSettings(patch: SettingsPatch): Promise<AppSettings> {
  if (patch.hourlyRateCents !== undefined) {
    assert(
      Number.isInteger(patch.hourlyRateCents) && patch.hourlyRateCents >= 0 && patch.hourlyRateCents <= 10_000_00,
      'La tarifa por hora debe ser un monto válido (máximo S/ 10,000.00).'
    );
  }
  if (patch.defaultDurationMinutes !== undefined) {
    assert(
      Number.isInteger(patch.defaultDurationMinutes) && patch.defaultDurationMinutes >= 15 && patch.defaultDurationMinutes <= 720,
      'La duración por defecto debe estar entre 15 minutos y 12 horas.'
    );
  }
  for (const key of ['pointsWin', 'pointsDraw', 'pointsLoss'] as const) {
    const v = patch[key];
    if (v !== undefined) {
      assert(Number.isInteger(v) && v >= 0 && v <= 20, 'Los puntos deportivos deben ser enteros entre 0 y 20.');
    }
  }
  return db.transaction('rw', db.settings, async () => {
    const settings = await loadSettings();
    const updated: AppSettings = {
      ...settings,
      ...patch,
      id: 'app',
      updatedAt: nowIso(),
    };
    await db.settings.put(updated);
    return updated;
  });
}

/* ------------------------------------------------------------------ */
/* PIN de acceso (disuasivo local; no cifra la base de datos)          */
/* ------------------------------------------------------------------ */

function randomSalt(): string {
  let s = '';
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    s = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
  }
  return s;
}

/** Hash determinista en JS puro (funciona igual en http y https). */
function hashPin(pin: string, salt: string): string {
  const data = `setpoint:${salt}:${pin}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let round = 0; round < 1500; round++) {
    for (let i = 0; i < data.length; i++) {
      const ch = data.charCodeAt(i) + round;
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function isPinEnabled(settings: Pick<AppSettings, 'pinHash'> | null | undefined): boolean {
  return Boolean(settings?.pinHash);
}

export async function verifyPin(pin: string): Promise<boolean> {
  const settings = await loadSettings();
  if (!settings.pinHash || !settings.pinSalt) return true;
  return hashPin(pin, settings.pinSalt) === settings.pinHash;
}

export async function setPin(pin: string, currentPin?: string): Promise<void> {
  const err = validatePin(pin);
  if (err) throw new Error(err);
  await db.transaction('rw', db.settings, async () => {
    const settings = await loadSettings();
    if (settings.pinHash && settings.pinSalt) {
      if (!currentPin) throw new Error('Ingresa tu PIN actual para cambiarlo.');
      if (hashPin(currentPin, settings.pinSalt) !== settings.pinHash) throw new Error('El PIN actual no es correcto.');
    }
    const salt = randomSalt();
    await db.settings.put({
      ...settings,
      pinSalt: salt,
      pinHash: hashPin(pin, salt),
      updatedAt: nowIso(),
    });
  });
}

export async function disablePin(currentPin: string): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const settings = await loadSettings();
    if (!settings.pinHash || !settings.pinSalt) return;
    if (hashPin(currentPin, settings.pinSalt) !== settings.pinHash) throw new Error('El PIN actual no es correcto.');
    await db.settings.put({
      ...settings,
      pinHash: null,
      pinSalt: null,
      updatedAt: nowIso(),
    });
  });
}
