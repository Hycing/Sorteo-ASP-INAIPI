// Utilidades: parseo CSV, normalización de regiones, helpers

const REGION_ALIAS = {
  'sur': 'Sur',
  'norte oriental': 'Norte Oriental',
  'norteoriental': 'Norte Oriental',
  'norte-oriental': 'Norte Oriental',
  'norte occidental': 'Norte Occidental',
  'norteoccidental': 'Norte Occidental',
  'norte ocidental': 'Norte Occidental',
  'noroccidental': 'Norte Occidental',
  'norte-occidental': 'Norte Occidental',
  'este': 'Este',
  'metropolitana': 'Metropolitana',
  'metro': 'Metropolitana',
  'sede': 'Sede',
  'sede central': 'Sede',
  'sedecentral': 'Sede',
};

function quitarAcentos(s) {
  // Quita marcas diacríticas combinantes (rango U+0300 - U+036F)
  return (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function normalizarRegion(raw) {
  if (!raw) return null;
  const k = quitarAcentos(raw.toString().trim().toLowerCase()).replace(/\s+/g, ' ');
  return REGION_ALIAS[k] || REGION_ALIAS[k.replace(/\s/g, '')] || null;
}

// Parser CSV simple que soporta comas dentro de comillas
function parseCSV(texto) {
  const filas = [];
  let i = 0;
  let campo = '';
  let fila = [];
  let dentroComillas = false;
  while (i < texto.length) {
    const c = texto[i];
    if (dentroComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i += 2; continue; }
        dentroComillas = false; i++; continue;
      }
      campo += c; i++; continue;
    }
    if (c === '"') { dentroComillas = true; i++; continue; }
    if (c === ',' || c === ';' || c === '\t') { fila.push(campo); campo = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; i++; continue; }
    campo += c; i++;
  }
  if (campo.length > 0 || fila.length > 0) { fila.push(campo); filas.push(fila); }
  return filas.filter(f => f.some(c => c && c.trim().length > 0));
}

function detectarSeparadorYParsear(texto) {
  // Intenta autodetectar el separador (coma, punto y coma o tab)
  const muestra = texto.split('\n').slice(0, 5).join('\n');
  const cnt = (sep) => (muestra.match(new RegExp('\\' + sep, 'g')) || []).length;
  // Reescribimos manualmente porque parseCSV ya soporta los 3
  return parseCSV(texto);
}

// Lee un File como texto detectando el encoding (BOM UTF-8/16, fallback a Windows-1252 ANSI)
// Excel suele exportar CSV en Windows-1252 — sin esto, los acentos y ñ se rompen.
async function leerArchivoTextoAuto(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);

  // 1) UTF-8 con BOM (EF BB BF)
  if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    return { texto: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'UTF-8 (BOM)' };
  }
  // 2) UTF-16 LE con BOM (FF FE)
  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
    return { texto: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'UTF-16 LE' };
  }
  // 3) UTF-16 BE con BOM (FE FF)
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
    return { texto: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'UTF-16 BE' };
  }
  // 4) Intentar UTF-8 estricto. Si el archivo tiene bytes inválidos para UTF-8
  //    (típico de CSV exportado por Excel en Windows), TextDecoder con fatal:true
  //    lanza error y caemos a Windows-1252.
  try {
    const texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { texto, encoding: 'UTF-8' };
  } catch (_) {
    return { texto: new TextDecoder('windows-1252').decode(bytes), encoding: 'Windows-1252 (ANSI)' };
  }
}

function parseParticipantesCSV(texto) {
  const filas = detectarSeparadorYParsear(texto);
  if (filas.length < 2) throw new Error('El archivo está vacío o no tiene encabezados');
  const headers = filas[0].map(h => quitarAcentos(h.trim().toLowerCase()).replace(/\s+/g, ''));
  const idx = {
    cedula: headers.findIndex(h => h.includes('cedula') || h === 'id'),
    nombre: headers.findIndex(h => h.includes('nombre') && !h.includes('centro')),
    region: headers.findIndex(h => h.includes('region')),
    idcentro: headers.findIndex(h => h.includes('iddel') || h === 'idcentro' || h === 'idcentros'),
    nomcentro: headers.findIndex(h => h.includes('nombredel') || h === 'nombrecentro' || (h.includes('centro') && h.includes('nombre'))),
  };
  if (idx.cedula < 0) throw new Error('No se encontró la columna "Cedula"');
  if (idx.nombre < 0) throw new Error('No se encontró la columna "Nombre"');
  if (idx.region < 0) throw new Error('No se encontró la columna "Region"');

  const participantes = [];
  const errores = [];
  for (let r = 1; r < filas.length; r++) {
    const fila = filas[r];
    const cedula = (fila[idx.cedula] || '').toString().trim();
    const nombre = (fila[idx.nombre] || '').toString().trim();
    const regionRaw = (fila[idx.region] || '').toString().trim();
    const region = normalizarRegion(regionRaw);
    const idCentro = idx.idcentro >= 0 ? (fila[idx.idcentro] || '').toString().trim() : '';
    const nomCentro = idx.nomcentro >= 0 ? (fila[idx.nomcentro] || '').toString().trim() : '';

    if (!cedula || !nombre) { errores.push(`Fila ${r + 1}: cédula o nombre vacío`); continue; }
    if (!region) { errores.push(`Fila ${r + 1}: región "${regionRaw}" no reconocida`); continue; }

    participantes.push({
      cedula,
      nombre,
      region,
      idCentro,
      nomCentro,
    });
  }
  return { participantes, errores };
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}

// Hash simple para contraseña (no es seguridad real, solo para evitar acceso casual)
async function hashPassword(pw) {
  const enc = new TextEncoder().encode(pw);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function escapeHtml(s) {
  return (s || '').toString().replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function exportarCSV(filename, filas) {
  const csv = filas.map(f => f.map(c => {
    const s = (c == null ? '' : c.toString());
    if (/[",\n;]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
