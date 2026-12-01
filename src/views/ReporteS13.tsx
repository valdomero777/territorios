import { useMemo, useState } from "react";
import {
  BLOQUES_S13,
  RENGLONES_S13,
  REVISION_VIGENTE,
  anioServicioDe,
  fechaHojaS13,
  hojasS13,
  rangosS13,
  revisionesDelAnio,
  totalTerritoriosDe,
} from "../domain/s13";
import type { HojaS13, RenglonS13 } from "../domain/s13";
import { hoy } from "../domain/fechas";
import { useApp } from "../hooks/useApp";

/**
 * Réplica del formato «S-13 · Registro de asignación de territorio» tal como
 * la congregación lo lleva en Word: misma hoja A4, mismos márgenes, anchos de
 * columna, grosores de línea, tipos y tamaños de letra. Las medidas salen de la
 * plantilla .docx (ver `index.css`, sección S-13); si se cambia algo aquí, la
 * hoja impresa deja de ser idéntica a la de papel.
 *
 * Cada hoja tiene 20 renglones (1-20, 21-40…) y cuatro bloques por territorio;
 * cuando un territorio necesita un quinto bloque se empieza hoja nueva, como
 * en papel (ver `hojasS13`). Si el año de servicio cruzó un cambio de mapa, las
 * hojas de cada numeración van aparte: no se mezcla el territorio 4 del mapa
 * viejo con el 4 del nuevo.
 */

/** En la plantilla los nombres van a 10 pt y bajan a 8 pt cuando no caben. */
const NOMBRE_LARGO = 15;

