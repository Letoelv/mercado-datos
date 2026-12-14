#!/usr/bin/env node
// =============================================================
// datos.js — la herramienta del repositorio de datos del Simulador 2050
// =============================================================
// La usa la tarea programada que rehace el relevamiento (y la que rehace los datos institucionales, y la de los canales de YouTube). Revisa lo que está por subir con
// EL MISMO código que usa la página para leerlo (va copiado más abajo, sin cambios: lo escribe build.js al armar la página), cifra el
// relevamiento y lleva el índice que la página consulta. No necesita instalar nada: solo Node 18 o más nuevo.
//
//   node herramientas/datos.js estado                          qué hay publicado y si está sano
//   node herramientas/datos.js abrir                           descifra el relevamiento publicado en trabajo/relevamiento.json (para editarlo)
//   node herramientas/datos.js revisar-relevamiento <archivo>  lo revisa y dice qué cambió contra el publicado; no escribe nada
//   node herramientas/datos.js publicar-relevamiento <archivo> lo revisa, lo cifra y actualiza datos/relevamiento.cif.json y datos/indice.json
//   node herramientas/datos.js revisar-flujos <archivo>        lo mismo para los datos institucionales
//   node herramientas/datos.js publicar-flujos <archivo>       actualiza datos/flujos.json y datos/indice.json
//   node herramientas/datos.js abrir-canales                   descifra la lista de canales de YouTube publicada en trabajo/canales.json (18.2)
//   node herramientas/datos.js revisar-canales <archivo>       la revisa contra la publicada; no escribe nada
//   node herramientas/datos.js publicar-canales <archivo>      la revisa, la cifra y actualiza datos/canales.cif.json y datos/indice.json
//
// La llave del relevamiento (y de los canales) va en la variable de entorno SIM2050_LLAVE (32 bytes en base64url). Nunca se escribe en el repositorio.
// Después de publicar hay que confirmar y subir:  git add datos && git commit -m "…" && git push
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto"), zlib = require("zlib");
const RAIZ = path.resolve(__dirname, ".."), DATOS = path.join(RAIZ, "datos"), TRABAJO = path.join(RAIZ, "trabajo");
const F_IND = path.join(DATOS, "indice.json"), F_REL = path.join(DATOS, "relevamiento.cif.json"), F_FLU = path.join(DATOS, "flujos.json"), F_CAN = path.join(DATOS, "canales.cif.json");

