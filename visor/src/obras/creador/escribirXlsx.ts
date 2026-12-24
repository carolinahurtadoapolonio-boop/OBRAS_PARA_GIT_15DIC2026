// Copia del escritor de Excel del SIG SOBSE (módulo de predios: src/utils/xlsx/escribirXlsx.ts, 4 nov 2026),
// traída al visor de Obras el 9 nov 2026 para el Excel del «Crear reporte». Sin cambios de lógica.
/**
 * Escritor mínimo de Excel (.xlsx) sin librerías nuevas (2026-11-04). Arma
 * el paquete OOXML a mano y lo comprime con `fflate`, que ya está en el
 * proyecto. Cubre lo que necesita un reporte institucional:
 * - varias hojas;
 * - tipografía Arial y encabezado guinda;
 * - formatos de número (entero, moneda, porcentaje);
 * - ajuste de texto, anchos de columna y altos de renglón;
 * - paneles fijos y autofiltro;
 * - fórmulas, que Excel calcula al abrir (`fullCalcOnLoad`).
 */
import { strToU8, zipSync } from 'fflate';

export type EstiloCelda = 'normal' | 'encabezado' | 'titulo' | 'subtitulo' | 'nota' | 'negrita' | 'aviso' | 'alerta';
export type FormatoCelda = 'general' | 'entero' | 'moneda' | 'porcentaje';
export interface Celda {
  /** Valor: texto o número. Se ignora si hay fórmula. */
  v?: string | number | null;
  /** Fórmula sin el «=» inicial (p. ej. `SUM(B2:B9)`). */
  f?: string;
  estilo?: EstiloCelda;
  formato?: FormatoCelda;
  ajustar?: boolean;
}
export type ValorCelda = Celda | string | number | null | undefined;
export interface HojaXlsx {
  nombre: string;
  filas: ValorCelda[][];
  /** Ancho de cada columna, en caracteres. */
  anchos?: number[];
  /** Alto de renglones concretos (número de renglón desde 1 → puntos). */
  altos?: Record<number, number>;
  /** Renglones y columnas fijos al desplazarse. */
  congelar?: { filas: number; columnas: number };
  /** Autofiltro sobre el primer renglón, en todas las columnas con encabezado. */
  filtro?: boolean;
}

const GUINDA = 'FF691C32';
const FUENTES = [
  '<font><sz val="10"/><name val="Arial"/></font>',
  '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>',
  `<font><b/><sz val="14"/><color rgb="${GUINDA}"/><name val="Arial"/></font>`,
  '<font><b/><sz val="11"/><name val="Arial"/></font>',
  '<font><sz val="9"/><color rgb="FF5F5357"/><name val="Arial"/></font>',
  '<font><b/><sz val="10"/><name val="Arial"/></font>',
  '<font><b/><sz val="11"/><color rgb="FFB45309"/><name val="Arial"/></font>',
];
const FONDOS = [
  '<fill><patternFill patternType="none"/></fill>',
  '<fill><patternFill patternType="gray125"/></fill>',
  `<fill><patternFill patternType="solid"><fgColor rgb="${GUINDA}"/><bgColor indexed="64"/></patternFill></fill>`,
  '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF4D6"/><bgColor indexed="64"/></patternFill></fill>',
];
const ESTILO: Record<EstiloCelda, { fuente: number; fondo: number; ajustar?: boolean }> = {
  normal: { fuente: 0, fondo: 0 },
  encabezado: { fuente: 1, fondo: 2, ajustar: true },
  titulo: { fuente: 2, fondo: 0 },
  subtitulo: { fuente: 3, fondo: 0 },
  nota: { fuente: 4, fondo: 0 },
  negrita: { fuente: 5, fondo: 0 },
  aviso: { fuente: 0, fondo: 3 },
  alerta: { fuente: 6, fondo: 0 },
};
/** 3 y 9 son formatos de Excel ya incluidos; 164 es propio (moneda sin decimales, cero como guion).
 *  165 es propio (26 nov 2026): porcentaje con decimales para que 99.9 % no se vea 100 %; un porcentaje entero sigue con 9 («0%»). */
const FORMATO: Record<FormatoCelda, number> = { general: 0, entero: 3, moneda: 164, porcentaje: 9 };
const PORCENTAJE_DECIMAL = 165;
const conDecimales = (c: Celda) => c.formato === 'porcentaje' && typeof c.v === 'number' && Math.round(c.v * 10000) % 100 !== 0;