export function ReporteS13() {
  const { db } = useApp();
  const [anio, setAnio] = useState(anioServicioDe(hoy()));
  const [rango, setRango] = useState(0);
  const [elegida, setRevision] = useState(REVISION_VIGENTE);

  const anios = useMemo(() => {
    const s = new Set(db.asignaciones.map((a) => a.anioServicio));
    s.add(anioServicioDe(hoy()));
    return [...s].sort((a, b) => b - a);
  }, [db.asignaciones]);

  const revisiones = useMemo(() => revisionesDelAnio(db, anio), [db, anio]);
  const revision = revisiones.includes(elegida) ? elegida : revisiones[0];
  const rangos = useMemo(() => rangosS13(totalTerritoriosDe(db, revision)), [db, revision]);
  const r = rangos[Math.min(rango, rangos.length - 1)] ?? { nombre: "1-20", desde: 1, hasta: 20 };
  const hojas = useMemo(
    () => hojasS13(db, anio, r.desde, r.hasta, revision),
    [db, anio, r.desde, r.hasta, revision],
  );

  return (
    <>
      <div className="fila entre no-imprimir">
        <div>
          <h2>Registro de asignación de territorio (S-13)</h2>
          <p className="chico suave" style={{ margin: 0 }}>
            Año de servicio {anio}, territorios {r.nombre}
            {revisiones.length > 1 ? ` del mapa ${revision}` : ""}:{" "}
            {hojas.length === 1 ? "1 hoja" : `${hojas.length} hojas`}.
          </p>
        </div>
        <div className="fila">
          <label className="fila chico suave" style={{ gap: 6 }}>
            Año de servicio
            <select className="btn chico" value={anio} onChange={(e) => setAnio(Number(e.target.value))}>
              {anios.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          {revisiones.length > 1 && (
            <label className="fila chico suave" style={{ gap: 6 }}>
              Mapa
              <select
                className="btn chico"
                value={revision}
                onChange={(e) => {
                  setRevision(e.target.value);
                  setRango(0);
                }}
              >
                {revisiones.map((x) => (
                  <option key={x} value={x}>{x === REVISION_VIGENTE ? `${x} (vigente)` : x}</option>
                ))}
              </select>
            </label>
          )}
          <label className="fila chico suave" style={{ gap: 6 }}>
            Territorios
            <select
              className="btn chico"
              value={Math.min(rango, rangos.length - 1)}
              onChange={(e) => setRango(Number(e.target.value))}
            >
              {rangos.map((x, i) => <option key={x.nombre} value={i}>{x.nombre}</option>)}
            </select>
          </label>
          <button className="btn primario" onClick={() => window.print()}>Imprimir</button>
        </div>
      </div>

      <p className="chico suave no-imprimir" style={{ margin: 0 }}>
        Se imprime en A4 vertical, una hoja por página, igual que el formato en Word. Desde el
        diálogo de impresión puedes guardarlo como PDF (márgenes: «Ninguno»).
      </p>

      <div className="hojas-s13">
        {hojas.map((h, i) => (
          <Hoja key={i} hoja={h} anio={anio} />
        ))}
      </div>
    </>
  );
}

function Hoja({ hoja, anio }: { hoja: HojaS13; anio: number }) {
  // La hoja siempre lleva 20 renglones; los que sobran quedan en blanco.
  const renglones: (RenglonS13 | null)[] = [
    ...hoja.renglones,
    ...Array.from({ length: Math.max(0, RENGLONES_S13 - hoja.renglones.length) }, () => null),
  ];
  return (
    <section className="hoja-s13">
      <h1 className="s13-titulo">REGISTRO DE ASIGNACIÓN DE TERRITORIO</h1>
      <div className="s13-anio">
        <span className="s13-anio-rotulo">Año de servicio:</span>
        <span className="s13-anio-valor">{anio}</span>
      </div>

      <table className="s13">
        <colgroup>
          <col className="s13-c-num" />
          <col className="s13-c-ultima" />
          {Array.from({ length: BLOQUES_S13 * 2 }, (_, i) => <col key={i} className="s13-c-fecha" />)}
        </colgroup>
        <thead>
          <tr className="s13-enc1">
            <th rowSpan={2} className="s13-num">Núm. de terr.</th>
            <th rowSpan={2} className="s13-ultima">Última fecha en que se completó*</th>
            {Array.from({ length: BLOQUES_S13 }, (_, i) => (
              <th key={i} colSpan={2} className="s13-ini">Asignado a</th>
            ))}
          </tr>
          <tr className="s13-enc2">
            {Array.from({ length: BLOQUES_S13 }, (_, i) => [
              <th key={`a${i}`} className="s13-ini">Fecha en que se asignó</th>,
              <th key={`c${i}`}>Fecha en que se completó</th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {renglones.map((f, k) => {
            const clave = f?.territorioId ?? `vacio-${k}`;
            return [
              <tr key={`n-${clave}`} className="s13-nombres">
                <td rowSpan={2} className="s13-num">{f?.territorioId ?? ""}</td>
                <td rowSpan={2} className="s13-ultima">{fechaHojaS13(f?.ultimaVezCompletado)}</td>
                {Array.from({ length: BLOQUES_S13 }, (_, i) => {
                  const nombre = (f?.bloques[i]?.persona?.nombre ?? "").toUpperCase();
                  return (
                    <td
                      key={i}
                      colSpan={2}
                      className={`s13-ini s13-persona${nombre.length > NOMBRE_LARGO ? " s13-largo" : ""}`}
                    >
                      {nombre}
                    </td>
                  );
                })}
              </tr>,
              <tr key={`f-${clave}`} className="s13-fechas">
                {Array.from({ length: BLOQUES_S13 }, (_, i) => [
                  <td key={`a${i}`} className="s13-ini">
                    {fechaHojaS13(f?.bloques[i]?.asignacion.fechaAsignacion)}
                  </td>,
                  <td key={`c${i}`}>{fechaHojaS13(f?.bloques[i]?.asignacion.fechaCompletado)}</td>,
                ])}
              </tr>,
            ];
          })}
        </tbody>
      </table>

      <p className="s13-nota">
        *Cuando comience una nueva página, anote en esta columna la última fecha en que los
        territorios se completaron.
      </p>
      <p className="s13-pie">S-13-S&nbsp;&nbsp;1/22</p>
    </section>
  );
}
