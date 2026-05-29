// Panel de administración

const PWD_DEFECTO = 'admin1234';

// Canal para notificar a la pantalla de sorteo de cambios en los datos
const canalUpdates = ('BroadcastChannel' in window) ? new BroadcastChannel('rifa-updates') : null;
function notificarCambio(tipo) {
  if (canalUpdates) canalUpdates.postMessage({ tipo, ts: Date.now() });
}

async function bootstrap() {
  let hashGuardado = await db.getConfig('adminPwdHash');
  if (!hashGuardado) {
    hashGuardado = await hashPassword(PWD_DEFECTO);
    await db.setConfig('adminPwdHash', hashGuardado);
  }
  const logo = await db.getConfig('logoBase64');
  if (logo) document.querySelectorAll('.logo').forEach(img => img.src = logo);

  // Sesión simple en sessionStorage
  const sesion = sessionStorage.getItem('adminAutenticado') === '1';
  if (sesion) mostrarAdmin(); else mostrarLogin();
}

function mostrarLogin() {
  document.getElementById('loginScreen').style.display = 'block';
  document.getElementById('adminScreen').style.display = 'none';
}

function mostrarAdmin() {
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('adminScreen').style.display = 'block';
  cambiarPanel('participantes');
}

async function intentarLogin(e) {
  e.preventDefault();
  const pwd = document.getElementById('inputPwd').value;
  const hash = await hashPassword(pwd);
  const guardado = await db.getConfig('adminPwdHash');
  const errEl = document.getElementById('errorLogin');
  if (hash === guardado) {
    sessionStorage.setItem('adminAutenticado', '1');
    errEl.textContent = '';
    mostrarAdmin();
  } else {
    errEl.textContent = 'Contraseña incorrecta';
  }
}

function cerrarSesion() {
  sessionStorage.removeItem('adminAutenticado');
  mostrarLogin();
  document.getElementById('inputPwd').value = '';
}

function cambiarPanel(nombre) {
  document.querySelectorAll('.admin-tabs button').forEach(b => b.classList.toggle('activa', b.dataset.tab === nombre));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('activo', p.id === 'panel-' + nombre));
  if (nombre === 'participantes') cargarPanelParticipantes();
  if (nombre === 'premios') cargarPanelPremios();
  if (nombre === 'ganadores') cargarPanelGanadores();
  if (nombre === 'config') cargarPanelConfig();
}

// ---------------- PARTICIPANTES ----------------
async function cargarPanelParticipantes() {
  const conteo = await db.countParticipantesPorRegion();
  const cont = document.getElementById('conteoParticipantes');
  const total = Object.values(conteo).reduce((s, n) => s + n, 0);
  cont.innerHTML = REGIONES.map(r => `
    <div class="rg">
      <div class="reg">${r}</div>
      <div class="num">${conteo[r] || 0}</div>
    </div>
  `).join('') + `
    <div class="rg" style="border-left-color: var(--naranja); background:#fff5e6">
      <div class="reg">TOTAL</div>
      <div class="num">${total}</div>
    </div>
  `;
}

async function manejarCargaCSV(file, modo) {
  const alertaEl = document.getElementById('alertaCarga');
  alertaEl.innerHTML = '';
  if (!file) return;
  try {
    const { texto, encoding } = await leerArchivoTextoAuto(file);
    const { participantes, errores } = parseParticipantesCSV(texto);
    if (participantes.length === 0) {
      alertaEl.innerHTML = `<div class="alerta error">No se cargaron participantes válidos. ${errores.slice(0, 3).join(' · ')}</div>`;
      return;
    }
    const agregados = await db.addParticipantes(participantes, modo);
    let msg = `<div class="alerta ok">✓ Se cargaron ${agregados} participantes (modo: ${modo === 'reemplazar' ? 'reemplazo' : 'agregar'}). Encoding detectado: <strong>${encoding}</strong>.</div>`;
    if (errores.length > 0) {
      msg += `<div class="alerta error">${errores.length} fila(s) con errores:<br>${errores.slice(0, 10).map(escapeHtml).join('<br>')}${errores.length > 10 ? '<br>...' : ''}</div>`;
    }
    alertaEl.innerHTML = msg;
    await cargarPanelParticipantes();
    notificarCambio('participantes-cargados');
  } catch (err) {
    alertaEl.innerHTML = `<div class="alerta error">Error: ${escapeHtml(err.message)}</div>`;
  }
}

