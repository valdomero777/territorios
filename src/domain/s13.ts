/**
 * Registro de asignación de territorio (formato S-13).
 *
 * Reproduce el renglón que hoy se llena a mano: por territorio, la última fecha
 * en que se completó y hasta cuatro bloques de «asignado a / fecha en que se
 * asignó / fecha en que se completó».
 */

import { desdeFecha, hoy } from "./fechas";
import { mapaBase } from "./mapa";
import type { AsignacionTerritorio, BaseDatos, Fecha, Persona, Territorio } from "./tipos";

/** Revisión del mapa vigente (la numeración con la que se asigna hoy). */
export const REVISION_VIGENTE = mapaBase.meta.revision;

/** Revisión con cuya numeración se llenó un renglón; sin marca, el mapa vigente. */
export const revisionDe = (a: AsignacionTerritorio): string => a.mapa ?? REVISION_VIGENTE;

const esVigente = (a: AsignacionTerritorio) => revisionDe(a) === REVISION_VIGENTE;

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

/** Territorios por hoja impresa, como en el formato en papel (1-20, 21-40…). */
export const RENGLONES_S13 = 20;

/** Rangos de territorios por hoja: 1-20, 21-40, 41-45… según cuántos haya. */
export function rangosS13(total: number): { nombre: string; desde: number; hasta: number }[] {
  const rangos = [];
  for (let desde = 1; desde <= total; desde += RENGLONES_S13) {
    const hasta = Math.min(desde + RENGLONES_S13 - 1, total);
    rangos.push({ nombre: `${desde}-${hasta}`, desde, hasta });
  }
  return rangos;
}

/** Cuántos territorios tenía la numeración de una revisión. */
export function totalTerritoriosDe(db: BaseDatos, revision: string): number {
  if (revision === REVISION_VIGENTE) return Math.max(0, ...db.territorios.map((t) => t.id));
  return db.config.mapasAnteriores?.find((m) => m.revision === revision)?.totalTerritorios ?? 0;
}

/**
 * Revisiones del mapa con renglones en un año de servicio, la vigente primero.
 * La vigente siempre está en el año en curso (es donde se va a anotar); en un
 * año pasado, solo si tiene renglones.
 */
export function revisionesDelAnio(db: BaseDatos, anioServicio: number): string[] {
  const s = new Set(db.asignaciones.filter((a) => a.anioServicio === anioServicio).map(revisionDe));
  if (!s.size || anioServicio >= anioServicioDe(hoy())) s.add(REVISION_VIGENTE);
  return [...s].sort((a, b) => (a === REVISION_VIGENTE ? -1 : b === REVISION_VIGENTE ? 1 : b.localeCompare(a)));
}

export interface BloqueS13 {
  asignacion: AsignacionTerritorio;
  persona: Persona | undefined;
}

export interface RenglonS13 {
  territorioId: number;
  /** Columna de acarreo: última vez completado antes de lo que trae esta hoja. */
  ultimaVezCompletado: Fecha | null;
  bloques: BloqueS13[];
}

/** Una hoja impresa del S-13: hasta cuatro bloques por territorio. */
export interface HojaS13 {
  renglones: RenglonS13[];
}

/** Renglones de un territorio del mapa vigente (los de numeraciones viejas no cuentan). */
export function asignacionesDe(db: BaseDatos, territorioId: number): AsignacionTerritorio[] {
  return db.asignaciones
    .filter((a) => a.territorioId === territorioId && esVigente(a))
    .sort((x, y) => (x.fechaAsignacion < y.fechaAsignacion ? -1 : x.fechaAsignacion > y.fechaAsignacion ? 1 : 0));
}

/** La asignación abierta de un territorio, si alguien lo trae en este momento. */
export function asignacionAbierta(db: BaseDatos, territorioId: number): AsignacionTerritorio | null {
  return (
    db.asignaciones.find((a) => a.territorioId === territorioId && a.fechaCompletado === null && esVigente(a)) ??
    null
  );
}

/** Último «completado» de un número de territorio en una numeración, antes del año dado. */
function ultimaCompletada(
  db: BaseDatos,
  revision: string,
  territorioId: number,
  anioServicio: number,
  acarreo: Fecha | null | undefined,
): Fecha | null {
  const previas = db.asignaciones
    .filter(
      (a) =>
        a.territorioId === territorioId &&
        revisionDe(a) === revision &&
        a.fechaCompletado !== null &&
        a.anioServicio < anioServicio,
    )
    .map((a) => a.fechaCompletado as Fecha)
    .sort();
  return previas.length ? previas[previas.length - 1] : acarreo ?? null;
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
  return ultimaCompletada(db, REVISION_VIGENTE, territorio.id, anioServicio, territorio.ultimaVezCompletado);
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
  revision: string = REVISION_VIGENTE,
): HojaS13[] {
  const personas = new Map(db.personas.map((p) => [p.id, p]));
  // Con el mapa vigente, los territorios del catálogo (con su acarreo capturado
  // a mano); con una numeración retirada, solo sus números y el acarreo guardado.
  const anterior = db.config.mapasAnteriores?.find((m) => m.revision === revision);
  const territorios: { id: number; acarreo: Fecha | null | undefined }[] =
    revision === REVISION_VIGENTE
      ? db.territorios
          .filter((t) => t.id >= desde && t.id <= hasta)
          .sort((a, b) => a.id - b.id)
          .map((t) => ({ id: t.id, acarreo: t.ultimaVezCompletado }))
      : Array.from({ length: Math.max(0, Math.min(hasta, anterior?.totalTerritorios ?? 0) - desde + 1) }, (_, i) => ({
          id: desde + i,
          acarreo: anterior?.ultimaVezCompletado[desde + i],
        }));
  const delAnio = db.asignaciones
    .filter(
      (a) =>
        a.anioServicio === anioServicio &&
        revisionDe(a) === revision &&
        a.territorioId >= desde &&
        a.territorioId <= hasta,
    )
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
    territorios.map((t) => [t.id, ultimaCompletada(db, revision, t.id, anioServicio, t.acarreo)]),
  );
  return paginas.map((pagina) => {
    const renglones = territorios.map(({ id }) => ({
      territorioId: id,
      ultimaVezCompletado: ultima.get(id) ?? null,
      bloques: pagina
        .filter((a) => a.territorioId === id)
        .map((a) => ({ asignacion: a, persona: personas.get(a.personaId) })),
    }));
    for (const r of renglones) {
      const completadas = r.bloques.map((b) => b.asignacion.fechaCompletado).filter(Boolean) as Fecha[];
      if (completadas.length) ultima.set(r.territorioId, completadas.sort()[completadas.length - 1]);
    }
    return { renglones };
  });
}

/** Años de servicio con movimiento, del más reciente al más antiguo. */
export function aniosConDatos(db: BaseDatos): number[] {
  const s = new Set(db.asignaciones.map((a) => a.anioServicio));
  return [...s].sort((a, b) => b - a);
}
