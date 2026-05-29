// Lógica de la pantalla principal de sorteo

// Presets de velocidad. spinMs = duración del giro, pausaRevelarMs = tiempo
// que el ganador queda visible antes de auto-avanzar al siguiente premio.
const VELOCIDADES = {
  lento:   { spinMs: 3200, pausaRevelarMs: 1800, spinsVisibles: 30 },
  normal:  { spinMs: 1800, pausaRevelarMs: 1100, spinsVisibles: 20 },
  rapido:  { spinMs:  900, pausaRevelarMs:  550, spinsVisibles: 12 },
};
let velocidadActual = 'rapido';

let estadoSorteo = {
  region: null,
  premiosPendientes: [],
  premioActual: null,
  participantesElegibles: [],
  ganadoresRegion: [],
  enCurso: false,
  cancelar: false,
  pausado: false,
  timerAvance: null,
};

async function init() {
  const logo = await db.getConfig('logoBase64');
  if (logo) {
    document.querySelectorAll('.logo').forEach(img => img.src = logo);
  }
  // Cargar preferencia de velocidad si existe
  const velGuardada = await db.getConfig('velocidadSorteo');
  if (velGuardada && VELOCIDADES[velGuardada]) {
    velocidadActual = velGuardada;
    document.querySelectorAll('#velocidadControl button').forEach(b => {
      b.classList.toggle('activa', b.dataset.vel === velocidadActual);
    });
  }
  await renderTarjetasRegiones();
}

async function renderTarjetasRegiones() {
  const grid = document.getElementById('gridRegiones');
  grid.innerHTML = '';
  const conteoP = await db.countParticipantesPorRegion();
  for (const region of REGIONES) {
    const premios = await db.getPremios(region);
    const ganadores = await db.getGanadores(region);
    const totalPremios = premios.reduce((s, p) => s + (p.cantidad || 0), 0);
    const totalGanadores = ganadores.length;
    const restantes = totalPremios - totalGanadores;
    const elegibles = (conteoP[region] || 0) - totalGanadores;
    const card = document.createElement('div');
    card.className = 'tarjeta-region';

    let estadoExtra = '';
    if (totalPremios === 0) estadoExtra = `<span class="pill warn">Sin premios configurados</span>`;
    else if ((conteoP[region] || 0) === 0) estadoExtra = `<span class="pill warn">Sin participantes</span>`;
    else if (restantes <= 0) estadoExtra = `<span class="pill ok">✓ Sorteo completado</span>`;
    else if (elegibles < restantes) estadoExtra = `<span class="pill warn">Solo ${elegibles} elegibles para ${restantes} premios</span>`;

    const stats = `
      <span class="pill">${conteoP[region] || 0} participantes</span>
      <span class="pill ${restantes > 0 ? 'ok' : 'warn'}">${restantes} / ${totalPremios} premios</span>
      ${estadoExtra}
    `;
    const deshabilitar = restantes <= 0 || (conteoP[region] || 0) === 0 || elegibles <= 0;
    card.innerHTML = `
      <h3>${region}</h3>
      <div class="stats">${stats}</div>
      <div class="acciones-region">
        <button class="btn btn-naranja" data-action="sortear" data-region="${escapeHtml(region)}" ${deshabilitar ? 'disabled' : ''}>
          Iniciar sorteo
        </button>
        <button class="btn btn-secundario" data-action="ver" data-region="${escapeHtml(region)}">Ver ganadores</button>
      </div>
    `;
    grid.appendChild(card);
  }
  grid.querySelectorAll('button[data-action="sortear"]').forEach(b => {
    b.addEventListener('click', () => iniciarSorteoRegion(b.dataset.region));
  });
  grid.querySelectorAll('button[data-action="ver"]').forEach(b => {
    b.addEventListener('click', () => mostrarGanadoresRegion(b.dataset.region));
  });
}