async function exportarParticipantes() {
  const todos = await db.getParticipantes();
  if (todos.length === 0) { alert('No hay participantes.'); return; }
  const filas = [['Cedula', 'Nombre', 'Region', 'IdCentro', 'NombreCentro']];
  todos.forEach(p => filas.push([p.cedula, p.nombre, p.region, p.idCentro, p.nomCentro]));
  exportarCSV('participantes.csv', filas);
}

async function limpiarParticipantes() {
  if (!confirm('¿Eliminar TODOS los participantes? Esta acción no se puede deshacer.')) return;
  await db.clearParticipantes();
  await cargarPanelParticipantes();
  document.getElementById('alertaCarga').innerHTML = '<div class="alerta info">Lista de participantes vaciada.</div>';
  notificarCambio('participantes-limpiados');
}

// ---------------- PREMIOS ----------------
async function cargarPanelPremios() {
  const sel = document.getElementById('regionPremio');
  if (!sel.options.length) {
    sel.innerHTML = REGIONES.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
  }
  const region = sel.value || REGIONES[0];
  const premios = await db.getPremios(region);
  const tbody = document.getElementById('tbodyPremios');
  if (premios.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#888;padding:24px">Sin premios configurados para ${region}</td></tr>`;
  } else {
    tbody.innerHTML = premios.map(p => `
      <tr>
        <td>${p.imagen ? `<img src="${p.imagen}" class="thumb">` : '<span style="font-size:1.5em">🎁</span>'}</td>
        <td><strong>${escapeHtml(p.nombre)}</strong>${p.descripcion ? `<br><span style="color:#888;font-size:.85em">${escapeHtml(p.descripcion)}</span>` : ''}</td>
        <td>${p.cantidad}</td>
        <td>${p.orden || 0}</td>
        <td>
          <button class="btn btn-secundario" data-edit="${p.id}">✎</button>
          <button class="btn btn-rojo" data-del="${p.id}">🗑</button>
        </td>
      </tr>
    `).join('');
    tbody.querySelectorAll('button[data-del]').forEach(b => b.addEventListener('click', async () => {
      if (confirm('¿Eliminar este premio?')) {
        await db.deletePremio(parseInt(b.dataset.del));
        cargarPanelPremios();
        notificarCambio('premio-eliminado');
      }
    }));
    tbody.querySelectorAll('button[data-edit]').forEach(b => b.addEventListener('click', async () => {
      const all = await db.getPremios();
      const p = all.find(x => x.id === parseInt(b.dataset.edit));
      if (p) abrirEditorPremio(p);
    }));
  }
}