// ---- lo que sigue, hasta la marca de fin, es código de la página (versión 21.7), copiado por build.js: no editar acá ----
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const relevVistas = () => ["hoy","alarmas","calendario","trading","semaforo","dots","estrategias","scalping","mueven","flujo","lectura","flujos","opciones","indic","analistas","canales","modelos","mercado","fundamentales","proy","simulador","activos","adopcion","posiciones","riesgo","prueba","registro","metodo","vision"];
// ---- relev_valida.js ----
// =============================================================
// REVISIÓN DEL RELEVAMIENTO (17.1) — de un objeto cualquiera a un relevamiento que las vistas pueden leer sin sorpresas
// =============================================================
// Estaba en app.js. Va aparte porque ahora lo usan tres: la página (al abrir, al cargar un archivo y cuando llega uno nuevo del repositorio
// de datos), el armado y la herramienta del repositorio que revisa lo que la tarea semanal está por subir. Es el mismo texto en los tres:
// build.js lo copia tal cual a datos-repo/herramientas/datos.js. No toca el documento ni la memoria del navegador.
// Necesita de afuera: MESES_LARGOS (nucleo.js) y relevVistas(), que devuelve los ids de las vistas a las que una fuerza puede enlazar.
// ---------- el relevamiento (EDITORIAL) es un bloque de datos que se puede reemplazar entero: se revisa una vez al cargar ----------
// Garantiza los tipos que las vistas esperan, descarta lo que venga mal formado (y lo anota) y no deja pasar direcciones que no sean web.
function sanoEditorial(E){
  // texto: solo textos y números (un objeto o un arreglo no es un texto) y con tope de largo; listas: con tope de elementos
  const D = [], lista = (x, tope) => { if(!Array.isArray(x)) return []; const t = tope || 400; if(x.length > t){ D.push((x.length - t) + " elementos de más en una lista"); return x.slice(0, t); } return x; },
    txt = x => { const s = typeof x === "string" ? x : typeof x === "number" && isFinite(x) ? String(x) : ""; return s.length > 6000 ? s.slice(0, 6000) + "…" : s; }, num = x => typeof x === "number" && isFinite(x) ? x : (typeof x === "string" && x.trim() !== "" && isFinite(+x) ? +x : NaN);
  const fechaReal = (y, m, d) => y >= 2009 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31 && new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d, aMedio = f => f.length === 7 ? f + "-15" : f;
  const url = u => /^https?:\/\//i.test(txt(u)) ? txt(u) : null, fu = s => lista(s).filter(x => x && typeof x === "object").map(x => ({n:txt(x.n) || "fuente", u:url(x.u), f:x.f == null ? null : txt(x.f)}));
  const isoOk = f => { const m = /^(\d{4})-(\d\d)(?:-(\d\d))?$/.exec(typeof f === "string" ? f : ""); return !!m && fechaReal(+m[1], +m[2], m[3] ? +m[3] : 1); };          // un texto, con forma de fecha y que exista en el calendario
  E.fecha = isoOk(E.fecha) ? E.fecha : "2026-11-15"; { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(E.fecha); E.fechaTxt = txt(E.fechaTxt) || (m ? +m[3] + " de " + MESES_LARGOS[+m[2] - 1] + " de " + m[1] : E.fecha); }
  E.fechaAn = /^\d{4}-\d\d-\d\d$/.test(txt(E.fechaAn)) && E.fechaAn >= E.fecha ? E.fechaAn : null;          // las fichas de analistas pueden estar más al día que la lectura
  E.precio = num(E.precio) > 0 ? num(E.precio) : NaN;
  const R = E.ref && typeof E.ref === "object" ? E.ref : {}; for(const k of ["minimo", "costoRecientes", "dxy", "diezAnios", "etfMes", "stable"]) R[k] = num(R[k]); R.minimoTxt = txt(R.minimoTxt) || "Mínimo del ciclo"; R.minimoF = isoOk(R.minimoF) && R.minimoF.length === 10 ? R.minimoF : null; R.techoF = isoOk(R.techoF) && R.techoF.length === 10 ? R.techoF : null; E.ref = R;
  const L = E.lectura && typeof E.lectura === "object" ? E.lectura : (D.push("lectura"), {}); E.lectura = L;
  L.veredicto = txt(L.veredicto); L.bajada = txt(L.bajada); L.resumenReflexion = txt(L.resumenReflexion);
  L.resumen = lista(L.resumen).filter(r => r && txt(r.d)).map(r => ({t:txt(r.t), d:txt(r.d), c:r.c ? txt(r.c) : null, s:fu(r.s)}));
  L.fuerzas = lista(L.fuerzas, 60).filter(f => f && typeof f === "object" && txt(f.t) || (D.push("una fuerza"), false)).map((f, i) => ({l:num(f.l) < 0 ? -1 : 1, w:Math.max(0, Math.min(3, Math.round(num(f.w)) || 0)), k:txt(f.k) || "f" + i, t:txt(f.t), c:txt(f.c), d:txt(f.d), s:fu(f.s), ir:f.ir && relevVistas().indexOf(f.ir) >= 0 ? f.ir : null}));
  L.bloques = lista(L.bloques, 40).filter(b => b && typeof b === "object" && txt(b.t) && lista(b.cifras).some(c => c && typeof c === "object") || (D.push("un tema"), false)).map((b, i) => ({id:txt(b.id) || "b" + i, t:txt(b.t), l:num(b.l) < 0 ? -1 : num(b.l) > 0 ? 1 : 0, v:txt(b.v), d:txt(b.d), s:fu(b.s),
    cifras:lista(b.cifras).filter(c => c && typeof c === "object").map(c => ({n:txt(c.n), v:txt(c.v), s:txt(c.s), f:fu(c.f)}))}));
  L.cambiaria = lista(L.cambiaria).filter(c => c && txt(c.t)).map(c => ({l:num(c.l) < 0 ? -1 : 1, t:txt(c.t), d:txt(c.d), s:fu(c.s), cond:c.cond && typeof c.cond === "object" && num(c.cond.nivel) > 0 ? {tipo:txt(c.cond.tipo), nivel:num(c.cond.nivel)} : null}));
  L.reflexion = lista(L.reflexion).filter(t => typeof t === "string" && t);
  // calendario: fecha como [año, mes, día] o como texto "2026-11-16"; siempre en orden
  E.calendario = lista(E.calendario, 200).map(c => { if(!c) return null; let f = c.f; if(typeof f === "string"){ const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(f); f = m ? [+m[1], +m[2], +m[3]] : null; }
      if(!Array.isArray(f) || f.length < 3 || !f.slice(0, 3).every(x => Number.isInteger(+x)) || !fechaReal(+f[0], +f[1], +f[2]) || !txt(c.t)){ D.push("una fecha del calendario"); return null; }
      const s = c.s && typeof c.s === "object" ? fu([c.s])[0] : null; return {f:f.slice(0, 3).map(Number), t:txt(c.t), s:s && s.u ? s : null}; })
    .filter(Boolean).sort((a, b) => (a.f[0] - b.f[0])*400 + (a.f[1] - b.f[1])*32 + (a.f[2] - b.f[2]));
  // cada extracto se arma campo por campo (nada pasa sin revisar): las cifras, solo números positivos; fa, np y pl, textos
  const cifrasDe = o => { if(!o || typeof o !== "object" || Array.isArray(o)) return null; const r = {}; for(const k of ["valor_justo", "objetivo", "piso"]) if(num(o[k]) > 0) r[k] = num(o[k]); return Object.keys(r).length ? r : null; };
  const extracto = e => { if(!e || typeof e !== "object" || !isoOk(e.f) || !txt(e.t)) return null; const o = {f:e.f, t:txt(e.t), m:txt(e.m), u:url(e.u), pos:txt(e.pos) || null, n:cifrasDe(e.n)}; for(const k of ["fa", "np", "pl"]) if(txt(e[k])) o[k] = txt(e[k]); return o; };
  const idsVistos = {};
  E.analistas = lista(E.analistas, 200).map((a, i) => { if(!a || typeof a !== "object" || !txt(a.n) || !a.postura || typeof a.postura !== "object" || !txt(a.postura.t) || !isoOk(a.postura.f)){ D.push("un analista"); return null; }
      const l = a.l == null || typeof a.l === "object" || !isFinite(+a.l) ? null : Math.max(-2, Math.min(2, Math.round(+a.l)));
      // el id va a parar a atributos y a selectores: solo letras, números y guiones, y sin repetirse
      let id = (txt(a.id) || txt(a.n)).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "an" + i; if(idsVistos[id]){ idsVistos[id]++; id += "-" + idsVistos[id]; } else idsVistos[id] = 1;
      const o = {id, n:txt(a.n), rol:txt(a.rol), tipo:txt(a.tipo), marco:txt(a.marco), l, grupo:a.grupo === 1 ? 1 : 2, sinPrecio:a.sinPrecio === true, corto:txt(a.corto) || null, nota:txt(a.nota) || null, postura:{t:txt(a.postura.t), f:a.postura.f},
        ex:lista(a.ex, 60).map(extracto).filter(Boolean), serie:Array.isArray(a.serie) ? lista(a.serie, 60).filter(x => Array.isArray(x) && isoOk(x[0]) && num(x[1]) > 0).map(x => txt(x[2]) ? [x[0], num(x[1]), txt(x[2])] : [x[0], num(x[1])]) : null,
        modeloFuente:a.modeloFuente && typeof a.modeloFuente === "object" && url(a.modeloFuente.u) ? {n:txt(a.modeloFuente.n), u:url(a.modeloFuente.u)} : null};
      if(txt(a.modelo)) o.modelo = txt(a.modelo); if(txt(a.sello)) o.sello = txt(a.sello); return o; }).filter(Boolean);
  E.mesas = lista(E.mesas, 100).map((m, i) => { if(!m || typeof m !== "object" || !txt(m.q) || !isoOk(m.f)){ D.push("una mesa"); return null; }
      return {id:"m" + i, q:txt(m.q), f:m.f, t:txt(m.t), m:txt(m.m), u:url(m.u), obj:num(m.obj) > 0 ? num(m.obj) : null, ref:num(m.ref) > 0 ? num(m.ref) : null, piso:num(m.piso) > 0 ? num(m.piso) : null, plazo:txt(m.plazo) || null,
        antes:lista(m.antes, 20).filter(a => a && isoOk(a.f) && txt(a.t)).map(a => ({f:a.f, t:txt(a.t), u:url(a.u)}))}; }).filter(Boolean);
  E.fuera = lista(E.fuera).filter(x => x && txt(x.n)).map(x => ({n:txt(x.n), motivo:txt(x.motivo)}));
  // afirmaciones con regla medible: las usaba «Aciertos» (retirado en la versión 14). Se siguen leyendo para que un relevamiento viejo cargue igual;
  // solo pasan las que traen todo lo que su regla necesita
  const cond = k => k && typeof k === "object" && (k.lado === "arriba" || k.lado === "abajo") && num(k.nivel) > 0 ? {lado:k.lado, nivel:num(k.nivel), semanal:k.semanal === true} : null;
  E.aciertos = lista(E.aciertos, 600).map(c => { if(!c || typeof c !== "object" || !txt(c.quien) || !isoOk(c.f) || !txt(c.dijo) || ["toca", "aguanta", "tope", "ventana", "direccion"].indexOf(c.t) < 0){ D.push("una afirmación"); return null; }
      const o = {quien:txt(c.quien), qid:c.qid ? txt(c.qid) : null, esMesa:c.esMesa === true, f:c.f, inicio:isoOk(c.inicio) ? c.inicio : null, m:txt(c.m), u:url(c.u), dijo:txt(c.dijo), t:c.t, nivel:num(c.nivel) > 0 ? num(c.nivel) : null, pct:isFinite(num(c.pct)) ? num(c.pct) : null,
        hasta:isoOk(c.hasta) ? c.hasta : null, v0:isoOk(c.v0) ? c.v0 : null, v1:isoOk(c.v1) ? c.v1 : null, signo:num(c.signo) < 0 ? -1 : 1, lado:c.lado === "arriba" || c.lado === "abajo" ? c.lado : null, semanal:c.semanal === true, si:cond(c.si), anula:cond(c.anula), nota:c.nota ? txt(c.nota) : null,
        tol:typeof c.tol === "number" && c.tol >= 0 && c.tol <= 25 ? c.tol : null};          // tolerancia propia de la afirmación; sin ella valía la general
      if((o.t === "toca" && !o.nivel) || ((o.t === "aguanta" || o.t === "tope") && !o.nivel && o.pct == null) || (o.t === "ventana" && !(o.v0 && o.v1)) || (o.t === "direccion" && !o.hasta)){ D.push("una afirmación"); return null; }
      // un campo opcional que vino pero no se entiende CAMBIA la regla (una condición que se pierde, un plazo que desaparece): esa afirmación no se evalúa
      const vino = k => c[k] != null && c[k] !== "", fuera = x => !(x > 1 && x < 1e8);
      if((vino("hasta") && !o.hasta) || (vino("inicio") && !o.inicio) || (vino("si") && !o.si) || (vino("anula") && !o.anula) || (vino("nivel") && !o.nivel) || (vino("v0") && !o.v0) || (vino("v1") && !o.v1) || (vino("pct") && (o.pct == null || Math.abs(o.pct) > 90)) || (o.nivel && fuera(o.nivel)) || (o.si && fuera(o.si.nivel)) || (o.anula && fuera(o.anula.nivel)) ||
         (vino("tol") && o.tol == null) || (o.hasta && aMedio(o.hasta) < aMedio(o.inicio || o.f)) || (o.v0 && o.v1 && aMedio(o.v0) > aMedio(o.v1))){ D.push("una afirmación con un campo que no se entiende"); return null; }
      return o; }).filter(Boolean);
  E.sintesis = lista(E.sintesis).filter(x => x && txt(x.t) && txt(x.d)).map(x => ({t:txt(x.t), d:txt(x.d)}));
  E.descartes = D;
  return E;
}
function relevValido(o){
  if(!o || typeof o !== "object" || Array.isArray(o)) return "No es un relevamiento: el archivo no tiene la forma esperada.";
  if(!o.lectura || typeof o.lectura !== "object" || !o.lectura.veredicto) return "Le falta la lectura (el veredicto y sus fuerzas).";
  if(!Array.isArray(o.analistas) || !o.analistas.length) return "Le falta la lista de analistas.";
  if(typeof o.fecha !== "string" || !/^\d{4}-\d\d-\d\d$/.test(o.fecha)) return "Le falta la fecha del relevamiento, como 2026-11-16.";
  { const ms = Date.parse(o.fecha + "T00:00:00Z"); if(!isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== o.fecha || o.fecha < "2009-01-03") return "La fecha del relevamiento (" + o.fecha + ") no existe en el calendario.";
    if(ms > Date.now() + 2*864e5) return "La fecha del relevamiento (" + o.fecha + ") está en el futuro: con esa fecha nunca lo reemplazaría una página más nueva."; }
  return null;
}
// Solo se copian los campos que la página conoce, y nunca una clave que pueda cambiar el prototipo de un objeto:
// JSON.parse deja "__proto__" como propiedad propia y Object.assign la habría convertido en el prototipo de EDITORIAL.
const RELEV_CAMPOS = ["fecha", "fechaTxt", "fechaAn", "precio", "ref", "lectura", "calendario", "analistas", "mesas", "fuera", "aciertos", "sintesis", "descartes"];
const sinClavesDeObjeto = (k, v) => k === "__proto__" || k === "constructor" || k === "prototype" ? undefined : v;
// De un objeto cualquiera (un archivo elegido por la persona, lo que llega del repositorio) a un relevamiento revisado; si no sirve, un error
// que dice por qué. No aplica nada: eso lo hace relevAplicar (app.js) con lo que devuelve.
function relevRevisar(obj){
  const crudo = JSON.stringify(obj); if(!crudo) throw new Error("No es un relevamiento: el archivo no tiene la forma esperada.");
  if(crudo.length > 2e6) throw new Error("El archivo pesa " + (crudo.length/1e6).toFixed(1).replace(".", ",") + " MB: un relevamiento ronda los 0,2 MB.");
  const copia = JSON.parse(crudo, sinClavesDeObjeto), mal = relevValido(copia); if(mal) throw new Error(mal);
  delete copia.analistasTodos; delete copia.descartes; sanoEditorial(copia);
  if(!copia.analistas.length || !copia.lectura.veredicto) throw new Error("Después de revisarlo no quedó ningún analista o ninguna lectura utilizable.");
  return copia;
}

