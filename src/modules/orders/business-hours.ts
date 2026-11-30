/**
 * Horas hábiles: corren de lunes a viernes (hora de Argentina, UTC-3 todo el
 * año). Sábados y domingos no cuentan. Los feriados no se contemplan.
 */
const HOUR_MS = 60 * 60 * 1000;
const ARGENTINA_OFFSET_MS = -3 * HOUR_MS;

function argentinaDay(timestamp: number): number {
  return new Date(timestamp + ARGENTINA_OFFSET_MS).getUTCDay();
}

/** Inicio (00:00 de Argentina) del día siguiente. */
function nextArgentinaMidnight(timestamp: number): number {
  const local = new Date(timestamp + ARGENTINA_OFFSET_MS);
  return (
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1) -
    ARGENTINA_OFFSET_MS
  );
}

/** Momento en el que se cumplen `hours` horas hábiles contadas desde `from`. */
export function addBusinessHours(from: Date, hours: number): Date {
  let current = from.getTime();
  let remaining = hours * HOUR_MS;

  while (remaining > 0) {
    const midnight = nextArgentinaMidnight(current);
    const day = argentinaDay(current);
    if (day !== 0 && day !== 6) {
      const available = midnight - current;
      if (remaining <= available) return new Date(current + remaining);
      remaining -= available;
    }
    current = midnight;
  }
  return new Date(current);
}
