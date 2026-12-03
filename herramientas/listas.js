#!/usr/bin/env node
// Las listas públicas de los canales de YouTube de la pestaña «Canales».
//
// Desde la nube donde corre la tarea de los lunes y jueves no se pueden leer las listas de YouTube, así que
// las lee GitHub (.github/workflows/listas.yml) y las deja en datos/listas.cif.json, cifradas con una llave
// pública: este repositorio solo sabe cerrarlas; abrirlas pide la llave de las listas, que tiene la tarea.
// Qué canales se leen no está escrito acá: viene del secreto CANALES del repositorio.
//
//   node herramientas/listas.js leer      lo corre GitHub: baja las listas y deja datos/listas.cif.json
//   node herramientas/listas.js abrir     lo corre la tarea, con SIM2050_LISTAS: deja trabajo/listas.json
//   node herramientas/listas.js pedir     lo corre la tarea si las listas son viejas: pide unas nuevas a GitHub
//                                         (sube datos/pedido-listas.txt) y espera hasta 12 minutos a que lleguen
"use strict";
const fs = require("fs"), path = require("path"), zlib = require("zlib"), crypto = require("crypto");
const { execFileSync } = require("child_process");

const FORMATO = "sim2050-listas-1";
const SOBRE = "sim2050-cifrado-x25519-1";
const PUBLICA = "vYJx30g1zBpcozIXwxhFKjd2exYFwxUN9Bmi-oaR5TE";   // cierra; no abre
const RAIZ = path.resolve(__dirname, "..");
const ARCHIVO = path.join(RAIZ, "datos", "listas.cif.json");
const PEDIDO = path.join(RAIZ, "datos", "pedido-listas.txt");
const TRABAJO = path.join(RAIZ, "trabajo", "listas.json");
const URL_LISTA = "https://www.youtube.com/feeds/videos.xml?channel_id=";
const ID_CANAL = /^UC[\w-]{22}$/, ID_VIDEO = /^[\w-]{11}$/;
const TOPE_DESC = 800, INTENTOS = 3, ESPERA_MS = 20000, VIEJA_H = 6;
const SPKI = Buffer.from("302a300506032b656e032100", "hex");
const PKCS8 = Buffer.from("302e020100300506032b656e04220420", "hex");

const bytes = s => Buffer.from(String(s).trim(), "base64url");
const ahora = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const publica = raw => crypto.createPublicKey({ key: Buffer.concat([SPKI, raw]), format: "der", type: "spki" });
const privada = raw => crypto.createPrivateKey({ key: Buffer.concat([PKCS8, raw]), format: "der", type: "pkcs8" });
const cruda = k => k.export({ format: "der", type: "spki" }).subarray(-32);
const llaveDe = (comun, epk, rpk) => Buffer.from(crypto.hkdfSync("sha256", comun, Buffer.concat([epk, rpk]), Buffer.from(SOBRE), 32));
const aad = s => Buffer.from(JSON.stringify([s.formato, s.de, s.generado, s.epk]));

function cerrar(obj, rpkRaw){
  if(rpkRaw.length !== 32) throw new Error("la llave pública no tiene 32 bytes");
  const { publicKey, privateKey } = crypto.generateKeyPairSync("x25519");
  const epk = cruda(publicKey);
  const k = llaveDe(crypto.diffieHellman({ privateKey, publicKey: publica(rpkRaw) }), epk, rpkRaw);
  const iv = crypto.randomBytes(12);
  const s = { formato: SOBRE, de: "listas", generado: obj.generado, epk: epk.toString("base64url"), iv: iv.toString("base64url") };
  const c = crypto.createCipheriv("aes-256-gcm", k, iv); c.setAAD(aad(s));
  const z = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(obj), "utf8"))), c.final()]);
  s.tag = c.getAuthTag().toString("base64url"); s.z = z.toString("base64");
  return s;
}