async function iniciarSorteoRegion(region) {
  const todosPremios = await db.getPremios(region);
  const ganadoresPrev = await db.getGanadores(region);
  const yaSorteados = ganadoresPrev.length;
  const colaPremios = [];
  let cnt = 0;
  for (const pr of todosPremios) {
    for (let i = 0; i < (pr.cantidad || 0); i++) {
      cnt++;
      if (cnt > yaSorteados) {
        colaPremios.push({ ...pr, indiceUnidad: i + 1, totalUnidades: pr.cantidad });
      }
    }
  }
  if (colaPremios.length === 0) {
    alert(`No hay premios pendientes para la región ${region}.`);
    return;
  }

  const todosParticipantes = await db.getParticipantes(region);
  const cedulasGanadoras = new Set(ganadoresPrev.map(g => g.cedula));
  const elegibles = todosParticipantes.filter(p => !cedulasGanadoras.has(p.cedula));

  if (elegibles.length < colaPremios.length) {
    if (!confirm(`Solo hay ${elegibles.length} participantes elegibles para ${colaPremios.length} premios pendientes. Continuar de todos modos?`)) return;
  }
  if (elegibles.length === 0) {
    alert('No hay participantes elegibles en esta región.');
    return;
  }

  estadoSorteo = {
    region,
    premiosPendientes: colaPremios,
    premioActual: null,
    participantesElegibles: elegibles,
    ganadoresRegion: [...ganadoresPrev],
    enCurso: true,
    cancelar: false,
    pausado: false,
    timerAvance: null,
  };

  abrirModal();
  procesarSiguientePremio();
}

function abrirModal() {
  const m = document.getElementById('modalSorteo');
  m.classList.add('activo');
  document.getElementById('btnPausar').style.display = 'none';
  document.getElementById('btnContinuar').style.display = 'none';
  document.getElementById('btnCerrar').style.display = 'none';
  document.getElementById('btnCancelar').style.display = 'inline-flex';
  document.getElementById('mensajeGanador').classList.add('oculto');
  document.getElementById('mensajeGanador').textContent = '';
}

function cerrarModal() {
  if (estadoSorteo.timerAvance) {
    clearTimeout(estadoSorteo.timerAvance);
    estadoSorteo.timerAvance = null;
  }
  document.getElementById('modalSorteo').classList.remove('activo');
  estadoSorteo.enCurso = false;
  estadoSorteo.cancelar = true;
  renderTarjetasRegiones();
}

async function procesarSiguientePremio() {
  if (estadoSorteo.cancelar) return;
  if (estadoSorteo.premiosPendientes.length === 0) {
    finalizarSorteo();
    return;
  }
  // Mostrar botón Pausar (ocultar Continuar) durante el giro
  document.getElementById('btnPausar').style.display = 'inline-flex';
  document.getElementById('btnContinuar').style.display = 'none';

  const premio = estadoSorteo.premiosPendientes.shift();
  estadoSorteo.premioActual = premio;
  renderInfoPremio(premio);
  const idxActual = estadoSorteo.ganadoresRegion.length + 1;
  const totalRegion = idxActual + estadoSorteo.premiosPendientes.length;
  document.getElementById('progresoSorteo').textContent = `Premio ${idxActual} de ${totalRegion}`;

  // Ocultar mensaje de ganador anterior
  document.getElementById('mensajeGanador').classList.add('oculto');

  if (estadoSorteo.participantesElegibles.length === 0) {
    document.getElementById('mensajeGanador').classList.remove('oculto');
    document.getElementById('mensajeGanador').textContent = 'No quedan participantes elegibles.';
    finalizarSorteo();
    return;
  }

  const ganador = await animarBombo(estadoSorteo.participantesElegibles);
  if (estadoSorteo.cancelar) return;

  // Guardar ganador
  const registro = {
    cedula: ganador.cedula,
    nombre: ganador.nombre,
    region: ganador.region,
    idCentro: ganador.idCentro,
    nomCentro: ganador.nomCentro,
    premioId: premio.id,
    premioNombre: premio.nombre,
    premioImagen: premio.imagen || null,
    fecha: new Date().toISOString(),
  };
  await db.addGanador(registro);
  estadoSorteo.ganadoresRegion.push(registro);
  estadoSorteo.participantesElegibles = estadoSorteo.participantesElegibles.filter(p => p.cedula !== ganador.cedula);

  const msg = document.getElementById('mensajeGanador');
  msg.classList.remove('oculto');
  msg.innerHTML = `🎉 ¡Felicidades <strong>${escapeHtml(ganador.nombre)}</strong>! Ganó: <strong>${escapeHtml(premio.nombre)}</strong>`;
  lanzarConfeti();
  actualizarResumenGanadores();

  // Auto-avanzar al siguiente premio (sorteo continuo)
  if (estadoSorteo.premiosPendientes.length > 0) {
    if (estadoSorteo.pausado) {
      // Si el usuario pausó durante el giro, esperar a que retome manualmente
      document.getElementById('btnPausar').style.display = 'none';
      document.getElementById('btnContinuar').style.display = 'inline-flex';
    } else {
      const pausa = VELOCIDADES[velocidadActual].pausaRevelarMs;
      estadoSorteo.timerAvance = setTimeout(() => {
        estadoSorteo.timerAvance = null;
        if (!estadoSorteo.cancelar && !estadoSorteo.pausado) procesarSiguientePremio();
      }, pausa);
    }
  } else {
    setTimeout(() => finalizarSorteo(), 700);
  }
}