const escaparXml = (texto: string) => texto
  // Caracteres de control que XML no admite.
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Letra de columna de Excel: 1 → A, 27 → AA. */
export function letraColumna(n: number): string {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

/** Nombre de hoja válido para Excel (máx. 31 caracteres, sin []:*?/\). */
export function nombreHojaValido(nombre: string): string {
  return nombre.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Hoja';
}

export function escribirXlsx(hojas: HojaXlsx[]): Uint8Array {
  // Estilos de celda: uno por combinación usada (estilo, formato, ajuste).
  const xfs: string[] = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const indiceXf = new Map<string, number>([['normal|general|0', 0]]);
  const xfDe = (c: Celda): number => {
    const estilo = ESTILO[c.estilo ?? 'normal'];
    const decimal = conDecimales(c);
    const formato = decimal ? PORCENTAJE_DECIMAL : FORMATO[c.formato ?? 'general'];
    const ajustar = c.ajustar ?? estilo.ajustar ?? false;
    const clave = `${c.estilo ?? 'normal'}|${c.formato ?? 'general'}${decimal ? '.' : ''}|${ajustar ? 1 : 0}`;
    const hecho = indiceXf.get(clave);
    if (hecho !== undefined) return hecho;
    const alineacion = ajustar ? '<alignment vertical="top" wrapText="1"/>' : '<alignment vertical="top"/>';
    xfs.push(`<xf numFmtId="${formato}" fontId="${estilo.fuente}" fillId="${estilo.fondo}" borderId="0" xfId="0" applyFont="1"${estilo.fondo ? ' applyFill="1"' : ''}${formato ? ' applyNumberFormat="1"' : ''} applyAlignment="1">${alineacion}</xf>`);
    indiceXf.set(clave, xfs.length - 1);
    return xfs.length - 1;
  };

  const hojasXml = hojas.map(hoja => {
    const renglones = hoja.filas.map((fila, i) => {
      const r = i + 1;
      const celdas = fila.map((crudo, j) => {
        if (crudo === null || crudo === undefined || crudo === '') return '';
        const c: Celda = typeof crudo === 'object' ? crudo : { v: crudo };
        const ref = `${letraColumna(j + 1)}${r}`;
        const s = xfDe(c);
        const atr = `r="${ref}"${s ? ` s="${s}"` : ''}`;
        if (c.f) return `<c ${atr}><f>${escaparXml(c.f)}</f></c>`;
        if (c.v === null || c.v === undefined || c.v === '') return s ? `<c ${atr}/>` : '';
        if (typeof c.v === 'number') return Number.isFinite(c.v) ? `<c ${atr}><v>${c.v}</v></c>` : '';
        return `<c ${atr} t="inlineStr"><is><t xml:space="preserve">${escaparXml(c.v)}</t></is></c>`;
      }).join('');
      const alto = hoja.altos?.[r];
      return `<row r="${r}"${alto ? ` ht="${alto}" customHeight="1"` : ''}>${celdas}</row>`;
    }).join('');
    const { filas: fijasF = 0, columnas: fijasC = 0 } = hoja.congelar ?? {};
    const panel = fijasF || fijasC
      ? `<pane${fijasC ? ` xSplit="${fijasC}"` : ''}${fijasF ? ` ySplit="${fijasF}"` : ''} topLeftCell="${letraColumna(fijasC + 1)}${fijasF + 1}" activePane="${fijasF && fijasC ? 'bottomRight' : fijasF ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
      : '';
    const columnas = hoja.anchos?.length
      ? `<cols>${hoja.anchos.map((ancho, i) => `<col min="${i + 1}" max="${i + 1}" width="${ancho}" customWidth="1"/>`).join('')}</cols>`
      : '';
    const totalColumnas = hoja.filas[0]?.length ?? 0;
    const filtro = hoja.filtro && totalColumnas && hoja.filas.length > 1
      ? `<autoFilter ref="A1:${letraColumna(totalColumnas)}${hoja.filas.length}"/>`
      : '';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<sheetViews><sheetView workbookViewId="0">${panel}</sheetView></sheetViews>`
      + '<sheetFormatPr defaultRowHeight="13"/>'
      + columnas
      + `<sheetData>${renglones}</sheetData>`
      + filtro
      + '</worksheet>';
  });

  const nombres = hojas.map(h => nombreHojaValido(h.nombre));
  const archivos: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '</Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      + '</Relationships>'),
    'xl/workbook.xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<sheets>${nombres.map((n, i) => `<sheet name="${escaparXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>`
      + '<calcPr calcId="191029" fullCalcOnLoad="1"/>'
      + '</workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
      + '</Relationships>'),
  };
  hojasXml.forEach((xml, i) => { archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(xml); });
  // Los estilos se escriben al final: las hojas ya registraron las combinaciones que usan.
  archivos['xl/styles.xml'] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0;(&quot;$&quot;#,##0);&quot;-&quot;"/><numFmt numFmtId="165" formatCode="0.0#%"/></numFmts>'
    + `<fonts count="${FUENTES.length}">${FUENTES.join('')}</fonts>`
    + `<fills count="${FONDOS.length}">${FONDOS.join('')}</fills>`
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
    + '</styleSheet>');
  return zipSync(archivos, { level: 6 });
}

/** Descarga un .xlsx en el navegador. */
export function descargarXlsx(nombreArchivo: string, hojas: HojaXlsx[]): void {
  const bytes = escribirXlsx(hojas);
  const blob = new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombreArchivo.endsWith('.xlsx') ? nombreArchivo : `${nombreArchivo}.xlsx`;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
