/* Calefacción · lógica de la app.
   Datos: docs/datos.enc (lo escribe netatmo_sync.py) y docs/config.enc (lo edita esta app).
   Todo el cálculo se hace aquí, en el iPhone. */
'use strict';
{
const VERSION = '2.1';
const PASO = 1800;
const LS = {
  get(k) { try { return localStorage.getItem('cg.' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('cg.' + k, v); } catch {} },
  del(k) { try { localStorage.removeItem('cg.' + k); } catch {} },
};
const $ = (id) => document.getElementById(id);
const nf = (d) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = (x, d = 2) => nf(d).format(x) + ' €';
const num = (x, d = 1) => nf(d).format(x);
const horasTxt = (h) => { const m = Math.round(h * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- fechas (hora local del iPhone) ---------- */
const clave = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fecha = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const sumar = (k, n) => { const d = fecha(k); d.setDate(d.getDate() + n); return clave(d); };
const difDias = (a, b) => Math.round((fecha(b) - fecha(a)) / 864e5);
const rango = (a, b) => { const r = []; for (let k = a; k < b; k = sumar(k, 1)) r.push(k); return r; };
const DSEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const corta = (k) => { const d = fecha(k); return `${d.getDate()} ${MES[d.getMonth()]}`; };
const larga = (k) => { const d = fecha(k); return `${['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][d.getDay()]}, ${d.getDate()} de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][d.getMonth()]}`; };
const hoyK = () => clave(new Date());

/* ---------- cifrado (igual que cifrado.py) ---------- */
const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64e = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
async function derivar(pass, p) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64d(p.salt), iterations: p.iter }, base, 256);
}
const importar = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function descifrar(texto, key) {
  const d = JSON.parse(texto);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(d.iv) }, key, b64d(d.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function cifrar(obj, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({ v: 1, iv: b64e(iv), ct: b64e(ct) });
}

/* ---------- estado ---------- */
const S = { cfg: null, key: null, demo: false, dias: new Map(), primerDia: null, ultimo: null, generado: null, res: null };

function prepararSerie(d) {
  // d = {t0, paso, s:[segundos|null]} → por día: horas y minutos por franja (48)
  S.dias = new Map(); S.primerDia = null; S.ultimo = null;
  d.s.forEach((v, i) => {
    if (v == null) return;
    const t = new Date((d.t0 + i * d.paso) * 1000);
    const k = clave(t);
    let dia = S.dias.get(k);
    if (!dia) { dia = { h: 0, m: new Array(48).fill(0) }; S.dias.set(k, dia); }
    dia.h += v / 3600;
    dia.m[t.getHours() * 2 + (t.getMinutes() >= 30 ? 1 : 0)] += v / 60;
    if (!S.primerDia || k < S.primerDia) S.primerDia = k;
    S.ultimo = t;
  });
  S.generado = d.generado ? new Date(d.generado) : S.ultimo;
}
const horasDia = (k) => S.dias.get(k)?.h ?? 0;

/* ---------- modelo (igual que la versión en Python) ---------- */
function kwhHoraNominal(c) { const k = c.caldera; return k.consumo_gas_max_kw * k.carga_media * k.factor_pcs_pci; }

function calibrar(c) {
  let base = c.consumo_base_kwh_dia, origenBase = 'valor de ajustes';
  let factor = kwhHoraNominal(c), origenFactor = 'teórico';
  const det = (c.facturas || []).map((f) => {
    const dias = difDias(f.desde, f.hasta);
    const cubierta = S.primerDia && S.primerDia <= f.desde;
    const h = cubierta ? rango(f.desde, f.hasta).reduce((a, k) => a + horasDia(k), 0) : null;
    return { ...f, dias, horas: h };
  });
  const con = det.filter((f) => f.horas != null);
  const ver = con.filter((f) => f.horas < 5), inv = con.filter((f) => f.horas >= 5);
  if (ver.length) { base = ver.reduce((a, f) => a + f.kwh, 0) / ver.reduce((a, f) => a + f.dias, 0); origenBase = `${ver.length} factura${ver.length > 1 ? 's' : ''} de verano`; }
  if (inv.length) {
    const extra = inv.reduce((a, f) => a + f.kwh - base * f.dias, 0);
    factor = Math.max(extra / inv.reduce((a, f) => a + f.horas, 0), 0.5);
    origenFactor = `${inv.length} factura${inv.length > 1 ? 's' : ''} de invierno`;
  }
  det.forEach((f) => { if (f.horas != null) f.estimado = base * f.dias + f.horas * factor; });
  return { base, factor, origenBase, origenFactor, det, nInv: inv.length };
}

function precioDia(c, k) {
  const ps = c.tarifa.precios.filter((p) => p.desde <= k);
  return (ps.length ? ps : c.tarifa.precios.slice(0, 1)).reduce((a, p) => (p.desde > a.desde ? p : a));
}

function coste(c, filas, fPrecio = 1) {
  // filas: [[clave, kWh]]
  const r = { dias: filas.length, kwh: 0, fijo: 0, consumo: 0, ieh: 0, contador: 0 };
  for (const [k, kwh] of filas) {
    const p = precioDia(c, k);
    r.fijo += p.fijo_eur_mes * 12 / 365; r.contador += p.alquiler_contador_eur_dia;
    r.consumo += kwh * p.variable_eur_kwh * fPrecio; r.ieh += kwh * p.ieh_eur_kwh; r.kwh += kwh;
  }
  r.base = r.fijo + r.consumo + r.ieh + r.contador; r.iva = r.base * c.tarifa.iva; r.total = r.base + r.iva;
  return r;
}
const eurDia = (c, k, kwh, f = 1) => coste(c, [[k, kwh]], f).total;

function periodo(c, hoy) {
  const n = c.dias_por_factura || 63;
  const fs = c.facturas || [];
  const ultima = fs.length ? fs.map((f) => f.hasta).sort().at(-1) : sumar(hoy, -((fecha(hoy).getDate()) - 1));
  let ini = ultima, fin = sumar(ini, n);
  while (fin <= hoy) { ini = fin; fin = sumar(fin, n); }
  return { ini, fin, supuesto: ini !== ultima };
}

function estimar(c, sim = {}) {
  const hoy = hoyK(), cal = calibrar(c), per = periodo(c, hoy);
  const pas = rango(per.ini, sumar(hoy, 1)).map((k) => { const h = horasDia(k), kwh = cal.base + h * cal.factor; return { k, h, kwh, eur: eurDia(c, k, kwh) }; });
  // media de los 7 últimos días completos (hoy aún no ha terminado)
  const media = rango(sumar(hoy, -7), hoy).reduce((a, k) => a + horasDia(k), 0) / 7;
  const hFut = sim.horas ?? media, fT = 1 + (sim.temp ?? 0) * (c.simulador?.ahorro_por_grado ?? 0.07), fP = 1 + (sim.precio ?? 0) / 100;
  const fut = rango(sumar(hoy, 1), per.fin).map((k) => { const kwh = cal.base + Math.max(hFut * fT, 0) * cal.factor; return { k, h: hFut, kwh, eur: eurDia(c, k, kwh, fP) }; });
  const filasPas = pas.map((d) => [d.k, d.kwh]);
  return {
    hoy, cal, per, pas, fut, media,
    hastaHoy: coste(c, filasPas),
    prevision: coste(c, [...filasPas, ...fut.map((d) => [d.k, d.kwh])]),
    previsionSim: (() => { const a = coste(c, filasPas), b = coste(c, fut.map((d) => [d.k, d.kwh]), fP); return a.total + b.total; })(),
  };
}

function tramos(k) {
  const d = S.dias.get(k); if (!d) return [];
  const out = []; let cur = null;
  d.m.forEach((m, i) => {
    if (m > 0.5) { if (cur && cur.fin === i) { cur.fin = i + 1; cur.min += m; } else { cur = { ini: i, fin: i + 1, min: m }; out.push(cur); } }
  });
  const hh = (i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`;
  return out.map((t) => ({ desde: hh(t.ini), hasta: hh(t.fin), min: Math.round(t.min) }));
}

/* ---------- gráficos ---------- */
const graficos = {};
function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
function tema() {
  const oscuro = matchMedia('(prefers-color-scheme: dark)').matches;
  return { txt: oscuro ? '#98989f' : '#6e6e73', linea: oscuro ? 'rgba(84,84,88,.45)' : 'rgba(60,60,67,.10)', fondo: oscuro ? '#1c1c1e' : '#fff', llama: '#f0602b', suave: oscuro ? '#5a2a17' : '#ffd9c7', oscuro };
}
function grafico(id, opt) {
  if (!window.echarts) return null;
  const el = $(id);
  let g = graficos[id];
  if (!g) {
    g = echarts.init(el, null, { renderer: 'canvas' });
    graficos[id] = g;
    new ResizeObserver(() => g.resize()).observe(el);
  }
  const t = tema();
  g.setOption({ textStyle: { fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif', color: t.txt }, animationDuration: 700, ...opt }, true);
  return g;
}
const ejeX = (datos, t, extra = {}) => ({ type: 'category', data: datos, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: t.txt, fontSize: 11, ...extra } });
const ejeY = (t, extra = {}) => ({ type: 'value', splitLine: { lineStyle: { color: t.linea } }, axisLabel: { color: t.txt, fontSize: 11 }, ...extra });
const tooltip = (t) => ({ trigger: 'axis', confine: true, backgroundColor: t.fondo, borderWidth: 0, textStyle: { color: t.oscuro ? '#fff' : '#000', fontSize: 13 }, extraCssText: 'border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.18)' });

/* ---------- pintar: Inicio ---------- */
function linea24(el, k, conAhora) {
  const d = S.dias.get(k);
  el.innerHTML = Array.from({ length: 48 }, (_, i) => {
    const m = d ? d.m[i] : 0;
    return `<i style="opacity:${m > 0.5 ? (0.25 + 0.75 * Math.min(m / 30, 1)).toFixed(2) : 0}" title="${Math.round(m)} min"></i>`;
  }).join('') + (conAhora ? `<span class="ahora" style="left:${((new Date().getHours() * 60 + new Date().getMinutes()) / 1440 * 100).toFixed(2)}%"></span>` : '');
}

function pintarInicio(r) {
  const c = S.cfg, p = r.prevision.total, g = r.hastaHoy.total;
  $('hPrev').textContent = eur(p, 0);
  $('hGastado').textContent = `llevas ${eur(g)}`;
  requestAnimationFrame(() => { $('ringProg').style.strokeDashoffset = (628.3 * (1 - Math.min(g / Math.max(p, 0.01), 1))).toFixed(1); });
  const quedan = difDias(r.hoy, r.per.fin);
  $('hDias').innerHTML = `<ion-icon name="calendar-outline"></ion-icon>Quedan ${quedan} días · lectura ~${corta(r.per.fin)}`;

  // hoy frente a lo normal a esta hora (media de los 14 días anteriores)
  const ahora = new Date(), franja = ahora.getHours() * 2 + (ahora.getMinutes() >= 30 ? 1 : 0);
  const hastaF = (k) => { const d = S.dias.get(k); return d ? d.m.slice(0, franja + 1).reduce((a, b) => a + b, 0) / 60 : 0; };
  const prev = rango(sumar(r.hoy, -14), r.hoy).map(hastaF);
  const normal = prev.reduce((a, b) => a + b, 0) / (prev.length || 1), hoyH = hastaF(r.hoy);
  const est = $('hEstado');
  if (normal < 0.2 && hoyH < 0.2) { est.className = 'chip neutro'; est.innerHTML = '<ion-icon name="leaf-outline"></ion-icon>Sin calefacción estos días'; }
  else {
    const ratio = normal > 0 ? hoyH / normal : 2, pct = Math.round((ratio - 1) * 100);
    est.className = 'chip ' + (ratio <= 0.9 ? 'ok' : ratio <= 1.15 ? 'aviso' : 'mal');
    est.innerHTML = ratio <= 0.9 ? `<ion-icon name="trending-down"></ion-icon>Hoy, ${Math.abs(pct)} % menos de lo normal`
      : ratio <= 1.15 ? '<ion-icon name="remove"></ion-icon>Hoy, como siempre'
        : `<ion-icon name="trending-up"></ion-icon>Hoy, ${pct} % más de lo normal`;
  }
  const dHoy = r.pas.at(-1) || { h: 0, eur: 0, kwh: 0 };
  $('hoyH').textContent = horasTxt(dHoy.h);
  $('hoyE').textContent = eur(dHoy.eur);
  $('hoyV').textContent = String(tramos(r.hoy).length);
  linea24($('hoyLinea'), r.hoy, true);

  // semana
  const s1 = rango(sumar(r.hoy, -6), sumar(r.hoy, 1)), s0 = rango(sumar(r.hoy, -13), sumar(r.hoy, -6));
  const h1 = s1.map(horasDia), h0 = s0.map(horasDia), t1 = h1.reduce((a, b) => a + b, 0), t0 = h0.reduce((a, b) => a + b, 0);
  $('semA').textContent = `${num(t1)} h`; $('semB').textContent = `${num(t0)} h`;
  const t = tema();
  grafico('figSemana', {
    grid: { left: 4, right: 4, top: 10, bottom: 22 }, tooltip: { ...tooltip(t), valueFormatter: (v) => `${num(v)} h` },
    xAxis: ejeX(s1.map((k) => DSEM[fecha(k).getDay()]), t), yAxis: { type: 'value', show: false },
    series: [
      { name: 'Semana anterior', type: 'bar', data: h0, barGap: '-100%', barWidth: '62%', itemStyle: { color: t.linea, borderRadius: 6 } },
      { name: 'Esta semana', type: 'bar', data: h1, barWidth: '38%', itemStyle: { color: t.llama, borderRadius: 6 } },
    ],
  });

  // facturas reales + previsión
  const fs = [...(c.facturas || [])].sort((a, b) => a.desde.localeCompare(b.desde)).slice(-5);
  const etq = fs.map((f) => `${MES[fecha(f.hasta).getMonth()]} ${String(fecha(f.hasta).getFullYear()).slice(2)}`).concat(['Ahora']);
  const val = fs.map((f) => f.importe ?? coste(c, rango(f.desde, f.hasta).map((k) => [k, f.kwh / difDias(f.desde, f.hasta)])).total);
  grafico('figFacturas', {
    grid: { left: 4, right: 4, top: 24, bottom: 22 }, xAxis: ejeX(etq, t), yAxis: { type: 'value', show: false },
    series: [{ type: 'bar', barWidth: '52%', label: { show: true, position: 'top', color: t.txt, fontSize: 12, formatter: (v) => eur(v.value, 0) },
      data: val.map((v) => ({ value: v, itemStyle: { color: t.suave, borderRadius: 8 } })).concat([{ value: p, itemStyle: { color: t.llama, borderRadius: 8, decal: { symbol: 'none' } } }]) }],
  });
  $('pieFacturas').textContent = 'La última barra es la previsión de la factura en curso.';
  const gen = S.generado;
  $('actualizado').textContent = S.demo ? 'Datos de demostración' : gen ? `Datos de Netatmo actualizados ${haceTxt(gen)}` : '';

  $('bannerAviso').hidden = true;  // añadir facturas es opcional: no se insiste
}
function haceTxt(d) {
  const min = Math.round((Date.now() - d) / 60000);
  return min < 60 ? `hace ${min} min` : min < 1440 ? `hace ${Math.round(min / 60)} h` : `el ${d.toLocaleDateString('es-ES')}`;
}

/* ---------- pintar: Historial ---------- */
let todasK = [];
function pintarHistorial(r) {
  const t = tema(), c = S.cfg, cal = r.cal;
  const ini = S.primerDia || r.hoy;
  todasK = rango(ini, sumar(r.hoy, 1));
  const medida = $('segMedida').value || 'horas';
  const val = todasK.map((k) => { const h = horasDia(k), kwh = cal.base + h * cal.factor; return medida === 'horas' ? +h.toFixed(2) : medida === 'kwh' ? +kwh.toFixed(1) : +eurDia(c, k, kwh).toFixed(2); });
  const fmt = medida === 'horas' ? (v) => horasTxt(v) : medida === 'kwh' ? (v) => `${num(v, 0)} kWh` : (v) => eur(v);
  const ini30 = Math.max(0, todasK.length - 30);
  const g = grafico('figDias', {
    grid: { left: 36, right: 8, top: 10, bottom: 64 },
    tooltip: { ...tooltip(t), formatter: (ps) => `<b>${larga(todasK[ps[0].dataIndex])}</b><br>${fmt(ps[0].value)}` },
    xAxis: ejeX(todasK.map(corta), t, { hideOverlap: true }), yAxis: ejeY(t),
    dataZoom: [{ type: 'inside', startValue: ini30, endValue: todasK.length - 1, zoomOnMouseWheel: false, moveOnMouseMove: true },
      { type: 'slider', startValue: ini30, endValue: todasK.length - 1, height: 26, bottom: 8, borderColor: 'transparent', backgroundColor: t.linea, fillerColor: 'rgba(240,96,43,.18)', handleSize: '120%', showDetail: false, brushSelect: false,
        dataBackground: { lineStyle: { color: t.llama, opacity: .5 }, areaStyle: { color: t.llama, opacity: .15 } } }],
    series: [{ type: 'bar', data: val, barMaxWidth: 18, itemStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#f0602b' }, { offset: 1, color: '#ffb347' }]), borderRadius: [5, 5, 0, 0] },
      emphasis: { itemStyle: { color: '#d35426' } } }],
  });
  if (g && !g.__clic) { g.__clic = true; g.on('click', (e) => abrirDia(todasK[e.dataIndex])); }

  // mapa de calor: 28 días × 48 franjas
  const dias = rango(sumar(r.hoy, -27), sumar(r.hoy, 1)).reverse();
  const datos = [];
  dias.forEach((k, y) => { const d = S.dias.get(k); for (let x = 0; x < 48; x++) datos.push([x, y, d ? Math.round(d.m[x]) : 0]); });
  const m = grafico('figMapa', {
    grid: { left: 58, right: 6, top: 6, bottom: 54 },
    tooltip: { confine: true, formatter: (p) => `<b>${larga(dias[p.value[1]])}</b><br>${String(Math.floor(p.value[0] / 2)).padStart(2, '0')}:${p.value[0] % 2 ? '30' : '00'} · ${p.value[2]} min` },
    xAxis: { type: 'category', data: Array.from({ length: 48 }, (_, i) => i % 2 ? '' : String(i / 2)), axisTick: { show: false }, axisLine: { show: false }, splitArea: { show: false },
      axisLabel: { color: t.txt, fontSize: 11, interval: (i) => i % 12 === 0 } },
    yAxis: { type: 'category', data: dias.map((k) => `${DSEM[fecha(k).getDay()]} ${fecha(k).getDate()}`), axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: t.txt, fontSize: 11, interval: 0 } },
    visualMap: { min: 0, max: 30, orient: 'horizontal', left: 'center', bottom: 6, itemHeight: 140, itemWidth: 12, text: ['30 min', '0'], textStyle: { color: t.txt, fontSize: 11 }, calculable: false,
      inRange: { color: [t.linea, '#ffd0b5', '#ff9a5c', '#f0602b', '#b83d14'] } },
    series: [{ type: 'heatmap', data: datos, itemStyle: { borderColor: t.fondo, borderWidth: 1, borderRadius: 2 }, emphasis: { itemStyle: { borderColor: t.oscuro ? '#fff' : '#000', borderWidth: 1 } } }],
  });
  if (m && !m.__clic) { m.__clic = true; m.on('click', (e) => abrirDia(dias[e.value[1]])); }

  // día típico
  const ult14 = rango(sumar(r.hoy, -14), r.hoy);
  const perfil = Array.from({ length: 48 }, (_, i) => +(ult14.reduce((a, k) => a + (S.dias.get(k)?.m[i] || 0), 0) / 14).toFixed(1));
  grafico('figPerfil', {
    grid: { left: 30, right: 8, top: 10, bottom: 24 },
    tooltip: { ...tooltip(t), formatter: (ps) => `${String(Math.floor(ps[0].dataIndex / 2)).padStart(2, '0')}:${ps[0].dataIndex % 2 ? '30' : '00'} · ${num(ps[0].value)} min` },
    xAxis: ejeX(Array.from({ length: 48 }, (_, i) => i % 2 ? '' : `${i / 2}`), t, { interval: (i) => i % 12 === 0 }), yAxis: ejeY(t, { max: 30 }),
    series: [{ type: 'line', data: perfil, smooth: true, symbol: 'none', lineStyle: { width: 3, color: t.llama },
      areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(240,96,43,.45)' }, { offset: 1, color: 'rgba(240,96,43,0)' }]) } }],
  });

  // año pasado
  const ini1 = sumar(r.per.ini, -364), fin1 = sumar(r.hoy, -364 + 1);
  const el = $('anual');
  if (!S.primerDia || S.primerDia > ini1) {
    el.className = 'vacio'; el.textContent = 'Cuando tengas un año de datos verás aquí este periodo comparado con las mismas fechas del año pasado.';
  } else {
    const hA = r.pas.reduce((a, d) => a + d.h, 0), hB = rango(ini1, fin1).reduce((a, k) => a + horasDia(k), 0), pct = hB ? Math.round((hA / hB - 1) * 100) : 0;
    el.className = ''; el.innerHTML = `<div class="grid2"><div class="dato"><b>${num(hA)} h</b><span>este periodo</span></div><div class="dato"><b>${num(hB)} h</b><span>mismas fechas hace un año</span></div></div><p><span class="chip ${pct <= 0 ? 'ok' : 'mal'}">${pct <= 0 ? '' : '+'}${pct} %</span></p>`;
  }
}

/* ---------- hoja de un día ---------- */
let diaAbierto = null, hojaDiaAbierta = false;
function abrirDia(k) { diaAbierto = k; pintarDia(); if (!hojaDiaAbierta) { hojaDiaAbierta = true; $('hojaDia').present(); } }
function pintarDia() {
  const k = diaAbierto, cal = S.res.cal, h = horasDia(k), kwh = cal.base + h * cal.factor;
  $('diaTitulo').textContent = larga(k);
  $('dH').textContent = horasTxt(h); $('dK').textContent = `${num(kwh, 0)} kWh`; $('dE').textContent = eur(eurDia(S.cfg, k, kwh));
  linea24($('dLinea'), k, k === hoyK());
  const tr = tramos(k);
  $('dTramos').innerHTML = tr.length ? tr.map((t) => `<ion-item><ion-icon slot="start" name="flame" color="primary"></ion-icon><ion-label class="num">${t.desde} – ${t.hasta}</ion-label><ion-note slot="end" class="num">${t.min} min</ion-note></ion-item>`).join('')
    : '<ion-item><ion-label color="medium">La calefacción no se encendió.</ion-label></ion-item>';
  $('diaSig').disabled = k >= hoyK();
  $('diaAnt').disabled = !S.primerDia || k <= S.primerDia;
}

/* ---------- simulador ---------- */
let simListo = false, horasTocadas = false;
function pintarSim(reset) {
  const rH = $('rHoras'), rT = $('rTemp'), rP = $('rPrecio');
  if (reset || !simListo) { horasTocadas = false; rH.value = Math.round(S.res.media * 2) / 2; rT.value = 0; rP.value = 0; simListo = true; }
  // mientras no se toque, se usa la media exacta (el deslizador va de media en media hora)
  const sim = { horas: horasTocadas ? +rH.value : S.res.media, temp: +rT.value, precio: +rP.value };
  $('vHoras').textContent = `${num(sim.horas)} h`;
  $('vTemp').textContent = sim.temp === 0 ? 'igual' : `${sim.temp > 0 ? '+' : '−'}${num(Math.abs(sim.temp))} °C`;
  $('vPrecio').textContent = sim.precio === 0 ? 'igual' : `${sim.precio > 0 ? '+' : '−'}${Math.abs(sim.precio)} %`;
  const base = S.res, s = estimar(S.cfg, sim), dif = s.previsionSim - base.prevision.total;
  $('simTotal').textContent = eur(s.previsionSim, 0);
  $('simBase').textContent = `ahora: ${eur(base.prevision.total, 0)}`;
  const chip = $('simDif');
  chip.className = 'chip ' + (Math.abs(dif) < 0.5 ? 'neutro' : dif < 0 ? 'ok' : 'mal');
  const diasFut = Math.max(s.fut.length, 1);
  chip.textContent = Math.abs(dif) < 0.5 ? 'sin cambios' : `${dif < 0 ? '−' : '+'}${eur(Math.abs(dif), 0)} · ${eur(Math.abs(dif) / diasFut * 30.4, 0)}/mes`;
  // curva acumulada
  const t = tema(), fP = 1 + sim.precio / 100;
  const ks = [...base.pas, ...base.fut].map((d) => d.k);
  let a = 0; const real = base.pas.map((d) => (a += d.eur, +a.toFixed(2)));
  let b = a; const prev = base.fut.map((d) => (b += d.eur, +b.toFixed(2)));
  let cc = a; const simv = s.fut.map((d) => (cc += d.eur, +cc.toFixed(2)));
  const n = base.pas.length, hueco = Array(n - 1).fill(null);
  grafico('figSim', {
    grid: { left: 40, right: 50, top: 34, bottom: 24 }, tooltip: { ...tooltip(t), valueFormatter: (v) => (v == null ? '' : eur(v)) },
    legend: { top: 0, left: 0, itemWidth: 16, itemHeight: 3, icon: 'rect', textStyle: { color: t.txt, fontSize: 11 } }, xAxis: ejeX(ks.map(corta), t, { hideOverlap: true }), yAxis: ejeY(t, { axisLabel: { color: t.txt, fontSize: 11, formatter: (v) => `${v} €` } }),
    series: [
      { name: 'Real', type: 'line', data: real, symbol: 'none', color: t.oscuro ? '#fff' : '#1c1c1e', lineStyle: { width: 3 } },
      { name: 'Sin cambios', type: 'line', data: [...hueco, real.at(-1), ...prev], symbol: 'none', color: t.txt, lineStyle: { width: 2, type: 'dashed' } },
      { name: 'Con cambios', type: 'line', data: [...hueco, real.at(-1), ...simv], symbol: 'none', color: t.llama, lineStyle: { width: 3 },
        areaStyle: { color: 'rgba(240,96,43,.10)' }, endLabel: { show: true, formatter: (p) => eur(p.value, 0), color: t.llama, fontWeight: 700 } },
    ],
  });
  void fP;
}

/* ---------- facturas, precios y calibración ---------- */
function pintarFacturas(r) {
  const c = S.cfg, cal = r.cal;
  $('cBase').textContent = `${num(cal.base, 1)} kWh/día`;
  $('cFactor').textContent = `${num(cal.factor, 1)} kWh/h`;
  const err = cal.det.filter((f) => f.estimado != null && f.horas >= 5);
  $('cTexto').innerHTML = cal.nInv === 0
    ? `La app ya calcula el gasto sola con las horas de caldera, usando los datos de tu caldera (${num(c.caldera.consumo_gas_max_kw)} kW al ${Math.round(c.caldera.carga_media * 100)} % de media). <b>No tienes que añadir nada.</b> Si un día quieres afinarlo, añade con el botón + una factura de invierno y el cálculo se ajustará a tu consumo real.`
    : `Calibrado con ${cal.origenFactor} y ${cal.origenBase}.` + (cal.nInv > 1 ? ` Error medio frente a tus facturas: <b>${num(err.reduce((a, f) => a + Math.abs(f.estimado / f.kwh - 1), 0) / err.length * 100, 0)} %</b>.` : ' Con más facturas de invierno, la estimación será aún más fiable.');
  const fs = [...(c.facturas || [])].map((f, i) => ({ ...f, i })).sort((a, b) => b.desde.localeCompare(a.desde));
  $('listaFacturas').innerHTML = fs.length ? fs.map((f) => {
    const d = cal.det.find((x) => x.desde === f.desde && x.hasta === f.hasta);
    const est = d?.estimado != null ? ` · calculado ${num(d.estimado, 0)}` : '';
    return `<ion-item-sliding data-i="${f.i}"><ion-item button detail="false" data-editar="${f.i}">
      <ion-label><h2>${corta(f.desde)} → ${corta(f.hasta)} ${fecha(f.hasta).getFullYear()}</h2><p>${num(f.kwh, 0)} kWh${est} · ${difDias(f.desde, f.hasta)} días</p></ion-label>
      <ion-note slot="end" class="num" style="font-size:17px;color:var(--ion-text-color)">${f.importe != null ? eur(f.importe) : '—'}</ion-note></ion-item>
      <ion-item-options side="end"><ion-item-option color="danger" data-borrar="${f.i}">Borrar</ion-item-option></ion-item-options></ion-item-sliding>`;
  }).join('') : '<ion-item><ion-label color="medium">Todavía no hay facturas.</ion-label></ion-item>';
  const ps = [...c.tarifa.precios].map((p, i) => ({ ...p, i })).sort((a, b) => b.desde.localeCompare(a.desde));
  $('listaPrecios').innerHTML = ps.map((p) => `<ion-item-sliding><ion-item>
      <ion-label><h2>Desde el ${corta(p.desde)} ${fecha(p.desde).getFullYear()}</h2><p class="num">${num(p.variable_eur_kwh * 100, 2)} cént/kWh · fijo ${eur(p.fijo_eur_mes)}/mes</p></ion-label></ion-item>
      <ion-item-options side="end"><ion-item-option color="danger" data-borrarprecio="${p.i}">Borrar</ion-item-option></ion-item-options></ion-item-sliding>`).join('')
    + '<ion-item button detail="false" id="btnNuevoPrecio"><ion-icon slot="start" name="add-circle" color="primary"></ion-icon><ion-label color="primary">Añadir precios nuevos</ion-label></ion-item>';
}

/* ---------- guardar configuración ---------- */
function repoDestino() {
  const guardado = LS.get('repo');
  if (guardado) return guardado;
  const m = location.hostname.match(/^([^.]+)\.github\.io$/);
  const seg = location.pathname.split('/').filter(Boolean)[0];
  return m && seg ? `${m[1]}/${seg}` : '';
}
async function guardarConfig(msg) {
  S.cfg.editado = new Date().toISOString();
  LS.set('cfg', JSON.stringify(S.cfg));
  recalcular();
  if (S.demo) return aviso('Guardado (demostración)');
  const token = LS.get('token'), repo = repoDestino();
  if (!token || !repo) return aviso('Guardado en este iPhone. Pon el token de GitHub en Ajustes para guardarlo siempre.', 'warning');
  try {
    const url = `https://api.github.com/repos/${repo}/contents/docs/config.enc`;
    const h = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' };
    const cur = await fetch(url, { headers: h, cache: 'no-store' });
    const sha = cur.ok ? (await cur.json()).sha : undefined;
    const body = { message: msg, content: btoa(await cifrar(S.cfg, S.key)), ...(sha ? { sha } : {}) };
    const res = await fetch(url, { method: 'PUT', headers: h, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`${res.status} ${(await res.json().catch(() => ({}))).message || ''}`);
    aviso('Guardado en GitHub', 'success');
  } catch (e) {
    aviso(`No se pudo guardar en GitHub (${e.message}). Queda guardado en este iPhone.`, 'danger');
  }
}
async function aviso(texto, color = 'dark') {
  const t = document.createElement('ion-toast');
  Object.assign(t, { message: texto, duration: 3000, position: 'top', color });
  document.body.appendChild(t); await t.present(); t.addEventListener('didDismiss', () => t.remove());
}

/* ---------- carga de datos ---------- */
async function bajar(nombre) {
  const r = await fetch(`${nombre}?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw Object.assign(new Error(nombre), { faltan: r.status === 404 });
  return r.text();
}
async function cargar() {
  if (S.demo) { prepararSerie(datosDemo()); if (!S.cfg) S.cfg = configDemo(); return; }
  const [datos, cfgTxt] = await Promise.all([bajar('datos.enc'), bajar('config.enc')]);
  prepararSerie(await descifrar(datos, S.key));
  const remota = await descifrar(cfgTxt, S.key);
  const local = JSON.parse(LS.get('cfg') || 'null');
  S.cfg = local && (local.editado || '') > (remota.editado || '') ? local : remota;
}
function recalcular() {
  S.res = estimar(S.cfg);
  pintarInicio(S.res);
  pintarHistorial(S.res);
  pintarFacturas(S.res);
  pintarSim(false);
  if (diaAbierto && hojaDiaAbierta) pintarDia();
}

async function entrar(pass) {
  const err = $('errorClave');
  err.textContent = '';
  try {
    const p = JSON.parse(await bajar('crypto.json'));
    const raw = await derivar(pass, p);
    S.key = await importar(raw);
    await cargar();
    LS.set('raw', b64e(raw));
    mostrarApp();
  } catch (e) {
    S.key = null;
    err.textContent = e.faltan ? 'Todavía no hay datos: lanza la primera sincronización en GitHub (Actions → Run workflow).'
      : e.name === 'OperationError' ? 'Contraseña incorrecta.' : `No se pudieron cargar los datos (${e.message}).`;
  }
}
function mostrarApp() {
  $('entrada').hidden = true; $('tabs').hidden = false; $('tabs').select?.('inicio');
  $('bannerDemo').hidden = !S.demo;
  recalcular();
}
function mostrarEntrada() { $('tabs').hidden = true; $('entrada').hidden = false; }

/* ---------- modo demostración ---------- */
function configDemo() {
  return { caldera: { consumo_gas_max_kw: 25.8, carga_media: 0.6, factor_pcs_pci: 1.109 }, consumo_base_kwh_dia: 3.86, dias_por_factura: 63, simulador: { ahorro_por_grado: 0.07 },
    tarifa: { iva: 0.21, precios: [{ desde: '2026-07-01', fijo_eur_mes: 8.11, variable_eur_kwh: 0.04119908, ieh_eur_kwh: 0.002016, alquiler_contador_eur_dia: 0.019068 },
      { desde: '2026-10-01', fijo_eur_mes: 8.17, variable_eur_kwh: 0.05042762, ieh_eur_kwh: 0.002016, alquiler_contador_eur_dia: 0.019068 }] },
    facturas: [{ desde: '2026-07-23', hasta: '2026-09-25', kwh: 247, importe: 35.04 }, { desde: '2026-09-25', hasta: '2026-11-26', kwh: 1580, importe: 112.4 }] };
}
function datosDemo() {
  let semilla = 7; const rnd = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const t0 = Math.floor(new Date(2026, 6, 1).getTime() / 1000), fin = Math.floor(Date.now() / 1000);
  const s = [];
  for (let t = t0; t < fin; t += PASO) {
    const d = new Date(t * 1000), dia = (d - new Date(2026, 0, 1)) / 864e5, frio = Math.max(0, Math.min(1.2, (dia - 290) / 45));
    const h = d.getHours() + d.getMinutes() / 60, finde = d.getDay() % 6 === 0;
    const p = frio * (h >= 6.5 && h < 8.5 && !finde ? 0.85 : h >= 9 && h < 13 && finde ? 0.5 : h >= 18.5 && h < 23 ? 0.65 : h < 6 ? 0.06 : 0.12);
    s.push(rnd() < p ? Math.round(600 + rnd() * 1200) : 0);
  }
  return { t0, paso: PASO, s, generado: new Date().toISOString() };
}

/* ---------- eventos ---------- */
function abrirFactura(i) {
  const fs = S.cfg.facturas || [], f = i != null ? fs[i] : null;
  const ultima = fs.map((x) => x.hasta).sort().at(-1);
  $('facTitulo').textContent = f ? 'Editar factura' : 'Nueva factura';
  $('fDesde').value = f?.desde ?? ultima ?? ''; $('fHasta').value = f?.hasta ?? '';
  $('fKwh').value = f?.kwh ?? ''; $('fImporte').value = f?.importe ?? ''; $('fAviso').textContent = '';
  $('hojaFactura').dataset.i = i ?? ''; $('hojaFactura').present();
}
const n = (v) => (v === '' || v == null ? NaN : Number(String(v).replace(',', '.')));

async function iniciar() {
  await Promise.all(['ion-app', 'ion-tabs', 'ion-modal'].map((t) => customElements.whenDefined(t)));
  $('aVersion').innerHTML = `Versión ${VERSION} · App de solo consulta: no puede encender, apagar ni cambiar la temperatura.`;
  $('hojaDia').breakpoints = [0, 0.62, 1]; $('hojaDia').initialBreakpoint = 0.62;
  $('btnEntrar').onclick = () => entrar($('clave').value || '');
  $('clave').addEventListener('keyup', (e) => { if (e.key === 'Enter') entrar($('clave').value || ''); });
  $('btnDemo').onclick = () => { S.demo = true; S.cfg = configDemo(); LS.set('demo', '1'); cargar().then(mostrarApp); };
  $('salirDemo').onclick = (e) => { e.preventDefault(); S.demo = false; S.cfg = null; LS.del('demo'); LS.del('cfg'); mostrarEntrada(); };
  $('refresher').addEventListener('ionRefresh', async (e) => { try { await cargar(); recalcular(); } catch (x) { aviso('Sin conexión: se muestran los últimos datos.', 'warning'); } e.target.complete(); });
  $('tabs').addEventListener('ionTabsDidChange', () => setTimeout(() => Object.values(graficos).forEach((g) => g.resize()), 60));
  $('segMedida').addEventListener('ionChange', () => pintarHistorial(S.res));
  $('diaAnt').onclick = () => { diaAbierto = sumar(diaAbierto, -1); pintarDia(); };
  $('diaSig').onclick = () => { diaAbierto = sumar(diaAbierto, 1); pintarDia(); };
  $('hojaDia').addEventListener('didDismiss', () => { hojaDiaAbierta = false; });
  ['rHoras', 'rTemp', 'rPrecio'].forEach((id) => $(id).addEventListener('ionInput', () => { if (id === 'rHoras') horasTocadas = true; pintarSim(false); }));
  $('simReset').onclick = () => pintarSim(true);

  $('btnNuevaFactura').onclick = () => abrirFactura(null);
  $('listaFacturas').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-borrar]'), ed = e.target.closest('[data-editar]');
    if (b) {
      const i = +b.dataset.borrar, al = document.createElement('ion-alert');
      Object.assign(al, { header: '¿Borrar esta factura?', buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Borrar', role: 'destructive', handler: () => { S.cfg.facturas.splice(i, 1); guardarConfig('Borrar factura'); } }] });
      document.body.appendChild(al); await al.present(); al.addEventListener('didDismiss', () => { al.remove(); e.target.closest('ion-item-sliding')?.close(); });
    } else if (ed) abrirFactura(+ed.dataset.editar);
  });
  $('facCancelar').onclick = () => $('hojaFactura').dismiss();
  $('facGuardar').onclick = () => {
    const f = { desde: $('fDesde').value, hasta: $('fHasta').value, kwh: n($('fKwh').value) }, imp = n($('fImporte').value);
    if (!isNaN(imp)) f.importe = imp;
    if (!f.desde || !f.hasta || f.hasta <= f.desde) return ($('fAviso').textContent = 'Revisa las fechas: la lectura actual debe ser posterior a la anterior.');
    if (f.hasta > hoyK()) return ($('fAviso').textContent = 'La lectura actual no puede ser una fecha futura.');
    if (!(f.kwh > 0)) return ($('fAviso').textContent = 'Escribe los kWh de la factura.');
    S.cfg.facturas = S.cfg.facturas || [];
    const i = $('hojaFactura').dataset.i;
    if (i !== '') S.cfg.facturas[+i] = f; else S.cfg.facturas.push(f);
    $('hojaFactura').dismiss(); guardarConfig('Factura del ' + f.desde + ' al ' + f.hasta);
  };
  $('listaPrecios').addEventListener('click', async (e) => {
    if (e.target.closest('#btnNuevoPrecio')) {
      const u = [...S.cfg.tarifa.precios].sort((a, b) => a.desde.localeCompare(b.desde)).at(-1);
      $('pDesde').value = ''; $('pFijo').value = u.fijo_eur_mes; $('pVar').value = u.variable_eur_kwh; $('pIeh').value = u.ieh_eur_kwh; $('pAlq').value = u.alquiler_contador_eur_dia;
      return $('hojaPrecio').present();
    }
    const b = e.target.closest('[data-borrarprecio]');
    if (b) {
      if (S.cfg.tarifa.precios.length < 2) return aviso('Tiene que quedar al menos un precio.', 'warning');
      S.cfg.tarifa.precios.splice(+b.dataset.borrarprecio, 1); guardarConfig('Borrar precio');
    }
  });
  $('preCancelar').onclick = () => $('hojaPrecio').dismiss();
  $('preGuardar').onclick = () => {
    const p = { desde: $('pDesde').value, fijo_eur_mes: n($('pFijo').value), variable_eur_kwh: n($('pVar').value), ieh_eur_kwh: n($('pIeh').value), alquiler_contador_eur_dia: n($('pAlq').value) };
    if (!p.desde || Object.values(p).some((v) => typeof v === 'number' && isNaN(v))) return aviso('Rellena todos los campos.', 'warning');
    S.cfg.tarifa.precios = S.cfg.tarifa.precios.filter((x) => x.desde !== p.desde).concat([p]);
    $('hojaPrecio').dismiss(); guardarConfig('Precios desde ' + p.desde);
  };

  $('btnAjustes').onclick = () => {
    $('aRepo').value = repoDestino(); $('aToken').value = LS.get('token') || '';
    $('aPot').value = S.cfg.caldera.consumo_gas_max_kw; $('aCarga').value = S.cfg.caldera.carga_media;
    $('aBase').value = S.cfg.consumo_base_kwh_dia; $('aDias').value = S.cfg.dias_por_factura || 63;
    $('hojaAjustes').present();
  };
  $('ajCerrar').onclick = () => {
    const repo = String($('aRepo').value || '').trim(), tok = String($('aToken').value || '').trim();
    repo ? LS.set('repo', repo) : LS.del('repo'); tok ? LS.set('token', tok) : LS.del('token');
    const c = S.cfg, antes = JSON.stringify([c.caldera.consumo_gas_max_kw, c.caldera.carga_media, c.consumo_base_kwh_dia, c.dias_por_factura]);
    const v = (id, def) => { const x = n($(id).value); return isNaN(x) ? def : x; };
    c.caldera.consumo_gas_max_kw = v('aPot', c.caldera.consumo_gas_max_kw); c.caldera.carga_media = v('aCarga', c.caldera.carga_media);
    c.consumo_base_kwh_dia = v('aBase', c.consumo_base_kwh_dia); c.dias_por_factura = Math.round(v('aDias', c.dias_por_factura || 63));
    $('hojaAjustes').dismiss();
    if (antes !== JSON.stringify([c.caldera.consumo_gas_max_kw, c.caldera.carga_media, c.consumo_base_kwh_dia, c.dias_por_factura])) guardarConfig('Ajustes');
  };
  $('aActualizar').onclick = async () => { try { await cargar(); recalcular(); aviso('Datos actualizados', 'success'); } catch { aviso('Sin conexión', 'warning'); } };
  $('aSalir').onclick = () => { LS.del('raw'); LS.del('cfg'); LS.del('demo'); S.key = null; $('hojaAjustes').dismiss(); mostrarEntrada(); };

  // arranque
  if (LS.get('demo')) { S.demo = true; S.cfg = configDemo(); await cargar(); return mostrarApp(); }
  const raw = LS.get('raw');
  if (raw) {
    try { S.key = await importar(b64d(raw)); await cargar(); return mostrarApp(); }
    catch (e) { if (e.name === 'OperationError') LS.del('raw'); }
  }
  mostrarEntrada();
}

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => S.res && recalcular());
window.addEventListener('load', () => { const go = () => (window.echarts ? iniciar() : setTimeout(go, 50)); go(); });
window.__calc = { estimar, coste, calibrar, prepararSerie, S, datosDemo, configDemo };
}