function pausarSorteo() {
  estadoSorteo.pausado = true;
  if (estadoSorteo.timerAvance) {
    clearTimeout(estadoSorteo.timerAvance);
    estadoSorteo.timerAvance = null;
  }
  document.getElementById('btnPausar').style.display = 'none';
  document.getElementById('btnContinuar').style.display = 'inline-flex';
}

function continuarSorteo() {
  estadoSorteo.pausado = false;
  document.getElementById('btnContinuar').style.display = 'none';
  document.getElementById('btnPausar').style.display = 'inline-flex';
  procesarSiguientePremio();
}

function finalizarSorteo() {
  estadoSorteo.enCurso = false;
  if (estadoSorteo.timerAvance) { clearTimeout(estadoSorteo.timerAvance); estadoSorteo.timerAvance = null; }
  document.getElementById('btnPausar').style.display = 'none';
  document.getElementById('btnContinuar').style.display = 'none';
  document.getElementById('btnCancelar').style.display = 'none';
  document.getElementById('btnCerrar').style.display = 'inline-flex';
  if (estadoSorteo.ganadoresRegion.length > 0 && estadoSorteo.premiosPendientes.length === 0) {
    document.getElementById('mensajeGanador').classList.remove('oculto');
    document.getElementById('mensajeGanador').innerHTML = `🎊 Sorteo completado para <strong>${escapeHtml(estadoSorteo.region)}</strong>. Total ganadores: ${estadoSorteo.ganadoresRegion.length}`;
  }
  actualizarResumenGanadores();
}

function renderInfoPremio(premio) {
  const cont = document.getElementById('infoPremio');
  const img = premio.imagen
    ? `<img src="${premio.imagen}" alt="${escapeHtml(premio.nombre)}">`
    : `<div class="premio-placeholder">🎁</div>`;
  const sub = premio.totalUnidades > 1 ? `Unidad ${premio.indiceUnidad} de ${premio.totalUnidades}` : '';
  cont.innerHTML = `
    ${img}
    <div>
      <h4>${escapeHtml(premio.nombre)}</h4>
      <p>${escapeHtml(premio.descripcion || sub)}</p>
    </div>
  `;
}

function actualizarResumenGanadores() {
  const cont = document.getElementById('resumenGanadores');
  if (estadoSorteo.ganadoresRegion.length === 0) { cont.innerHTML = ''; return; }
  // Mostrar solo los últimos 8 para no inundar la pantalla en sorteos largos
  const ultimos = estadoSorteo.ganadoresRegion.slice(-8);
  const items = ultimos.map(g => `
    <li>
      <span>${escapeHtml(g.nombre)} <em style="color:#888;font-size:.85em">(${escapeHtml(g.cedula)})</em></span>
      <strong>${escapeHtml(g.premioNombre)}</strong>
    </li>
  `).join('');
  const totalLabel = estadoSorteo.ganadoresRegion.length > 8
    ? `Últimos 8 de ${estadoSorteo.ganadoresRegion.length} ganadores de ${escapeHtml(estadoSorteo.region)}`
    : `Ganadores de ${escapeHtml(estadoSorteo.region)}`;
  cont.innerHTML = `<h5>${totalLabel}</h5><ul>${items}</ul>`;
}