// ---- flujos_valida.js ----
// =============================================================
// FLUJOS_VALIDA (versión 15) — revisa y normaliza un bloque de datos del relevamiento institucional (ETF, Strategy, tesorerías y
// objetivos de las firmas) antes de usarlo: el que trae la página, uno nuevo que carga la persona en la privada y flujos.json al armar.
// La tarea semanal lo usa igual desde Node (pruebas/valida_flujos.js). Solo pasan los campos que la página conoce, con su tipo;
// los enlaces tienen que ser https y las fechas reales y no futuras. El consenso de los objetivos se recalcula con la lista
// (agrupado por el año del horizonte; cuartiles por interpolación lineal), así nunca contradice a sus propios datos.
// =============================================================
function flujosSano(o, hoyMs){
  const err = [], aviso = [], hoy = hoyMs || Date.now();
  const esObj = x => x && typeof x === "object" && !Array.isArray(x);
  const fechaOk = x => { if(typeof x !== "string" || !/^\d{4}-\d\d-\d\d$/.test(x)) return false; const ms = Date.parse(x + "T00:00:00Z");
    return isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === x && x >= "2009-01-03" && ms <= hoy + 2*864e5; };
  // la fecha de un dato puede ser aproximada: «2026-05» (el mes) o «<=2026-03-25» (a más tardar)
  const fechaDato = x => { if(typeof x !== "string") return false; const m = /^(<=)?(\d{4})-(\d\d)(?:-(\d\d))?$/.exec(x); if(!m) return false;
    return fechaOk(m[2] + "-" + m[3] + "-" + (m[4] || "01")); };
  const urlOk = x => typeof x === "string" && x.length <= 600 && /^https:\/\/[^\s"'<>\\]+$/.test(x);
  const txt = (x, max) => typeof x === "string" ? x.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max || 400) : null;
  const num = (x, lo, hi) => typeof x === "number" && isFinite(x) && x >= lo && x <= hi ? x : null;
  // un dato con valor, fecha y fuente: {v, f, u} (y si viene, der: cuántos días tiene de derivado, n: nombre)
  function dato(x, ruta, lo, hi, opc){
    if(!esObj(x)){ if(!opc) err.push(ruta + ": falta"); return null; }
    const v = num(x.v, lo, hi); if(v == null){ err.push(ruta + ".v: tiene que ser un número entre " + lo + " y " + hi); return null; }
    const out = {v};
    if(fechaDato(x.f)) out.f = x.f; else err.push(ruta + ".f: fecha inválida o futura");
    if(x.u != null){ if(urlOk(x.u)) out.u = x.u; else err.push(ruta + ".u: el enlace tiene que empezar con https://"); } else if(!opc) aviso.push(ruta + ": sin enlace a la fuente");
    if(num(x.der, -1e12, 1e12) != null) out.der = x.der; if(txt(x.n, 80)) out.n = txt(x.n, 80);
    return out;
  }
  function lista(x, ruta, min, max, fn){
    if(!Array.isArray(x)){ err.push(ruta + ": tiene que ser una lista"); return []; }
    const out = []; x.slice(0, max).forEach((y, i) => { const z = esObj(y) ? fn(y, ruta + "[" + i + "]") : (err.push(ruta + "[" + i + "]: no es un objeto"), null); if(z) out.push(z); });
    if(out.length < min) err.push(ruta + ": hacen falta al menos " + min);
    return out;
  }
  const conFuente = (y, ruta, out) => { if(fechaDato(y.f)) out.f = y.f; else err.push(ruta + ".f: fecha inválida o futura"); if(urlOk(y.u)) out.u = y.u; else err.push(ruta + ".u: el enlace tiene que empezar con https://"); return out; };
  if(!esObj(o)) return {F:null, errores:["No es un bloque de datos (se esperaba un objeto JSON)."], avisos:[]};
  const F = {};
  if(fechaOk(o.fecha)) F.fecha = o.fecha; else err.push("fecha: falta o es inválida (AAAA-MM-DD, no futura)");
  // ---- ETF ----
  const E = o.etf; F.etf = {};
  if(!esObj(E)) err.push("etf: falta");
  else {
    const e = F.etf;
    e.total = dato(E.total, "etf.total", 0, 21e6);
    e.emisores = lista(E.emisores, "etf.emisores", 3, 40, (y, r) => { const t = txt(y.t, 12), btc = num(y.btc, 0, 21e6); if(!t || btc == null){ err.push(r + ": falta el código (t) o los bitcoins (btc)"); return null; }
      return conFuente(y, r, {t, e:txt(y.e, 60) || "", btc}); });
    e.acumulado = dato(E.acumulado, "etf.acumulado", -1e12, 1e13);
    e.ytd = dato(E.ytd, "etf.ytd", -1e12, 1e12);
    // el flujo del mes en curso: «mes» con su nombre (n); los archivos viejos traen «nov»
    const mes = E.mes || E.nov; e.mes = dato(mes, "etf.mes", -1e12, 1e12); if(e.mes && !e.mes.n) e.mes.n = E.mes ? "el mes" : "noviembre";
    e.aum = dato(E.aum, "etf.aum", 0, 1e13);
    if(esObj(E.costoBase)){ const c = E.costoBase, v = num(c.v, 1000, 1e7), r = Array.isArray(c.rango) && c.rango.length === 2 ? c.rango.map(x => num(x, 1000, 1e7)) : null;
      if(v == null || !r || r.some(x => x == null)) err.push("etf.costoBase: hace falta v y un rango de dos números");
      else e.costoBase = {v, rango:r, f:fechaDato(c.f) ? c.f : (err.push("etf.costoBase.f: fecha inválida"), null), fuentes:lista(c.fuentes, "etf.costoBase.fuentes", 1, 10, (y, ru) => { const vv = num(y.v, 1000, 1e7); if(vv == null){ err.push(ru + ".v: falta"); return null; } return conFuente(y, ru, {v:vv, n:txt(y.n, 80) || "estimación"}); })};
    } else err.push("etf.costoBase: falta");
    e.advertencia = typeof E.advertencia === "string" ? txt(E.advertencia, 400) : !!E.advertencia;
    e.eth = esObj(E.eth) ? {aum:dato(E.eth.aum, "etf.eth.aum", 0, 1e13), ytd:dato(E.eth.ytd, "etf.eth.ytd", -1e12, 1e12)} : (err.push("etf.eth: falta"), null);
    if(e.eth && E.eth.pct) e.eth.pct = dato(E.eth.pct, "etf.eth.pct", 0, 100, true);
    e.sol = esObj(E.sol) ? {aum:dato(E.sol.aum, "etf.sol.aum", 0, 1e13), ytd:dato(E.sol.ytd, "etf.sol.ytd", -1e12, 1e12)} : (err.push("etf.sol: falta"), null);
  }
  // ---- Strategy ----
  const S = o.strategy; F.strategy = {};
  if(!esObj(S)) err.push("strategy: falta");
  else {
    const s = F.strategy;
    s.btc = dato(S.btc, "strategy.btc", 0, 21e6); s.costo = dato(S.costo, "strategy.costo", 1000, 1e7);
    if(esObj(S.vendidos)){ const vv = S.vendidos.v; let v = null;
      if(typeof vv === "number") v = num(vv, 0, 21e6);
      else if(esObj(vv)){ v = {}; for(const k of Object.keys(vv).slice(0, 12)){ const x = vv[k]; if(typeof x === "number" && isFinite(x)) v[k] = x; else if(typeof x === "string") v[k] = txt(x, 200); } }
      if(v == null) err.push("strategy.vendidos.v: número u objeto"); else s.vendidos = conFuente(S.vendidos, "strategy.vendidos", {v});
    } else err.push("strategy.vendidos: falta");
    s.convertibles = lista(S.convertibles, "strategy.convertibles", 1, 20, (y, r) => { const se = txt(y.s, 20), p = num(y.p, 0, 1e5); if(!se || p == null){ err.push(r + ": falta la serie (s) o el principal en millones (p)"); return null; }
      const out = {s:se, p, c:num(y.c, 0, 30)}; for(const k of ["put", "vto"]) if(y[k] != null){ if(typeof y[k] === "string" && /^\d{4}-\d\d-\d\d$/.test(y[k])) out[k] = y[k]; else err.push(r + "." + k + ": fecha AAAA-MM-DD"); }
      if(num(y.conv, 0, 1e6) != null) out.conv = y.conv; return conFuente(y, r, out); });
    s.preferidas = lista(S.preferidas || [], "strategy.preferidas", 0, 20, (y, r) => { const se = txt(y.s, 20); if(!se){ err.push(r + ".s: falta"); return null; }
      return conFuente(y, r, {s:se, tasa:txt(String(y.tasa == null ? "" : y.tasa), 40), liq:num(y.liq, 0, 1e6), div:num(y.div, 0, 1e6)}); });
    s.obligaciones = dato(S.obligaciones, "strategy.obligaciones", 0, 1e11); s.reserva = dato(S.reserva, "strategy.reserva", 0, 1e11); s.meses = dato(S.meses, "strategy.meses", 0, 600);
    s.mnav = dato(S.mnav, "strategy.mnav", 0, 50); s.mnavEV = dato(S.mnavEV, "strategy.mnavEV", 0, 50);
    s.condiciones = lista(S.condiciones || [], "strategy.condiciones", 0, 12, (y, r) => { const v = txt(y.v, 400); if(!v){ err.push(r + ".v: falta el texto"); return null; } return conFuente(y, r, {v}); });
    if(esObj(S.msci) && txt(S.msci.v, 400)) s.msci = conFuente(S.msci, "strategy.msci", {v:txt(S.msci.v, 400)});
  }
  // ---- tesorerías ----
  F.tesorerias = lista(o.tesorerias, "tesorerias", 3, 40, (y, r) => { const n = txt(y.n, 60), btc = num(y.btc, 0, 21e6); if(!n || btc == null){ err.push(r + ": falta el nombre (n) o los bitcoins (btc)"); return null; }
    return conFuente(y, r, {n, tk:txt(y.tk, 16) || "", btc, deuda:txt(y.deuda, 500) || "Sin dato verificado."}); });
  F.totalEmpresas = dato(o.totalEmpresas, "totalEmpresas", 0, 21e6);
  // ---- objetivos de las firmas y su consenso ----
  const O = o.objetivos; F.objetivos = {btc:[]};
  if(!esObj(O)) err.push("objetivos: falta");
  else {
    F.objetivos.btc = lista(O.btc, "objetivos.btc", 4, 60, (y, r) => { const firma = txt(y.firma, 60), hz = txt(String(y.h == null ? "" : y.h), 40), v = num(y.v, 1000, 1e8); if(!firma || !hz || v == null){ err.push(r + ": falta firma, horizonte (h) o valor (v)"); return null; }
      return conFuente(y, r, {firma, h:hz, v, txt:txt(String(y.txt == null ? v : y.txt), 80), nota:txt(y.nota, 300) || ""}); });
    const G = flujosConsenso(F.objetivos.btc, F.fecha);
    F.objetivos.grupos = G;
    for(const a of Object.keys(G)) F.objetivos["c" + a] = G[a];
    if(!F.objetivos.c2026 && F.fecha && F.fecha < "2027-01-01") err.push("objetivos: no quedó ningún objetivo para fin de 2026");
  }
  return {F:err.length ? null : F, errores:err, avisos:aviso};
}
// el año de un horizonte escrito como «2026», «mediados-2027» o «12m (oct-2027)»; «12m» solo, el año de la fecha más un año
function flujosAnio(hz, fecha){ const m = /(20\d\d)/.exec(hz || ""); if(m) return +m[1]; if(/12\s*m/i.test(hz || "") && fecha) return +fecha.slice(0, 4) + 1; return null; }
// mediana y cuartiles por interpolación lineal (como numpy), por año del horizonte
function flujosConsenso(L, fecha){
  const q = (s, p) => { const r = (s.length - 1)*p, i = Math.floor(r), j = Math.min(s.length - 1, i + 1); return s[i] + (r - i)*(s[j] - s[i]); };
  const por = {}; for(const x of L){ const a = flujosAnio(x.h, fecha); if(a) (por[a] = por[a] || []).push(x.v); }
  const out = {};
  for(const a of Object.keys(por).sort()){ const s = por[a].slice().sort((x, y) => x - y); if(s.length < 2) continue;
    const q1 = q(s, 0.25), q3 = q(s, 0.75);
    out[a] = {n:s.length, valores:s, mediana:q(s, 0.5), media:Math.round(s.reduce((x, y) => x + y, 0)/s.length), min:s[0], max:s[s.length - 1], q1, q3, iqr:q3 - q1, f:fecha || null}; }
  return out;
}
// los dos horizontes que todavía no pasaron (para Analistas y Hoy): [{anio, c}, …]
function consensoProximos(O, hoyAnio){ const G = O && O.grupos ? O.grupos : {c2026:O && O.c2026, c2027:O && O.c2027};
  const L = O && O.grupos ? Object.keys(G).map(a => ({anio:+a, c:G[a]})) : [{anio:2026, c:O && O.c2026}, {anio:2027, c:O && O.c2027}];
  return L.filter(x => x.c && x.c.n && x.anio >= hoyAnio).sort((a, b) => a.anio - b.anio).slice(0, 2); }

