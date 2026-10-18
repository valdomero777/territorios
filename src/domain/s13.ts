/**
 * Registro de asignación de territorio (formato S-13).
 *
 * Reproduce el renglón que hoy se llena a mano: por territorio, la última fecha
 * en que se completó y hasta cuatro bloques de «asignado a / fecha en que se
 * asignó / fecha en que se completó».
 */

import { desdeFecha } from "./fechas";
import type { AsignacionTerritorio, BaseDatos, Fecha, Persona, Territorio } from "./tipos";

/** Bloques de asignación que caben en una hoja del formato oficial. */
export const BLOQUES_S13 = 4;

/**
 * El año de servicio va de septiembre a agosto: septiembre de 2025 ya pertenece
 * al año de servicio 2026, que es como viene rotulado el formato.
 */
export function anioServicioDe(fecha: Fecha): number {
  const d = desdeFecha(fecha);
  return d.getMonth() >= 8 ? d.getFullYear() + 1 : d.getFullYear();
}

export function rangoAnioServicio(anio: number): { inicio: Fecha; fin: Fecha } {
  return { inicio: `${anio - 1}-09-01`, fin: `${anio}-08-31` };
}

/** Formato de fecha del S-13: dd/mm/aa. */
export function fechaS13(f: Fecha | null | undefined): string {
  if (!f) return "";
  const [a, m, d] = f.split("-");
  return `${d}/${m}/${a.slice(2)}`;
}

/** Fecha tal como va escrita en la hoja impresa: dd/mm/aaaa. */
export function fechaHojaS13(f: Fecha | null | undefined): string {
  if (!f) return "";
  const [a, m, d] = f.split("-");
  return `${d}/${m}/${a}`;
}

/** Territorios por hoja impresa, como en el formato en papel (1-20 y 21-39). */
export const RENGLONES_S13 = 20;

export interface BloqueS13 {
  asignacion: AsignacionTerritorio;
  persona: Persona | undefined;
}

export interface RenglonS13 {
  territorio: Territorio;
  /** Columna de acarreo: última vez completado antes de lo que trae esta hoja. */
  ultimaVezCompletado: Fecha | null;
  bloques: BloqueS13[];
}

/** Una hoja impresa del S-13: hasta cuatro bloques por territorio. */
export interface HojaS13 {
  renglones: RenglonS13[];
}

export function asignacionesDe(db: BaseDatos, territorioId: number): AsignacionTerritorio[] {
  return db.asignaciones
    .filter((a) => a.territorioId === territorioId)
    .sort((x, y) => (x.fechaAsignacion < y.fechaAsignacion ? -1 : x.fechaAsignacion > y.fechaAsignacion ? 1 : 0));
}

/** La asignación abierta de un territorio, si alguien lo trae en este momento. */
export function asignacionAbierta(db: BaseDatos, territorioId: number): AsignacionTerritorio | null {
  return db.asignaciones.find((a) => a.territorioId === territorioId && a.fechaCompletado === null) ?? null;
}

/**
 * Última fecha en que el territorio se completó, mirando solo lo anterior al
 * año reportado. Si la app todavía no tenía registro, cae en el dato que se
 * capturó a mano en el territorio.
 */
export function ultimaVezCompletado(
  db: BaseDatos,
  territorio: Territorio,
  anioServicio: number,
): Fecha | null {
  const previas = db.asignaciones
    .filter(
      (a) =>
        a.territorioId === territorio.id &&
        a.fechaCompletado !== null &&
        a.anioServicio < anioServicio,
    )
    .map((a) => a.fechaCompletado as Fecha)
    .sort();
  return previas.length ? previas[previas.length - 1] : territorio.ultimaVezCompletado ?? null;
}

/**
 * Las hojas del año de servicio para un rango de territorios, como se llenan
 * en papel: se escribe en orden de fecha y, en cuanto un territorio necesita
 * un quinto bloque, se empieza hoja nueva para todos desde esa fecha. En la
 * hoja nueva, «última fecha en que se completó» lleva lo último que quedó
 * anotado en las hojas anteriores (o en años anteriores, en la primera).
 */
export function hojasS13(
  db: BaseDatos,
  anioServicio: number,
  desde: number,
  hasta: number,
): HojaS13[] {
  const personas = new Map(db.personas.map((p) => [p.id, p]));
  const territorios = db.territorios
    .filter((t) => t.id >= desde && t.id <= hasta)
    .sort((a, b) => a.id - b.id);
  const delAnio = db.asignaciones
    .filter((a) => a.anioServicio === anioServicio && a.territorioId >= desde && a.territorioId <= hasta)
    .sort((x, y) =>
      x.fechaAsignacion < y.fechaAsignacion ? -1 : x.fechaAsignacion > y.fechaAsignacion ? 1 : x.territorioId - y.territorioId,
    );

  const paginas: AsignacionTerritorio[][] = [[]];
  let usados = new Map<number, number>();
  for (const a of delAnio) {
    if ((usados.get(a.territorioId) ?? 0) >= BLOQUES_S13) {
      paginas.push([]);
      usados = new Map();
    }
    paginas[paginas.length - 1].push(a);
    usados.set(a.territorioId, (usados.get(a.territorioId) ?? 0) + 1);
  }

  const ultima = new Map<number, Fecha | null>(
    territorios.map((t) => [t.id, ultimaVezCompletado(db, t, anioServicio)]),
  );
  return paginas.map((pagina) => {
    const renglones = territorios.map((territorio) => ({
      territorio,
      ultimaVezCompletado: ultima.get(territorio.id) ?? null,
      bloques: pagina
        .filter((a) => a.territorioId === territorio.id)
        .map((a) => ({ asignacion: a, persona: personas.get(a.personaId) })),
    }));
    for (const r of renglones) {
      const completadas = r.bloques.map((b) => b.asignacion.fechaCompletado).filter(Boolean) as Fecha[];
      if (completadas.length) ultima.set(r.territorio.id, completadas.sort()[completadas.length - 1]);
    }
    return { renglones };
  });
}

/** Años de servicio con movimiento, del más reciente al más antiguo. */
export function aniosConDatos(db: BaseDatos): number[] {
  const s = new Set(db.asignaciones.map((a) => a.anioServicio));
  return [...s].sort((a, b) => b - a);
}