function abrirEditorPremio(premio = null) {
  const editor = document.getElementById('editorPremio');
  editor.style.display = 'block';
  // Poblar el selector de región del editor si está vacío
  const selRegEditor = document.getElementById('premioRegion');
  if (!selRegEditor.options.length) {
    selRegEditor.innerHTML = REGIONES.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
  }
  // Por defecto, usa la región actualmente filtrada en la lista
  const regionActual = premio ? premio.region : document.getElementById('regionPremio').value;
  selRegEditor.value = regionActual;

  document.getElementById('premioId').value = premio ? premio.id : '';
  document.getElementById('premioNombre').value = premio ? premio.nombre : '';
  document.getElementById('premioDesc').value = premio ? (premio.descripcion || '') : '';
  document.getElementById('premioCantidad').value = premio ? premio.cantidad : 1;
  document.getElementById('premioOrden').value = premio ? (premio.orden || 0) : 0;
  document.getElementById('premioImgPreview').innerHTML = premio && premio.imagen
    ? `<img src="${premio.imagen}" style="max-width:120px;max-height:120px;border-radius:8px">` : '';
  document.getElementById('premioImgPreview').dataset.base64 = premio && premio.imagen ? premio.imagen : '';
  document.getElementById('tituloEditor').textContent = premio ? 'Editar premio' : 'Nuevo premio';
  document.getElementById('premioImg').value = '';
  editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function cerrarEditorPremio() {
  document.getElementById('editorPremio').style.display = 'none';
}

async function guardarPremio() {
  const region = document.getElementById('premioRegion').value;
  const nombre = document.getElementById('premioNombre').value.trim();
  const descripcion = document.getElementById('premioDesc').value.trim();
  const cantidad = parseInt(document.getElementById('premioCantidad').value) || 1;
  const orden = parseInt(document.getElementById('premioOrden').value) || 0;
  const imagen = document.getElementById('premioImgPreview').dataset.base64 || null;
  const idStr = document.getElementById('premioId').value;
  if (!nombre) { alert('El nombre es obligatorio'); return; }
  if (!region || !REGIONES.includes(region)) { alert('Selecciona una región válida'); return; }

  const premio = { region, nombre, descripcion, cantidad, orden, imagen };
  if (idStr) {
    premio.id = parseInt(idStr);
    await db.updatePremio(premio);
  } else {
    await db.addPremio(premio);
  }
  // Mostrar la región del premio recién guardado para verificación
  document.getElementById('regionPremio').value = region;
  cerrarEditorPremio();
  cargarPanelPremios();
  notificarCambio('premio-guardado');
}

async function manejarImagenPremio(file) {
  if (!file) return;
  const b64 = await fileToBase64(file);
  document.getElementById('premioImgPreview').innerHTML = `<img src="${b64}" style="max-width:120px;max-height:120px;border-radius:8px">`;
  document.getElementById('premioImgPreview').dataset.base64 = b64;
}

// ---------------- GANADORES ----------------
async function cargarPanelGanadores() {
  const filtro = document.getElementById('filtroGanadores')?.value || '';
  const ganadores = await db.getGanadores(filtro || null);
  const tbody = document.getElementById('tbodyGanadores');
  if (!document.getElementById('filtroGanadores').options.length) {
    document.getElementById('filtroGanadores').innerHTML =
      `<option value="">Todas las regiones</option>` +
      REGIONES.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
    document.getElementById('filtroGanadores').value = filtro;
  }
  if (ganadores.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#888;padding:24px">Aún no hay ganadores</td></tr>`;
    return;
  }
  ganadores.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
  tbody.innerHTML = ganadores.map((g, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${escapeHtml(g.cedula)}</td>
      <td><strong>${escapeHtml(g.nombre)}</strong></td>
      <td>${escapeHtml(g.region)}</td>
      <td>${escapeHtml(g.nomCentro || '')}</td>
      <td><strong style="color:var(--naranja)">${escapeHtml(g.premioNombre)}</strong></td>
    </tr>
  `).join('');
}

async function exportarGanadores() {
  const filtro = document.getElementById('filtroGanadores').value || '';
  const ganadores = await db.getGanadores(filtro || null);
  if (ganadores.length === 0) { alert('No hay ganadores.'); return; }
  const filas = [['#', 'Cedula', 'Nombre', 'Region', 'IdCentro', 'NombreCentro', 'Premio', 'Fecha']];
  ganadores.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
  ganadores.forEach((g, i) => filas.push([i + 1, g.cedula, g.nombre, g.region, g.idCentro, g.nomCentro, g.premioNombre, new Date(g.fecha).toLocaleString()]));
  exportarCSV(`ganadores${filtro ? '_' + filtro : ''}.csv`, filas);
}

async function resetearGanadoresRegion() {
  const sel = document.getElementById('resetRegion').value;
  if (!sel) { alert('Selecciona una región'); return; }
  if (!confirm(`¿Borrar los ganadores de la región ${sel}? Esto permitirá volver a sortearla.`)) return;
  await db.clearGanadoresRegion(sel);
  cargarPanelGanadores();
  notificarCambio('ganadores-reset-region');
  alert(`Ganadores de ${sel} borrados.`);
}

async function resetearTodosGanadores() {
  if (!confirm('¿Borrar TODOS los ganadores de TODAS las regiones?')) return;
  await db.clearGanadores();
  cargarPanelGanadores();
  notificarCambio('ganadores-reset-all');
  alert('Todos los ganadores fueron borrados.');
}

// ---------------- CONFIG ----------------
async function cargarPanelConfig() {
  const sel = document.getElementById('resetRegion');
  if (sel && !sel.options.length) {
    sel.innerHTML = `<option value="">— elegir región —</option>` +
      REGIONES.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
  }
  const logo = await db.getConfig('logoBase64');
  document.getElementById('logoPreview').innerHTML = logo
    ? `<img src="${logo}" style="max-height:80px">`
    : `<span style="color:#888">Sin logo personalizado</span>`;
}

async function cambiarPassword() {
  const nueva = document.getElementById('nuevaPwd').value;
  const conf = document.getElementById('confPwd').value;
  if (!nueva || nueva.length < 4) { alert('Mínimo 4 caracteres'); return; }
  if (nueva !== conf) { alert('Las contraseñas no coinciden'); return; }
  const hash = await hashPassword(nueva);
  await db.setConfig('adminPwdHash', hash);
  document.getElementById('nuevaPwd').value = '';
  document.getElementById('confPwd').value = '';
  alert('Contraseña actualizada.');
}

async function manejarCargaLogo(file) {
  if (!file) return;
  const b64 = await fileToBase64(file);
  await db.setConfig('logoBase64', b64);
  document.getElementById('logoPreview').innerHTML = `<img src="${b64}" style="max-height:80px">`;
  document.querySelectorAll('.logo').forEach(img => img.src = b64);
  alert('Logo actualizado. Se aplicará en toda la app.');
}

async function resetearTodo() {
  const txt = prompt('Escribe BORRAR para confirmar el reseteo TOTAL (participantes, premios y ganadores).');
  if (txt !== 'BORRAR') return;
  await db.resetTodo();
  alert('Todo borrado. La página se recargará.');
  location.reload();
}

async function exportarBackup() {
  const idb = await db.open();
  const backup = { participantes: [], premios: [], ganadores: [], config: [] };
  for (const store of ['participantes', 'premios', 'ganadores', 'config']) {
    const tx = idb.transaction(store, 'readonly');
    const s = tx.objectStore(store);
    await new Promise(res => {
      const cur = s.openCursor();
      cur.onsuccess = (e) => {
        const c = e.target.result;
        if (c) { backup[store].push(c.value); c.continue(); } else res();
      };
    });
  }
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `backup-rifa-${new Date().toISOString().split('T')[0]}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importarBackup(file) {
  if (!file) return;
  if (!confirm('Importar reemplazará TODO el contenido actual. ¿Continuar?')) return;
  try {
    const txt = await file.text();
    const backup = JSON.parse(txt);
    await db.resetTodo();
    const idb = await db.open();
    for (const store of ['participantes', 'premios', 'ganadores', 'config']) {
      if (!backup[store]) continue;
      const tx = idb.transaction(store, 'readwrite');
      const s = tx.objectStore(store);
      for (const item of backup[store]) s.put(item);
      await new Promise(res => { tx.oncomplete = res; });
    }
    alert('Backup importado correctamente. Recargando...');
    location.reload();
  } catch (e) {
    alert('Error al importar: ' + e.message);
  }
}

// ---------------- INIT ----------------
document.addEventListener('DOMContentLoaded', () => {
  bootstrap();

  document.getElementById('formLogin').addEventListener('submit', intentarLogin);
  document.getElementById('btnSalir').addEventListener('click', cerrarSesion);
  document.querySelectorAll('.admin-tabs button').forEach(b => b.addEventListener('click', () => cambiarPanel(b.dataset.tab)));

  // Participantes
  document.getElementById('btnCargarReemplazar').addEventListener('click', () => {
    const f = document.getElementById('archivoCSV').files[0];
    manejarCargaCSV(f, 'reemplazar');
  });
  document.getElementById('btnCargarAgregar').addEventListener('click', () => {
    const f = document.getElementById('archivoCSV').files[0];
    manejarCargaCSV(f, 'agregar');
  });
  document.getElementById('btnExportarParticipantes').addEventListener('click', exportarParticipantes);
  document.getElementById('btnLimpiarParticipantes').addEventListener('click', limpiarParticipantes);

  // Premios
  document.getElementById('regionPremio').addEventListener('change', cargarPanelPremios);
  document.getElementById('btnNuevoPremio').addEventListener('click', () => abrirEditorPremio(null));
  document.getElementById('btnGuardarPremio').addEventListener('click', guardarPremio);
  document.getElementById('btnCancelarPremio').addEventListener('click', cerrarEditorPremio);
  document.getElementById('premioImg').addEventListener('change', (e) => manejarImagenPremio(e.target.files[0]));

  // Ganadores
  document.getElementById('filtroGanadores').addEventListener('change', cargarPanelGanadores);
  document.getElementById('btnExportarGanadores').addEventListener('click', exportarGanadores);
  document.getElementById('btnResetGanadoresRegion').addEventListener('click', resetearGanadoresRegion);
  document.getElementById('btnResetGanadoresAll').addEventListener('click', resetearTodosGanadores);

  // Config
  document.getElementById('btnCambiarPwd').addEventListener('click', cambiarPassword);
  document.getElementById('archivoLogo').addEventListener('change', (e) => manejarCargaLogo(e.target.files[0]));
  document.getElementById('btnExportarBackup').addEventListener('click', exportarBackup);
  document.getElementById('archivoBackup').addEventListener('change', (e) => importarBackup(e.target.files[0]));
  document.getElementById('btnResetTodo').addEventListener('click', resetearTodo);
  document.getElementById('btnDiagnostico').addEventListener('click', verDiagnostico);
  document.getElementById('btnNormalizarRegiones').addEventListener('click', normalizarRegionesPremios);
});

// ---------------- DIAGNÓSTICO ----------------
async function verDiagnostico() {
  const todosPremios = await db.getAllPremiosRaw();
  const conteoP = await db.countParticipantesPorRegion();
  const ganadores = await db.getGanadores();

  const lineas = [];
  lineas.push('========== ENTORNO ==========');
  lineas.push(`  URL:      ${location.href}`);
  lineas.push(`  Origen:   ${location.origin}`);
  lineas.push(`  Protocol: ${location.protocol}`);
  const advProto = location.protocol === 'file:'
    ? '  ⚠️ ESTÁS USANDO file:// — Chrome puede AISLAR el IndexedDB entre archivos!\n     Solución: usa "INICIAR RIFA.bat" para servir por http://localhost:8080/'
    : '  ✓ Sirviendo por HTTP — IndexedDB se comparte correctamente entre páginas';
  lineas.push(advProto);

  lineas.push('\n========== REGIONES VÁLIDAS ==========');
  REGIONES.forEach(r => lineas.push(`  • "${r}"`));

  lineas.push('\n========== PARTICIPANTES POR REGIÓN ==========');
  Object.entries(conteoP).forEach(([r, n]) => lineas.push(`  ${r}: ${n}`));

  lineas.push(`\n========== PREMIOS EN BASE DE DATOS (${todosPremios.length} total) ==========`);
  if (todosPremios.length === 0) {
    lineas.push('  (ninguno)');
  } else {
    todosPremios.forEach(p => {
      const reconoceRegion = REGIONES.includes(p.region);
      const marca = reconoceRegion ? '✓' : '⚠️ NO RECONOCIDA';
      lineas.push(`  ${marca} ID:${p.id} | nombre:"${p.nombre}" | region:"${p.region}" (largo: ${(p.region || '').length}) | cantidad:${p.cantidad}`);
    });
  }

  lineas.push(`\n========== GANADORES (${ganadores.length} total) ==========`);
  if (ganadores.length === 0) lineas.push('  (ninguno)');
  else ganadores.forEach(g => lineas.push(`  ${g.region} → ${g.nombre} (${g.cedula}) ganó "${g.premioNombre}"`));

  lineas.push('\n========== AGRUPACIÓN PREMIOS POR REGIÓN ==========');
  for (const r of REGIONES) {
    const pp = await db.getPremios(r);
    const total = pp.reduce((s, p) => s + (p.cantidad || 0), 0);
    lineas.push(`  ${r}: ${pp.length} premios distintos / ${total} unidades totales`);
  }

  const out = document.getElementById('salidaDiagnostico');
  out.style.display = 'block';
  out.textContent = lineas.join('\n');
}

async function normalizarRegionesPremios() {
  const todos = await db.getAllPremiosRaw();
  let arreglados = 0;
  let imposibles = [];
  for (const p of todos) {
    const norm = normalizarRegion(p.region);
    if (norm && norm !== p.region) {
      p.region = norm;
      await db.updatePremio(p);
      arreglados++;
    } else if (!norm) {
      imposibles.push(`ID ${p.id} ("${p.nombre}"): región "${p.region}" no se pudo normalizar`);
    }
  }
  let msg = `✓ ${arreglados} premio(s) corregido(s).`;
  if (imposibles.length > 0) {
    msg += `\n\n⚠️ ${imposibles.length} premio(s) con región no reconocida (edita manualmente):\n` + imposibles.join('\n');
  }
  alert(msg);
  cargarPanelPremios();
  verDiagnostico();
  notificarCambio('regiones-normalizadas');
}