// ---- canales_valida.js (18.2) ----
// @privado — solo en la versión privada (el armado lo deja afuera de la pública)
// =============================================================
// CANALES DE YOUTUBE (18.2) — la revisión de lo que llega del repositorio de datos
// =============================================================
// Una tarea programada mira los lunes y los jueves si los canales elegidos publicaron videos desde la última revisión, y de cada video nuevo
// deja un resumen armado con el título y la descripción (no con lo que se dice adentro: la tarea no mira los videos). Este código lo usan la
// página, al abrir lo que llega, y la herramienta del repositorio de datos antes de cifrar y publicar (build.js lo copia en herramientas/datos.js).
// canalesRevisar devuelve {C, err, aviso}: C es una copia con solo los campos conocidos, del video más nuevo al más viejo (null si hay errores).
const CANALES_FORMATO = "sim2050-canales-1", CANALES_TOPE = 800, CANALES_REVISIONES = 60;
const CANALES_TEMAS = [["bitcoin", "Bitcoin"], ["cripto", "Cripto"], ["macro", "Macro"], ["acciones", "Acciones"], ["oro", "Oro"], ["otro", "Otros temas"]];
const CANALES_DE = ["título", "título y descripción"];
function canalesRevisar(o){
  const err = [], aviso = [], RE_F = /^\d{4}-\d\d-\d\d$/, RE_T = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
  const raro = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;          // controles y marcas que dan vuelta el texto
  const texto = (v, min, max) => typeof v === "string" && v.trim().length >= min && v.length <= max && !raro.test(v);
  const hora = v => typeof v === "string" && RE_T.test(v) && isFinite(Date.parse(v));
  if(!o || typeof o !== "object" || Array.isArray(o)) return {C:null, err:["no es un objeto"], aviso};
  if(o.formato !== CANALES_FORMATO) err.push("el formato no es " + CANALES_FORMATO);
  if(typeof o.fecha !== "string" || !RE_F.test(o.fecha) || !isFinite(Date.parse(o.fecha + "T00:00:00Z"))) err.push("«fecha» tiene que ser AAAA-MM-DD");
  if(!hora(o.revisado)) err.push("«revisado» tiene que ser una hora completa en UTC (AAAA-MM-DDTHH:MM:SSZ)");
  const C = {formato:CANALES_FORMATO, fecha:o.fecha, revisado:o.revisado, canales:[], videos:[], revisiones:[]};
  // los canales: id del canal de YouTube, nombre, dirección del canal, idioma y hasta qué publicación se revisó
  const ids = new Map();
  if(!Array.isArray(o.canales) || !o.canales.length || o.canales.length > 40) err.push("«canales» tiene que ser una lista de 1 a 40 canales");
  else o.canales.forEach((c, i) => {
    const q = "canal " + (i + 1) + (c && typeof c.n === "string" ? " (" + c.n.slice(0, 30) + ")" : "");
    if(!c || typeof c !== "object" || Array.isArray(c)){ err.push(q + ": no es un objeto"); return; }
    if(typeof c.id !== "string" || !/^UC[\w-]{22}$/.test(c.id)) err.push(q + ": «id» no es el de un canal de YouTube (UC y 22 caracteres)");
    else if(ids.has(c.id)) err.push(q + ": el canal está repetido");
    if(!texto(c.n, 1, 60)) err.push(q + ": falta el nombre o es muy largo");
    if(typeof c.u !== "string" || !/^https:\/\/www\.youtube\.com\/(@[\w.-]{2,60}|channel\/UC[\w-]{22})$/.test(c.u)) err.push(q + ": «u» tiene que ser la dirección del canal en www.youtube.com");
    if(typeof c.idioma !== "string" || !/^[a-z]{2}$/.test(c.idioma)) err.push(q + ": «idioma» va en dos letras (es, en)");
    if(c.hasta != null && !hora(c.hasta)) err.push(q + ": «hasta» tiene que ser una hora completa en UTC o null");
    const x = {id:c.id, n:c.n, u:c.u, idioma:c.idioma, hasta:c.hasta == null ? null : c.hasta}; if(typeof c.id === "string" && !ids.has(c.id)) ids.set(c.id, x); C.canales.push(x);
  });
  // los videos: uno por entrada, con su resumen
  const temas = CANALES_TEMAS.map(t => t[0]), vistos = new Set(), tope = hora(o.revisado) ? Date.parse(o.revisado) + 3600000 : Infinity;
  if(!Array.isArray(o.videos)) err.push("«videos» tiene que ser una lista");
  else if(o.videos.length > CANALES_TOPE) err.push("hay " + o.videos.length + " videos: el tope es " + CANALES_TOPE + " (la herramienta saca los de más de 180 días al publicar)");
  else o.videos.forEach((v, i) => {
    const q = "video " + (i + 1) + (v && typeof v.id === "string" ? " (" + v.id.slice(0, 11) + ")" : "");
    if(!v || typeof v !== "object" || Array.isArray(v)){ err.push(q + ": no es un objeto"); return; }
    if(typeof v.id !== "string" || !/^[\w-]{11}$/.test(v.id)) err.push(q + ": «id» no es el de un video de YouTube (11 caracteres)");
    else if(vistos.has(v.id)) err.push(q + ": el video está repetido"); else vistos.add(v.id);
    const canal = typeof v.c === "string" ? ids.get(v.c) : null; if(!canal) err.push(q + ": «c» no es ninguno de los canales de la lista");
    if(!hora(v.f)) err.push(q + ": «f» tiene que ser la hora de publicación en UTC (AAAA-MM-DDTHH:MM:SSZ)");
    else if(Date.parse(v.f) > tope) err.push(q + ": está publicado después de la revisión");
    else if(canal && canal.hasta && v.f > canal.hasta) err.push(q + ": es más nuevo que lo que dice «hasta» de su canal");
    if(!texto(v.t, 1, 200)) err.push(q + ": falta el título o pasa de 200 caracteres");
    if(!texto(v.r, 20, 420)) err.push(q + ": el resumen tiene que tener entre 20 y 420 caracteres");
    if(CANALES_DE.indexOf(v.de) < 0) err.push(q + ": «de» tiene que ser «" + CANALES_DE.join("» o «") + "»");
    if(temas.indexOf(v.tema) < 0) err.push(q + ": «tema» tiene que ser uno de " + temas.join(", "));
    if(v.p != null && !(Number.isInteger(v.p) && v.p >= -2 && v.p <= 2)) err.push(q + ": «p» (la postura) va de −2 a 2, o null");
    else if(v.p != null && v.tema !== "bitcoin" && v.tema !== "cripto") err.push(q + ": la postura solo se marca en videos de Bitcoin o cripto");
    if(v.con != null && !texto(v.con, 1, 80)) err.push(q + ": «con» (quién habla) pasa de 80 caracteres");
    const x = {id:v.id, c:v.c, f:v.f, t:v.t, r:v.r, de:v.de, tema:v.tema, p:v.p == null ? null : v.p}; if(v.con != null) x.con = v.con; C.videos.push(x);
  });
  C.videos.sort((a, b) => a.f < b.f ? 1 : a.f > b.f ? -1 : a.id < b.id ? -1 : 1);
  // las revisiones: cuándo se miró, cuántas publicaciones nuevas había, cuántas entraron y qué canales no abrieron
  if(!Array.isArray(o.revisiones) || !o.revisiones.length) err.push("«revisiones» tiene que ser una lista con la revisión de hoy primero");
  else if(o.revisiones.length > CANALES_REVISIONES) err.push("hay " + o.revisiones.length + " revisiones: se guardan las últimas " + CANALES_REVISIONES);
  else o.revisiones.forEach((r, i) => {
    const q = "revisión " + (i + 1);
    if(!r || typeof r !== "object" || Array.isArray(r)){ err.push(q + ": no es un objeto"); return; }
    if(!hora(r.f)) err.push(q + ": «f» tiene que ser una hora completa en UTC");
    if(!(Number.isInteger(r.vistos) && r.vistos >= 0 && r.vistos <= 1000)) err.push(q + ": «vistos» tiene que ser un entero de 0 a 1000");
    if(!(Number.isInteger(r.agregados) && r.agregados >= 0 && r.agregados <= (Number.isInteger(r.vistos) ? r.vistos : 0))) err.push(q + ": «agregados» tiene que ser un entero entre 0 y «vistos»");
    if(!Array.isArray(r.fallas) || r.fallas.some(id => !ids.has(id))) err.push(q + ": «fallas» tiene que ser una lista de ids de la lista de canales");
    C.revisiones.push({f:r.f, vistos:r.vistos, agregados:r.agregados, fallas:Array.isArray(r.fallas) ? r.fallas.slice() : []});
  });
  if(C.revisiones.length && !err.length){
    if(C.revisiones[0].f !== C.revisado) err.push("la primera revisión de la lista tiene que ser la de «revisado»");
    for(let i=1;i<C.revisiones.length;i++) if(C.revisiones[i].f >= C.revisiones[i - 1].f){ err.push("las revisiones van de la más nueva a la más vieja"); break; }
  }
  if(!err.length && C.revisiones[0].fallas.length) aviso.push("en la última revisión no abrieron " + C.revisiones[0].fallas.length + " canal(es): " + C.revisiones[0].fallas.map(id => ids.get(id).n).join(", "));
  return {C:err.length ? null : C, err, aviso};
}