function abrirSobre(s, privRaw, esperada){
  if(!s || s.formato !== SOBRE || s.de !== "listas") throw new Error("datos/listas.cif.json no es un sobre de listas");
  if(privRaw.length !== 32) throw new Error("la llave de las listas no tiene el largo esperado");
  const priv = privada(privRaw), rpkRaw = cruda(crypto.createPublicKey(priv)), epk = bytes(s.epk);
  if(esperada && rpkRaw.toString("base64url") !== esperada) throw new Error("esa no es la llave de las listas");
  const d = crypto.createDecipheriv("aes-256-gcm", llaveDe(crypto.diffieHellman({ privateKey: priv, publicKey: publica(epk) }), epk, rpkRaw), bytes(s.iv));
  d.setAAD(aad(s)); d.setAuthTag(bytes(s.tag));
  let o;
  try{ o = JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(Buffer.from(s.z, "base64")), d.final()])).toString("utf8")); }
  catch(e){ throw new Error("no abre: el sobre está dañado o la llave no corresponde"); }
  if(o.formato !== FORMATO || o.generado !== s.generado) throw new Error("el contenido no coincide con el sobre");
  return o;
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function desXml(s){
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if(e[0] !== "#") return ENT[e.toLowerCase()];
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}
function campo(x, tag){
  const m = x.match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">"));
  return m ? desXml(m[1].replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, "$1")).trim() : null;
}
function fechaIso(f){ const t = Date.parse(f); return Number.isFinite(t) ? new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z") : null; }

// Una lista de YouTube (Atom) → {nombre, entradas: [{id, f, t, u, d, corto}]}, de la más nueva a la más vieja.
function leerLista(xml, id){
  if(typeof xml !== "string" || !/<feed[\s>]/.test(xml)) throw new Error("no es una lista");
  const partes = xml.split(/<entry[\s>]/), cabeza = partes[0];
  const canal = campo(cabeza, "yt:channelId");
  if(canal && id && canal !== id && "UC" + canal !== id) throw new Error("la lista es de otro canal");
  const entradas = [], vistos = new Set();
  for(const parte of partes.slice(1)){
    const x = parte.split("</entry>")[0];
    const vid = campo(x, "yt:videoId"), f = fechaIso(campo(x, "published") || "");
    if(!ID_VIDEO.test(vid || "") || !f || vistos.has(vid)) continue;
    vistos.add(vid);
    const enl = (x.match(/<link\b[^>]*\brel="alternate"[^>]*\bhref="([^"]+)"/) || x.match(/<link\b[^>]*\bhref="([^"]+)"/) || [])[1];
    const u = enl ? desXml(enl) : "https://www.youtube.com/watch?v=" + vid;
    entradas.push({ id: vid, f, t: (campo(x, "title") || "").slice(0, 300), u, d: (campo(x, "media:description") || "").slice(0, TOPE_DESC), corto: /\/shorts\//.test(u) });
  }
  entradas.sort((a, b) => b.f.localeCompare(a.f));
  return { nombre: (campo(cabeza, "title") || "").slice(0, 120), entradas };
}

async function bajar(url){
  let ultimo = "no abrió";
  for(let i = 0; i < INTENTOS; i++){
    if(i) await new Promise(r => setTimeout(r, 4000 * i));
    const ctl = new AbortController(), reloj = setTimeout(() => ctl.abort(), ESPERA_MS);
    try{
      const r = await fetch(url, { signal: ctl.signal, headers: { "accept": "application/atom+xml, application/xml;q=0.9, */*;q=0.5" } });
      const texto = await r.text();
      if(r.ok && /<feed[\s>]/.test(texto)) return texto;
      ultimo = r.ok ? "respondió algo que no es una lista" : "HTTP " + r.status;
    }catch(e){ ultimo = e && e.name === "AbortError" ? "tardó más de " + ESPERA_MS / 1000 + " s" : "sin conexión"; }
    finally{ clearTimeout(reloj); }
  }
  throw new Error(ultimo);
}

function idsDe(texto){
  const ids = String(texto || "").split(/[\s,;]+/).filter(Boolean);
  const malos = ids.filter(x => !ID_CANAL.test(x)).length;
  if(malos) throw new Error(malos + " de los canales del secreto CANALES no tienen forma de id de canal (UC + 22 caracteres)");
  if(!ids.length) throw new Error("el secreto CANALES está vacío o no llega");
  if(new Set(ids).size !== ids.length) throw new Error("el secreto CANALES repite canales");
  return ids;
}

// leer: lo corre GitHub. No escribe en la salida ningún id ni nombre de canal (el registro es público).
async function leer(opc = {}){
  const enGitHub = process.env.GITHUB_ACTIONS === "true";
  const crudo = String(process.env.CANALES || "");
  if(enGitHub) for(const x of crudo.split(/[\s,;]+/).filter(Boolean)) console.log("::add-mask::" + x);
  const ids = idsDe(crudo), canales = {}, bajarle = opc.bajar || bajar;
  let bien = 0;
  for(const [i, id] of ids.entries()){
    try{ canales[id] = Object.assign({ ok: true }, leerLista(await bajarle(URL_LISTA + id), id)); bien++; }
    catch(e){ const motivo = String(e && e.message || "no abrió").slice(0, 120); canales[id] = { ok: false, error: motivo }; console.log("Lista " + (i + 1) + " de " + ids.length + ": no abrió (" + motivo + ")."); }
  }
  if(!bien){ console.log("No abrió ninguna lista: no se publica nada."); return 1; }
  const obj = { formato: FORMATO, generado: opc.generado || ahora(), canales };
  const sobre = cerrar(obj, bytes(opc.publica || PUBLICA));
  fs.mkdirSync(path.dirname(opc.archivo || ARCHIVO), { recursive: true });
  fs.writeFileSync(opc.archivo || ARCHIVO, JSON.stringify(sobre) + "\n");
  console.log("Listas: " + bien + " de " + ids.length + " leídas (" + obj.generado + ").");
  return 0;
}

function llaveListas(){
  const k = String(process.env.SIM2050_LISTAS || "").trim();
  if(!k) throw new Error("Falta la llave de las listas: export SIM2050_LISTAS='…' (viene en las instrucciones de la tarea).");
  return bytes(k);
}

// abrir: lo corre la tarea. Deja trabajo/listas.json y dice qué canales no abrieron.
function abrir(opc = {}){
  const archivo = opc.archivo || ARCHIVO;
  if(!fs.existsSync(archivo)) throw new Error("Todavía no hay listas en datos/listas.cif.json: pedilas con  node herramientas/listas.js pedir");
  const o = abrirSobre(JSON.parse(fs.readFileSync(archivo, "utf8")), opc.llave || llaveListas(), opc.llave ? null : PUBLICA);
  const destino = opc.destino || TRABAJO;
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, JSON.stringify(o, null, 1) + "\n");
  const ids = Object.keys(o.canales), mal = ids.filter(id => !o.canales[id].ok);
  const horas = (Date.now() - Date.parse(o.generado)) / 36e5;
  console.log("Listas del " + o.generado + " (hace " + horas.toFixed(1) + " h): abrieron " + (ids.length - mal.length) + " de " + ids.length + " canales. Quedaron en " + path.relative(RAIZ, destino) + " (la carpeta trabajo/ no se sube).");
  for(const id of mal) console.log("  no abrió: " + id + " (" + o.canales[id].error + ")");
  if(horas > VIEJA_H) console.log("AVISO: tienen más de " + VIEJA_H + " horas. Pedí unas nuevas:  node herramientas/listas.js pedir");
  return { o, horas, mal };
}

function git(args){ return execFileSync("git", args, { cwd: RAIZ, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
function generadoEn(ref){
  try{ return JSON.parse(git(["show", ref + ":datos/listas.cif.json"])).generado || ""; }catch(e){ return ""; }
}

// pedir: sube datos/pedido-listas.txt (eso hace correr la lectura en GitHub) y espera a que lleguen las listas nuevas.
async function pedir(){
  const desde = ahora();
  git(["pull", "-q", "--ff-only", "origin", "main"]);
  fs.writeFileSync(PEDIDO, desde + "\n");
  git(["add", "datos/pedido-listas.txt"]);
  git(["commit", "-q", "-m", "Pedido de listas " + desde.slice(0, 10)]);
  let subio = false;
  for(let i = 0; i < 3 && !subio; i++){
    try{ git(["push", "-q", "origin", "HEAD:main"]); subio = true; }
    catch(e){ await new Promise(r => setTimeout(r, 5000)); git(["pull", "-q", "--rebase", "origin", "main"]); }
  }
  if(!subio) throw new Error("No se pudo subir el pedido (git push rechazado tres veces).");
  console.log("Pedido subido (" + desde + "). Esperando las listas nuevas (hasta 12 minutos)…");
  const fin = Date.now() + 12 * 60e3;
  while(Date.now() < fin){
    await new Promise(r => setTimeout(r, 30e3));
    try{ git(["fetch", "-q", "origin", "main"]); }catch(e){ continue; }
    const g = generadoEn("origin/main");
    if(g && g >= desde){ git(["merge", "-q", "--ff-only", "origin/main"]); console.log("Llegaron las listas del " + g + ". Ahora:  node herramientas/listas.js abrir"); return 0; }
  }
  console.log("No llegaron listas nuevas en 12 minutos. Seguí con las que hay (node herramientas/listas.js abrir) y contalo en el informe.");
  return 2;
}

module.exports = { leerLista, cerrar, abrirSobre, leer, abrir, idsDe, desXml, FORMATO, SOBRE, PUBLICA };

if(require.main === module){
  const orden = process.argv[2];
  const correr = { leer, abrir: () => (abrir(), 0), pedir }[orden];
  if(!correr){
    console.log("Uso:\n  node herramientas/listas.js leer    (lo corre GitHub)\n  node herramientas/listas.js abrir   (la tarea, con SIM2050_LISTAS)\n  node herramientas/listas.js pedir   (la tarea, si las listas son viejas)");
    process.exit(orden ? 1 : 0);
  }
  Promise.resolve().then(() => correr()).then(c => process.exit(c || 0), e => { console.error("ERROR: " + (e && e.message || e)); process.exit(1); });
}