// Animación tipo bombo / slot machine
function animarBombo(elegibles) {
  return new Promise((resolve) => {
    const bombo = document.getElementById('bombo');
    const itemAlto = parseInt(getComputedStyle(bombo).getPropertyValue('--item-h')) || 72;
    const cfg = VELOCIDADES[velocidadActual];

    bombo.classList.remove('ganador-revelado');

    const ganadorIdx = Math.floor(Math.random() * elegibles.length);
    const ganador = elegibles[ganadorIdx];

    const totalSpins = cfg.spinsVisibles;
    const lista = [];
    for (let i = 0; i < totalSpins; i++) {
      const r = elegibles[Math.floor(Math.random() * elegibles.length)];
      lista.push(r);
    }
    lista.push(ganador);

    const pista = document.createElement('div');
    pista.className = 'bombo-pista';
    pista.style.transform = 'translateY(0)';
    pista.style.transition = 'none';
    pista.innerHTML = lista.map((p, i) => {
      const esGanador = i === lista.length - 1;
      return `
        <div class="bombo-item${esGanador ? ' ganador' : ''}">
          <div class="nombre">${escapeHtml(p.nombre)}</div>
          <div class="meta">${escapeHtml(p.region)} · ${escapeHtml(p.nomCentro || '')}</div>
        </div>
      `;
    }).join('');

    Array.from(bombo.querySelectorAll('.bombo-pista')).forEach(n => n.remove());
    bombo.appendChild(pista);

    const desplazamiento = (lista.length - 1) * itemAlto;

    // FIX del bug "estático": forzar reflow Y usar double rAF para que el
    // browser commitee el estado inicial (translateY(0), sin transición) antes
    // de aplicar la transición + transform final. Sin esto, Chrome batchea
    // ambos cambios y no anima.
    void pista.offsetHeight;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        pista.style.transition = `transform ${cfg.spinMs}ms cubic-bezier(0.12, 0.72, 0.18, 1)`;
        pista.style.transform = `translateY(-${desplazamiento}px)`;
      });
    });

    setTimeout(() => {
      if (estadoSorteo.cancelar) return;
      bombo.classList.add('ganador-revelado');
      resolve(ganador);
    }, cfg.spinMs + 100);
  });
}

function lanzarConfeti() {
  const cont = document.getElementById('confetiContainer');
  cont.innerHTML = '';
  const colores = ['#2b8ad1', '#f29423', '#ffb24d', '#1e6aa3', '#27ae60', '#e74c3c'];
  // Menos confeti en modo rápido para que no se acumule
  const cantidad = velocidadActual === 'rapido' ? 35 : (velocidadActual === 'normal' ? 60 : 90);
  for (let i = 0; i < cantidad; i++) {
    const c = document.createElement('div');
    c.className = 'confeti';
    c.style.left = Math.random() * 100 + '%';
    c.style.background = colores[Math.floor(Math.random() * colores.length)];
    c.style.setProperty('--dx', (Math.random() * 200 - 100) + 'px');
    c.style.animationDuration = (1.2 + Math.random() * 1.3) + 's';
    c.style.animationDelay = (Math.random() * .2) + 's';
    cont.appendChild(c);
  }
  setTimeout(() => cont.innerHTML = '', 2800);
}

async function cambiarVelocidad(nueva) {
  if (!VELOCIDADES[nueva]) return;
  velocidadActual = nueva;
  await db.setConfig('velocidadSorteo', nueva);
  document.querySelectorAll('#velocidadControl button').forEach(b => {
    b.classList.toggle('activa', b.dataset.vel === nueva);
  });
}

async function mostrarGanadoresRegion(region) {
  const ganadores = await db.getGanadores(region);
  if (ganadores.length === 0) {
    alert(`Aún no hay ganadores en ${region}.`);
    return;
  }
  const lista = ganadores.map((g, i) => `${i + 1}. ${g.nombre} (${g.cedula}) — ${g.premioNombre}`).join('\n');
  alert(`Ganadores de ${region}:\n\n${lista}`);
}

document.addEventListener('DOMContentLoaded', () => {
  init();
  document.getElementById('btnCerrar').addEventListener('click', cerrarModal);
  document.getElementById('btnCancelar').addEventListener('click', () => {
    if (confirm('¿Cancelar sorteo? Los ganadores ya seleccionados se conservarán.')) cerrarModal();
  });
  document.getElementById('btnPausar').addEventListener('click', pausarSorteo);
  document.getElementById('btnContinuar').addEventListener('click', continuarSorteo);
  document.getElementById('btnActualizar').addEventListener('click', () => {
    if (!estadoSorteo.enCurso) renderTarjetasRegiones();
  });
  document.querySelectorAll('#velocidadControl button').forEach(b => {
    b.addEventListener('click', () => cambiarVelocidad(b.dataset.vel));
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !estadoSorteo.enCurso) renderTarjetasRegiones();
  });
  window.addEventListener('focus', () => {
    if (!estadoSorteo.enCurso) renderTarjetasRegiones();
  });
  if ('BroadcastChannel' in window) {
    const canal = new BroadcastChannel('rifa-updates');
    canal.onmessage = () => {
      if (!estadoSorteo.enCurso) renderTarjetasRegiones();
    };
  }
});