// ---- fin del código de la página ----

// ---------- utilidades ----------
const leerJSON = f => { let t; try{ t = fs.readFileSync(f, "utf8"); }catch(e){ throw new Error("No se pudo leer " + f); } try{ return JSON.parse(t); }catch(e){ throw new Error(f + " no es un JSON válido: " + e.message); } };
const escribir = (f, t) => { fs.mkdirSync(path.dirname(f), {recursive:true}); const tmp = f + ".tmp"; fs.writeFileSync(tmp, t); fs.renameSync(tmp, f); };
const ahoraISO = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");
// «hoy» en Buenos Aires (UTC−3, sin horario de verano): el relevamiento lleva la fecha del día en que se hizo
const hoyBA = () => new Date(Date.now() - 3*3600000).toISOString().slice(0, 10);
const dias = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z"))/864e5);
function llave(obligatoria){
  const s = (process.env.SIM2050_LLAVE || "").trim();
  if(!s){ if(obligatoria) throw new Error("Falta la llave: definí SIM2050_LLAVE (viene en las instrucciones de la tarea programada)."); return null; }
  const k = Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64"); if(k.length !== 32) throw new Error("SIM2050_LLAVE no es una llave de 32 bytes en base64url.");
  return k;
}
// ---------- el sobre cifrado: gzip + AES-256-GCM. La fecha y la hora van a la vista, atadas al contenido (datos adicionales autenticados) ----------
const AAD = s => Buffer.from([s.formato, s.de, s.fecha, s.generado, s.z || ""].join("|"), "utf8");
// `de` (18.2): «relevamiento» o «canales». Va en los datos autenticados: un sobre no se puede hacer pasar por el otro.
function cerrar(obj, k, generado, de){
  const s = {formato:"sim2050-cifrado-1", de:de || "relevamiento", fecha:obj.fecha, generado, z:"gzip"}, iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", k, iv); c.setAAD(AAD(s));
  const ct = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(obj), "utf8"), {level:9})), c.final(), c.getAuthTag()]);
  s.iv = iv.toString("base64"); s.datos = ct.toString("base64"); return s;
}
function abrir(s, k, de){
  if(!s || s.formato !== "sim2050-cifrado-1" || s.de !== (de || "relevamiento") || typeof s.iv !== "string" || typeof s.datos !== "string") throw new Error("El sobre no tiene el formato esperado.");
  const ct = Buffer.from(s.datos, "base64"), d = crypto.createDecipheriv("aes-256-gcm", k, Buffer.from(s.iv, "base64")); d.setAAD(AAD(s)); d.setAuthTag(ct.subarray(ct.length - 16));
  let claro; try{ claro = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]); }catch(e){ throw new Error("El sobre no abre con esta llave (o fue alterado)."); }
  if(s.z === "gzip") claro = zlib.gunzipSync(claro);
  const o = JSON.parse(claro.toString("utf8")); if(o.fecha !== s.fecha) throw new Error("La fecha de adentro del sobre no coincide con la de afuera."); return o;
}
const publicado = k => fs.existsSync(F_REL) ? abrir(leerJSON(F_REL), k) : null;
const canalesPublicados = k => fs.existsSync(F_CAN) ? abrir(leerJSON(F_CAN), k, "canales") : null;
const CAN_DIAS = 180;                 // los videos de más de 180 días salen solos al publicar: la lista no crece sin fin
function indice(cambio){
  let I = {formato:"sim2050-indice-1"}; if(fs.existsSync(F_IND)) try{ const v = leerJSON(F_IND); if(v && v.formato === I.formato) I = v; }catch(e){}
  Object.assign(I, cambio, {generado:ahoraISO()}); escribir(F_IND, JSON.stringify(I, null, 1) + "\n"); return I;
}
// ---------- revisión del relevamiento: la de la página, y encima lo que una persona cuidadosa miraría antes de publicar ----------
// Marcas que la página reemplaza por un dato que calcula ella (v_lectura.js): van tal cual en el texto, y solo en la lectura.
const MARCAS = ["@nlentes", "@m200", "@valor", "@valor2", "@lentes", "@barato", "@costo", "@toque", "@delta"];
const palabras = t => t.trim().split(/\s+/).filter(Boolean).length;
function citasLargas(t){            // una cita textual de 15 palabras o más (entre comillas latinas, inglesas o rectas)
  const mal = [], re = /«([^»]{20,})»|“([^”]{20,})”|"([^"]{20,})"/g; let m; while((m = re.exec(t))){ const c = m[1] || m[2] || m[3]; if(palabras(c) >= 15) mal.push(c.slice(0, 70) + "…"); } return mal;
}
function textosDe(E){              // cada texto del relevamiento con una etiqueta que dice dónde está
  const T = [], pon = (d, t) => { if(typeof t === "string" && t) T.push([d, t]); }, L = E.lectura || {};
  pon("lectura.veredicto", L.veredicto); pon("lectura.bajada", L.bajada); pon("lectura.resumenReflexion", L.resumenReflexion); (L.reflexion || []).forEach((t, i) => pon("lectura.reflexion[" + i + "]", t));
  (L.resumen || []).forEach((r, i) => { pon("lectura.resumen[" + i + "].t", r.t); pon("lectura.resumen[" + i + "].d", r.d); pon("lectura.resumen[" + i + "].c", r.c); });
  (L.fuerzas || []).forEach(f => { pon("fuerza " + f.k + ".t", f.t); pon("fuerza " + f.k + ".c", f.c); pon("fuerza " + f.k + ".d", f.d); });
  (L.bloques || []).forEach(b => { pon("tema " + b.id + ".t", b.t); pon("tema " + b.id + ".v", b.v); pon("tema " + b.id + ".d", b.d); (b.cifras || []).forEach((c, i) => { pon("tema " + b.id + ".cifras[" + i + "].n", c.n); pon("tema " + b.id + ".cifras[" + i + "].s", c.s); }); });
  (L.cambiaria || []).forEach((c, i) => { pon("cambiaria[" + i + "].t", c.t); pon("cambiaria[" + i + "].d", c.d); });
  (E.calendario || []).forEach((c, i) => pon("calendario[" + i + "].t", c.t));
  (E.analistas || []).forEach(a => { for(const k of ["rol", "marco", "nota", "corto"]) pon("analista " + a.id + "." + k, a[k]); pon("analista " + a.id + ".postura", a.postura && a.postura.t);
    (a.ex || []).forEach(e => { for(const k of ["t", "pos", "pl", "fa", "np"]) pon("analista " + a.id + " nota del " + e.f + "." + k, e[k]); }); });
  (E.mesas || []).forEach(m => { pon("mesa " + m.q + ".t", m.t); pon("mesa " + m.q + ".plazo", m.plazo); (m.antes || []).forEach(x => pon("mesa " + m.q + " antes " + x.f, x.t)); });
  (E.sintesis || []).forEach((x, i) => { pon("sintesis[" + i + "].t", x.t); pon("sintesis[" + i + "].d", x.d); }); (E.fuera || []).forEach(x => pon("fuera " + x.n, x.motivo));
  return T;
}
// Lo que se cifra es el archivo tal como vino, no la versión saneada que se revisa: así la página recibe lo mismo que escribió la tarea.
// Para que eso sea seguro, acá se frena todo lo que el saneado de la página cambiaría o quitaría SIN anotarlo en «descartes»:
// textos de más de 6000 caracteres (se cortan), ids de analistas que la página reescribe, elementos que se caen de una lista sin aviso
// y enlaces que no son https.
function cambiosSilenciosos(obj, E){
  const err = [];
  const recorrer = (x, ruta) => {
    if(typeof x === "string"){ if(x.length > 6000) err.push(ruta + ": tiene " + x.length + " caracteres; la página corta los textos en 6000."); return; }
    if(Array.isArray(x)){ x.forEach((v, i) => recorrer(v, ruta + "[" + i + "]")); return; }
    if(x && typeof x === "object") for(const k of Object.keys(x)){ const v = x[k], r = ruta ? ruta + "." + k : k;
      if(k === "u" && typeof v === "string" && v && !/^https:\/\//i.test(v)) err.push(r + ": el enlace tiene que empezar con https:// («" + v.slice(0, 60) + "»).");
      recorrer(v, r); }
  };
  for(const k of Object.keys(obj)) if(k !== "aciertos") recorrer(obj[k], k);          // «aciertos» es heredado y no se toca: no se le piden cosas nuevas
  const largo = x => Array.isArray(x) ? x.length : 0, L0 = obj.lectura || {}, L = E.lectura;
  const igual = (n, a, b) => { if(a !== b) err.push(n + ": venían " + a + " y la página se queda con " + b + " (los demás se caen sin aviso: les falta un campo obligatorio)."); };
  igual("lectura.resumen", largo(L0.resumen), L.resumen.length); igual("lectura.cambiaria", largo(L0.cambiaria), L.cambiaria.length); igual("lectura.reflexion", largo(L0.reflexion), L.reflexion.length);
  igual("sintesis", largo(obj.sintesis), E.sintesis.length); igual("fuera", largo(obj.fuera), E.fuera.length);
  // analistas y mesas: si ninguno se descartó (eso ya es un error), van en el mismo orden que en el archivo
  const A0 = Array.isArray(obj.analistas) ? obj.analistas : [];
  if(A0.length === E.analistas.length) A0.forEach((a, i) => { const b = E.analistas[i];
    if(a.id !== b.id) err.push("analista " + (a.n || i) + ": el id «" + a.id + "» la página lo lee como «" + b.id + "» (solo minúsculas, números y guiones, sin repetir).");
    if(largo(a.ex) !== b.ex.length) err.push("analista " + b.id + ": de " + largo(a.ex) + " declaraciones la página se queda con " + b.ex.length + " (a alguna le falta la fecha AAAA-MM-DD o el texto, o hay más de 60)."); });
  const M0 = Array.isArray(obj.mesas) ? obj.mesas : [];
  if(M0.length === E.mesas.length) M0.forEach((m, i) => { if(largo(m.antes) !== E.mesas[i].antes.length) err.push("mesa «" + E.mesas[i].q + "»: de " + largo(m.antes) + " entradas de «antes» la página se queda con " + E.mesas[i].antes.length + "."); });
  return err;
}
function revisarRelevamiento(obj, previo, opc){
  const err = [], aviso = [], hoy = hoyBA(); let E;
  try{ E = relevRevisar(obj); }catch(e){ return {E:null, err:[e.message], aviso}; }
  if(E.descartes.length) err.push("La revisión de la página descartó " + E.descartes.length + " elemento(s) mal formado(s): " + E.descartes.slice(0, 8).join("; ") + ". Hay que corregirlos, no publicarlos de menos.");
  for(const e of cambiosSilenciosos(obj, E)) err.push(e);
  if(E.fecha > hoy) err.push("La fecha (" + E.fecha + ") es posterior a hoy en Buenos Aires (" + hoy + ").");
  if(!opc.viejo && dias(E.fecha, hoy) > 1) err.push("La fecha (" + E.fecha + ") tiene más de un día: un relevamiento nuevo lleva la fecha del día en que se hizo (" + hoy + ").");
  if(E.fechaAn && E.fechaAn > hoy) err.push("fechaAn (" + E.fechaAn + ") es posterior a hoy.");
  if(!(E.precio > 1000)) err.push("Falta «precio»: el precio de Bitcoin en dólares al momento del relevamiento.");
  const L = E.lectura;
  if(L.fuerzas.length < 8) err.push("La lectura tiene " + L.fuerzas.length + " fuerzas: se esperan al menos 8, con las dos caras.");
  if(!L.fuerzas.some(f => f.l > 0) || !L.fuerzas.some(f => f.l < 0)) err.push("La lectura necesita fuerzas a favor y en contra: una balanza con un solo plato no es una lectura.");
  if(L.bloques.length < 6) err.push("La lectura tiene " + L.bloques.length + " temas con cifras: se esperan al menos 6.");
  // una fuerza se apoya en fuentes con enlace o, si sale de las cuentas de la propia página (los modelos de valor), en la vista que las muestra («ir»)
  for(const f of L.fuerzas) if(f.s.some(s => !s.u) || (!f.s.length && !f.ir)) err.push("La fuerza «" + f.t.slice(0, 50) + "» no tiene fuente con enlace web.");
  for(const b of L.bloques) for(const c of b.cifras) if(!c.f.length || c.f.some(s => !s.u)) aviso.push("Una cifra del tema «" + b.t.slice(0, 40) + "» («" + c.n.slice(0, 30) + "») no tiene fuente con enlace.");
  if(E.analistas.length < 15) err.push("Hay " + E.analistas.length + " analistas: se esperan al menos 15.");
  for(const a of E.analistas){
    if(a.postura.f > hoy) err.push(a.n + ": la fecha de la postura (" + a.postura.f + ") es futura.");
    if(!a.ex.length) err.push(a.n + ": no tiene ninguna declaración con fuente.");
    for(const e of a.ex){ if(!e.u) err.push(a.n + ": la declaración del " + e.f + " no tiene enlace web a la fuente."); if(!e.m) aviso.push(a.n + ": la declaración del " + e.f + " no dice el medio."); if(e.f > hoy) err.push(a.n + ": una declaración con fecha futura (" + e.f + ")."); }
    for(let i=1;i<a.ex.length;i++) if(a.ex[i].f > a.ex[i - 1].f){ err.push(a.n + ": las declaraciones van de la más nueva a la más vieja (la del " + a.ex[i].f + " está fuera de orden)."); break; }
    if(a.ex.length && a.postura.f < a.ex[0].f && dias(a.postura.f, a.ex[0].f) > 45) aviso.push(a.n + ": la postura es del " + a.postura.f + " pero hay una declaración del " + a.ex[0].f + ": ¿sigue siendo esa su postura?");
  }
  for(const m of E.mesas){ if(!m.u) err.push("La mesa «" + m.q + "» no tiene enlace web a la fuente."); if(m.f > hoy) err.push("La mesa «" + m.q + "» tiene fecha futura."); }
  { const viejos = E.calendario.filter(c => dias(c.f.map((x, i) => String(x).padStart(i ? 2 : 4, "0")).join("-"), hoy) > 14).length;
    if(viejos) aviso.push("El calendario conserva " + viejos + " fecha(s) de hace más de dos semanas: se pueden quitar."); if(E.calendario.filter(c => dias(hoy, c.f.map((x, i) => String(x).padStart(i ? 2 : 4, "0")).join("-")) >= 0).length < 5) err.push("El calendario tiene menos de 5 fechas por venir."); }
  // las marcas que la página completa con sus propias cuentas (@valor, @costo…): solo las que conoce, escritas como las espera
  for(const [d, t] of textosDe(E)){ if(!/^(lectura|fuerza|tema|cambiaria)/.test(d)) continue;
    for(const m of t.match(/@[a-z][a-z0-9]*/g) || []) if(MARCAS.indexOf(m) < 0) err.push(d + ": «" + m + "» no es una marca que la página sepa completar (las que hay: " + MARCAS.join(", ") + ").");
    if(/@m200/.test(t) && t.indexOf(" (unos @m200)") < 0) err.push(d + ": la marca de la media de 200 semanas va escrita exactamente « (unos @m200)», con su paréntesis."); }
  if(previo){ const cuenta = X => { const c = {}; for(const [, t] of textosDe(X)) for(const m of t.match(/@[a-z][a-z0-9]*/g) || []) c[m] = (c[m] || 0) + 1; return c; }, a = cuenta(previo), b = cuenta(E);
    for(const m of MARCAS) if(a[m] && !b[m]) aviso.push("La marca " + m + " estaba en el publicado y ya no está: la página deja de mostrar ese dato propio. Si fue a propósito, está bien."); }
  // textos: sin HTML, sin citas textuales largas (el relevamiento parafrasea y enlaza; no reproduce)
  for(const [d, t] of textosDe(E)){ if(/<\/?[a-z][^>]*>/i.test(t)) err.push(d + ": tiene marcas de HTML."); for(const c of citasLargas(t)) err.push(d + ": cita textual de 15 palabras o más («" + c + "»). Parafrasear y dejar, como mucho, una expresión breve entre comillas."); }
  { const peso = JSON.stringify(E).length; if(peso > 600000) err.push("Pesa " + Math.round(peso/1024) + " KB: más de 600 KB frena a la página. Recortar declaraciones viejas (más de un año) de los analistas con más historial."); }
  // contra el publicado: no se pierde historia sin decirlo
  if(previo){
    if(E.fecha < previo.fecha) err.push("Es más viejo (" + E.fecha + ") que el publicado (" + previo.fecha + ").");
    const antes = new Map(previo.analistas.map(a => [a.id, a])), fuera = new Set((E.fuera || []).map(x => x.n));
    for(const [id, a] of antes){ const b = E.analistas.find(x => x.id === id);
      if(!b){ if(!fuera.has(a.n) && !opc.bajas) err.push("Falta " + a.n + ", que estaba en el publicado. Si se lo saca a propósito, va a «fuera» con su motivo (o usar --permitir-bajas)."); continue; }
      const tiene = new Set(b.ex.map(e => e.f + "|" + (e.u || ""))), perdidas = a.ex.filter(e => !tiene.has(e.f + "|" + (e.u || "")) && dias(e.f, hoy) <= 365).length;
      if(perdidas && !opc.bajas) err.push(a.n + ": se perdieron " + perdidas + " declaración(es) del último año que estaban en el publicado. El historial se conserva; lo nuevo se agrega arriba."); }
    const mAntes = new Set(previo.mesas.map(m => m.q)); for(const q of mAntes) if(!E.mesas.some(m => m.q === q) && !opc.bajas) err.push("Falta la mesa «" + q + "», que estaba en el publicado.");
  }
  return {E, err, aviso};
}
function resumenCambios(E, previo){
  const out = []; if(!previo){ out.push("No hay un relevamiento publicado con el que comparar."); return out; }
  out.push("Publicado: " + previo.fecha + " · precio " + previo.precio + "   →   nuevo: " + E.fecha + " · precio " + E.precio);
  if(previo.lectura.veredicto !== E.lectura.veredicto) out.push("Veredicto: «" + previo.lectura.veredicto + "» → «" + E.lectura.veredicto + "»"); else out.push("Veredicto sin cambios: «" + E.lectura.veredicto + "»");
  const antes = new Map(previo.analistas.map(a => [a.id, a])); let nuevas = 0, posturas = 0;
  for(const a of E.analistas){ const p = antes.get(a.id); if(!p){ out.push("  + analista nuevo: " + a.n); continue; }
    const tenia = new Set(p.ex.map(e => e.f + "|" + (e.u || ""))), n = a.ex.filter(e => !tenia.has(e.f + "|" + (e.u || ""))).length; nuevas += n;
    const cambia = p.postura.t !== a.postura.t || p.l !== a.l; if(cambia) posturas++;
    if(n || cambia) out.push("  " + a.n + ": " + (n ? n + " declaración(es) nueva(s)" : "") + (n && cambia ? "; " : "") + (cambia ? "postura actualizada (" + p.postura.f + " → " + a.postura.f + ")" : "")); }
  out.push("Total: " + nuevas + " declaraciones nuevas, " + posturas + " posturas actualizadas, " + E.analistas.length + " analistas, " + E.mesas.length + " mesas, " + E.calendario.length + " fechas en el calendario.");
  return out;
}
// ---------- órdenes ----------
const ORDENES = {
  estado(){
    const k = llave(false), I = fs.existsSync(F_IND) ? leerJSON(F_IND) : null; let mal = 0;
    console.log("Índice:", I ? JSON.stringify(I) : "no hay (todavía no se publicó nada)");
    if(fs.existsSync(F_REL)){ const s = leerJSON(F_REL); console.log("Relevamiento cifrado: fecha " + s.fecha + ", publicado " + s.generado + ", " + Math.round(fs.statSync(F_REL).size/1024) + " KB");
      if(I && I.relevamiento && (I.relevamiento.fecha !== s.fecha || I.relevamiento.generado !== s.generado)){ console.log("  ERROR: el índice no coincide con el sobre."); mal++; }
      if(k){ const E = abrir(s, k), r = revisarRelevamiento(E, null, {viejo:true}); console.log("  abre con la llave: " + r.E.analistas.length + " analistas, " + r.E.mesas.length + " mesas; " + (r.err.length ? r.err.length + " problema(s): " + r.err[0] : "sin problemas")); if(r.err.length) mal++; }
      else console.log("  (sin SIM2050_LLAVE no se puede abrir para revisarlo)"); }
    if(fs.existsSync(F_FLU)){ const r = flujosSano(leerJSON(F_FLU)); console.log("Datos institucionales: " + (r.F ? "fecha " + r.F.fecha + ", sanos" : "NO pasan la revisión: " + r.errores[0])); if(!r.F) mal++;
      if(r.F && I && I.flujos && I.flujos.fecha !== r.F.fecha){ console.log("  ERROR: el índice no coincide con flujos.json."); mal++; } }
    if(fs.existsSync(F_CAN)){ const s = leerJSON(F_CAN); console.log("Canales de YouTube cifrados: fecha " + s.fecha + ", publicado " + s.generado + ", " + Math.round(fs.statSync(F_CAN).size/1024) + " KB");
      if(I && I.canales && (I.canales.fecha !== s.fecha || I.canales.generado !== s.generado)){ console.log("  ERROR: el índice no coincide con el sobre de los canales."); mal++; }
      if(k){ const r = canalesRevisar(abrir(s, k, "canales")); console.log("  abre con la llave: " + (r.C ? r.C.videos.length + " videos de " + r.C.canales.length + " canales, última revisión " + r.C.revisado : "NO pasa la revisión: " + r.err[0])); if(!r.C) mal++; } }
    // nada del relevamiento puede estar sin cifrar en el repositorio
    for(const f of fs.existsSync(DATOS) ? fs.readdirSync(DATOS) : []){ if(!/\.json$/.test(f)) continue; let o; try{ o = leerJSON(path.join(DATOS, f)); }catch(e){ continue; }
      if(o && typeof o === "object" && (o.lectura || o.analistas || o.mesas || o.videos || o.formato === "sim2050-canales-1")){ console.log("  ERROR: datos/" + f + " es un relevamiento o una lista de canales SIN CIFRAR. No se sube: borrarlo."); mal++; } }
    if(mal) process.exit(1);
  },
  abrir(){
    const E = publicado(llave(true)); if(!E) throw new Error("Todavía no hay un relevamiento publicado.");
    const f = path.join(TRABAJO, "relevamiento.json"); escribir(f, JSON.stringify(E, null, 1) + "\n"); escribir(path.join(TRABAJO, "relevamiento-publicado.json"), JSON.stringify(E, null, 1) + "\n");
    console.log("Abierto en " + path.relative(RAIZ, f) + " (del " + E.fecha + "; " + E.analistas.length + " analistas, " + E.mesas.length + " mesas). La carpeta trabajo/ no se sube al repositorio.");
  },
  "revisar-relevamiento"(arch, opc){ return this._relevamiento(arch, opc, false); },
  "publicar-relevamiento"(arch, opc){ return this._relevamiento(arch, opc, true); },
  _relevamiento(arch, opc, publicar){
    if(!arch) throw new Error("Falta el archivo: node herramientas/datos.js " + (publicar ? "publicar" : "revisar") + "-relevamiento trabajo/relevamiento.json");
    const k = llave(publicar), previo = k ? publicado(k) : null, r = revisarRelevamiento(leerJSON(arch), previo, opc);
    for(const a of r.aviso) console.log("aviso: " + a);
    if(r.err.length){ console.log("\nNO PASA LA REVISIÓN (" + r.err.length + "):"); for(const e of r.err) console.log("  - " + e); process.exit(1); }
    console.log("Pasa la revisión."); for(const l of resumenCambios(r.E, previo)) console.log(l);
    if(!publicar) return;
    const fuente = leerJSON(arch); delete fuente.descartes; delete fuente.analistasTodos;
    const g = ahoraISO(), s = cerrar(fuente, k, g); abrir(s, k);                       // se vuelve a abrir antes de escribirlo: lo que se sube, abre
    escribir(F_REL, JSON.stringify(s) + "\n"); indice({relevamiento:{archivo:"relevamiento.cif.json", fecha:fuente.fecha, generado:g}});
    console.log("\nPublicado en datos/relevamiento.cif.json (" + Math.round(fs.statSync(F_REL).size/1024) + " KB) e índice actualizado. Falta: git add datos && git commit && git push");
  },
  "revisar-flujos"(arch){ return this._flujos(arch, false); },
  "publicar-flujos"(arch){ return this._flujos(arch, true); },
  _flujos(arch, publicar){
    if(!arch) throw new Error("Falta el archivo: node herramientas/datos.js " + (publicar ? "publicar" : "revisar") + "-flujos flujos-AAAA-MM-DD.json");
    const r = flujosSano(leerJSON(arch)); for(const a of r.avisos || []) console.log("aviso: " + a);
    if(!r.F){ console.log("\nNO PASA LA REVISIÓN (" + r.errores.length + "):"); for(const e of r.errores) console.log("  - " + e); process.exit(1); }
    const previo = fs.existsSync(F_FLU) ? flujosSano(leerJSON(F_FLU)).F : null;
    if(previo && r.F.fecha < previo.fecha){ console.log("NO PASA: es más viejo (" + r.F.fecha + ") que el publicado (" + previo.fecha + ")."); process.exit(1); }
    console.log("Pasa la revisión: datos del " + r.F.fecha + " · " + r.F.etf.emisores.length + " ETF, " + r.F.tesorerias.length + " tesorerías, " + r.F.objetivos.btc.length + " objetivos." + (previo ? " Publicado hasta ahora: " + previo.fecha + "." : ""));
    if(!publicar) return;
    const g = ahoraISO(); escribir(F_FLU, JSON.stringify(r.F) + "\n"); indice({flujos:{archivo:"flujos.json", fecha:r.F.fecha, generado:g}});
    console.log("Publicado en datos/flujos.json e índice actualizado. Falta: git add datos && git commit && git push");
  },
  // ---------- los canales de YouTube (18.2): lunes y jueves, solo lo publicado desde la revisión anterior ----------
  "abrir-canales"(){
    const k = llave(true), C = canalesPublicados(k); if(!C) throw new Error("Todavía no hay una lista de canales publicada.");
    const f = path.join(TRABAJO, "canales.json"); escribir(f, JSON.stringify(C, null, 1) + "\n"); escribir(path.join(TRABAJO, "canales-publicado.json"), JSON.stringify(C, null, 1) + "\n");
    console.log("Abierto en " + path.relative(RAIZ, f) + " (revisado " + C.revisado + "; " + C.videos.length + " videos de " + C.canales.length + " canales). La carpeta trabajo/ no se sube al repositorio.\nHasta dónde se revisó cada canal (se mira solo lo posterior):");
    for(const c of C.canales) console.log("  " + c.n + " · " + c.id + " · " + (c.hasta || "nunca"));
  },
  "revisar-canales"(arch, opc){ return this._canales(arch, opc, false); },
  "publicar-canales"(arch, opc){ return this._canales(arch, opc, true); },
  _canales(arch, opc, publicar){
    if(!arch) throw new Error("Falta el archivo: node herramientas/datos.js " + (publicar ? "publicar" : "revisar") + "-canales trabajo/canales.json");
    const k = llave(publicar), previo = k ? canalesPublicados(k) : null, fuente = leerJSON(arch);
    if(!k && fs.existsSync(F_CAN)) console.log("aviso: sin SIM2050_LLAVE no se puede comparar con la lista publicada");
    // lo de más de CAN_DIAS días sale solo y las revisiones se quedan en las últimas CANALES_REVISIONES; todo lo demás tiene que seguir
    const fin = Date.parse((fuente && fuente.fecha || "") + "T00:00:00Z"), corte = isFinite(fin) ? new Date(fin - CAN_DIAS*864e5).toISOString().replace(/\.\d+Z$/, "Z") : "";
    if(corte && Array.isArray(fuente.videos)){ const antes = fuente.videos.length; fuente.videos = fuente.videos.filter(v => !(v && typeof v.f === "string" && v.f < corte)); if(fuente.videos.length < antes) console.log("aviso: salen " + (antes - fuente.videos.length) + " videos de más de " + CAN_DIAS + " días"); }
    if(Array.isArray(fuente.revisiones) && fuente.revisiones.length > CANALES_REVISIONES) fuente.revisiones = fuente.revisiones.slice(0, CANALES_REVISIONES);
    const r = canalesRevisar(fuente), err = r.err.slice(); let nuevos = [];
    if(r.C){
      for(const v of r.C.videos){ const m = citasLargas(v.r); if(m.length) err.push("video " + v.id + ": el resumen tiene una cita textual de 15 palabras o más (" + m[0] + ")"); }
      if(r.C.fecha > hoyBA()) err.push("«fecha» (" + r.C.fecha + ") es posterior a hoy en Buenos Aires");
      if(Date.parse(r.C.revisado) > Date.now() + 600000) err.push("«revisado» está en el futuro");
      const viejos = new Map((previo ? previo.videos : []).map(v => [v.id, v])), hasta = new Map((previo ? previo.canales : []).map(c => [c.id, c.hasta]));
      nuevos = r.C.videos.filter(v => !viejos.has(v.id));
      if(previo){
        if(r.C.revisado <= previo.revisado) err.push("no es más nuevo que la lista publicada (revisada " + previo.revisado + ")");
        if(r.C.fecha < previo.fecha) err.push("«fecha» es anterior a la de la lista publicada (" + previo.fecha + ")");
        const ids = new Set(r.C.canales.map(c => c.id));
        for(const c of previo.canales) if(!ids.has(c.id) && !opc.bajas) err.push("falta el canal " + c.n + ": para sacarlo hace falta --permitir-bajas, y solo si la persona lo pidió");
        for(const c of r.C.canales){ const a = hasta.get(c.id); if(a && (!c.hasta || c.hasta < a)) err.push("el canal " + c.n + " volvió atrás en «hasta» (" + a + ")"); }
        const vids = new Set(r.C.videos.map(v => v.id)), faltan = previo.videos.filter(v => !vids.has(v.id) && (!corte || v.f >= corte) && ids.has(v.c));
        if(faltan.length) err.push("faltan " + faltan.length + " videos que estaban publicados (el primero, " + faltan[0].id + "): lo nuevo se agrega arriba y lo anterior queda");
        for(const v of r.C.videos){ const a = viejos.get(v.id); if(a && (a.r !== v.r || a.t !== v.t || a.p !== v.p || a.tema !== v.tema)){ err.push("el video " + v.id + " ya estaba publicado y cambió: lo publicado no se reescribe"); break; } }
        for(const v of nuevos){ const a = hasta.get(v.c); if(a && v.f <= a){ err.push("el video " + v.id + " es de antes de lo ya revisado en su canal (" + a + "): solo entra lo publicado después"); break; } }
        if(r.C.revisiones.length < Math.min(previo.revisiones.length + 1, CANALES_REVISIONES) || r.C.revisiones[1] && r.C.revisiones[1].f !== previo.revisiones[0].f) err.push("las revisiones anteriores tienen que seguir: la de hoy va arriba de las que había");
      }
      if(r.C.revisiones[0].agregados !== nuevos.length) err.push("la revisión de hoy dice " + r.C.revisiones[0].agregados + " videos agregados y hay " + nuevos.length + " nuevos en la lista");
      const pc = new Map(); for(const v of nuevos) pc.set(v.c, (pc.get(v.c) || 0) + 1);
      for(const [id, n] of pc) if(n > 4) err.push("el canal " + r.C.canales.find(c => c.id === id).n + " suma " + n + " videos nuevos: el tope es 4 por revisión");
    }
    for(const a of r.aviso) console.log("aviso: " + a);
    if(err.length){ console.log("\nNO PASA LA REVISIÓN (" + err.length + "):"); for(const e of err.slice(0, 40)) console.log("  - " + e); process.exit(1); }
    console.log("Pasa la revisión: " + r.C.videos.length + " videos de " + r.C.canales.length + " canales; " + (previo ? nuevos.length + " nuevos desde la lista publicada (revisada " + previo.revisado + ")." : "es la primera lista."));
    const pc = new Map(); for(const v of nuevos) pc.set(v.c, (pc.get(v.c) || 0) + 1);
    for(const c of r.C.canales) if(pc.get(c.id)) console.log("  " + c.n + ": " + pc.get(c.id));
    if(!publicar) return;
    const g = ahoraISO(), s = cerrar(r.C, k, g, "canales"); abrir(s, k, "canales");                     // se vuelve a abrir antes de escribirlo: lo que se sube, abre
    escribir(F_CAN, JSON.stringify(s) + "\n"); indice({canales:{archivo:"canales.cif.json", fecha:r.C.fecha, generado:g}});
    console.log("\nPublicado en datos/canales.cif.json (" + Math.round(fs.statSync(F_CAN).size/1024) + " KB) e índice actualizado. Falta: git add datos && git commit -m \"Canales AAAA-MM-DD\" && git push origin main");
  }
};
if(require.main === module){
  const [orden, ...resto] = process.argv.slice(2), opc = {bajas:resto.includes("--permitir-bajas"), viejo:resto.includes("--fecha-vieja")}, arch = resto.find(x => !x.startsWith("--"));
  if(!orden || orden[0] === "_" || !ORDENES[orden]){ console.log("Órdenes: estado · abrir · revisar-relevamiento <archivo> · publicar-relevamiento <archivo> · revisar-flujos <archivo> · publicar-flujos <archivo> · abrir-canales · revisar-canales <archivo> · publicar-canales <archivo>\nOpciones: --permitir-bajas (sacar analistas, declaraciones o canales a propósito) · --fecha-vieja (publicar uno que no es de hoy)"); process.exit(orden ? 1 : 0); }
  try{ ORDENES[orden](arch, opc); }catch(e){ console.error("ERROR: " + (e && e.message ? e.message : e)); process.exit(1); }
}
module.exports = {cerrar, abrir, revisarRelevamiento, relevRevisar, flujosSano, citasLargas, canalesRevisar};
