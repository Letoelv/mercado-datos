// Baja la historia diaria del S&P 500 y del Nasdaq 100 (Yahoo Finance, CBOE, Stooq o FRED: la primera que responda) y arma el DXY aproximado con los tipos de referencia del Banco Central
// Europeo (Frankfurter), con la misma fórmula que usa la página en vivo. Deja todo en datos/indices.json. Lo corre GitHub
// (.github/workflows/indices.yml) una vez por día hábil. No usa claves. Si una fuente falla, esa serie queda como estaba.
//   node herramientas/indices.js            baja y escribe
//   node herramientas/indices.js --prueba   prueba sin red, con datos de ejemplo
const fs = require("fs"), path = require("path");
const SALIDA = path.join(__dirname, "..", "datos", "indices.json"), DESDE = "2018-12-01";
const DIA = 864e5, diaDe = s => Math.round(Date.parse(s + "T00:00:00Z")/DIA), red = (x, d) => Math.round(x*10**d)/10**d;
const INDICES = [
  {id:"spx", n:"S&P 500", y:"^GSPC", c:"_SPX", s:"^spx", f:"SP500", rango:[300, 30000]},
  {id:"ndx", n:"Nasdaq 100", y:"^NDX", c:"_NDX", s:"^ndx", f:"NASDAQ100", rango:[1000, 100000]}];
const NAVEGADOR = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
// la fórmula del DXY (ICE), con los cruces contra el dólar
function dxyDe(r){ const eur = r.USD, jpy = r.JPY/r.USD, gbp = r.USD/r.GBP, cad = r.CAD/r.USD, sek = r.SEK/r.USD, chf = r.CHF/r.USD;
  const v = 50.14348112*Math.pow(eur, -0.576)*Math.pow(jpy, 0.136)*Math.pow(gbp, -0.119)*Math.pow(cad, 0.091)*Math.pow(sek, 0.042)*Math.pow(chf, 0.036);
  return Number.isFinite(v) && v > 60 && v < 160 ? v : NaN; }
async function traer(url, tipo){ let ult = null;
  for(let k = 0; k < 2; k++){ try{ const r = await fetch(url, {headers:{"user-agent":NAVEGADOR, "accept":"*/*"}, signal:AbortSignal.timeout(20000)}); if(!r.ok) throw new Error("HTTP " + r.status);
      return tipo === "json" ? await r.json() : await r.text(); }catch(e){ ult = e; await new Promise(f => setTimeout(f, 3000*(k + 1))); } }
  throw ult; }
// Yahoo Finance: chart.result[0] con timestamp y quote (open, high, low, close, volume)
function leerYahoo(j, rango){ const R = j && j.chart && j.chart.result && j.chart.result[0]; if(!R || !R.timestamp) throw new Error("sin datos de Yahoo");
  const q = R.indicators.quote[0], d0 = diaDe(DESDE), out = [];
  R.timestamp.forEach((t, k) => { const dia = Math.floor((t + (R.meta && R.meta.gmtoffset || 0))/86400), o = q.open[k], h = q.high[k], lo = q.low[k], cl = q.close[k], v = q.volume[k];
    if(!(dia >= d0) || ![o, h, lo, cl].every(x => Number.isFinite(x) && x >= rango[0] && x <= rango[1]) || h < lo) return;
    if(out.length && dia <= out[out.length - 1][0]) return; out.push([dia, red(o, 2), red(h, 2), red(lo, 2), red(cl, 2), Number.isFinite(v) ? v : 0]); });
  if(out.length < 500) throw new Error("pocas velas: " + out.length); return out; }
// CBOE (los datos que usa su sitio): data[] con date, open, high, low, close, volume
function leerCboe(j, rango){ const D = j && j.data; if(!Array.isArray(D)) throw new Error("sin datos de CBOE"); const d0 = diaDe(DESDE), out = [];
  for(const x of D){ const dia = diaDe(String(x.date).slice(0, 10)), o = +x.open, h = +x.high, lo = +x.low, cl = +x.close;
    if(!(dia >= d0) || ![o, h, lo, cl].every(v => Number.isFinite(v) && v >= rango[0] && v <= rango[1]) || h < lo) continue;
    if(out.length && dia <= out[out.length - 1][0]) continue; out.push([dia, red(o, 2), red(h, 2), red(lo, 2), red(cl, 2), Number.isFinite(+x.volume) ? +x.volume : 0]); }
  if(out.length < 500) throw new Error("pocas velas: " + out.length); return out; }
// FRED: solo el cierre (DATE,SERIE); la vela queda con apertura, máximo y mínimo iguales al cierre
function leerFred(txt, rango){ const L = String(txt).trim().split(/\r?\n/), d0 = diaDe(DESDE), out = [];
  for(const l of L.slice(1)){ const c = l.split(","), dia = diaDe(c[0]), cl = +c[1]; if(!(dia >= d0) || !(Number.isFinite(cl) && cl >= rango[0] && cl <= rango[1])) continue;
    if(out.length && dia <= out[out.length - 1][0]) continue; out.push([dia, red(cl, 2), red(cl, 2), red(cl, 2), red(cl, 2), 0]); }
  if(out.length < 500) throw new Error("pocos días: " + out.length); return out; }
// CSV de Stooq: Date,Open,High,Low,Close[,Volume]
function leerStooq(txt, rango){ const L = String(txt).trim().split(/\r?\n/); if(!/^Date,Open,High,Low,Close/i.test(L[0] || "")) throw new Error("no es la tabla de Stooq: " + String(L[0]).slice(0, 60));
  const d0 = diaDe(DESDE), out = [];
  for(const l of L.slice(1)){ const c = l.split(","), dia = diaDe(c[0]), o = +c[1], h = +c[2], lo = +c[3], cl = +c[4];
    if(!(dia >= d0) || ![o, h, lo, cl].every(x => Number.isFinite(x) && x >= rango[0] && x <= rango[1]) || h < lo) continue;
    if(out.length && dia <= out[out.length - 1][0]) continue; out.push([dia, red(o, 2), red(h, 2), red(lo, 2), red(cl, 2), Number.isFinite(+c[5]) ? +c[5] : 0]); }
  if(out.length < 500) throw new Error("pocas velas: " + out.length); return out; }
function leerBCE(j){ const R = j && j.rates; if(!R) throw new Error("sin tipos"); const out = [];
  for(const f of Object.keys(R).sort()){ const v = dxyDe(R[f]); if(Number.isFinite(v)) out.push([diaDe(f), red(v, 3)]); }
  if(out.length < 500) throw new Error("pocos días: " + out.length); return out; }
const fresca = (S, dias) => S.length && S[S.length - 1][0] >= Math.floor(Date.now()/DIA) - dias;
async function correr(prueba){
  let previo = null; try{ previo = JSON.parse(fs.readFileSync(SALIDA, "utf8")); }catch(e){}
  const series = Object.assign({}, previo && previo.series), notas = [];
  for(const x of INDICES){ try{
      let d = null, fuente = null; const errores = [];
      const p1 = Math.floor(Date.parse(DESDE + "T00:00:00Z")/1000), p2 = Math.floor(Date.now()/1000);
      const fuentes = prueba ? [["prueba", async () => leerStooq(ejemploStooq(x), x.rango)]] : [
        ["Yahoo Finance (" + x.y + ")", async () => leerYahoo(await traer("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(x.y) + "?period1=" + p1 + "&period2=" + p2 + "&interval=1d&events=history", "json"), x.rango)],
        ["Yahoo Finance (" + x.y + ")", async () => leerYahoo(await traer("https://query2.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(x.y) + "?period1=" + p1 + "&period2=" + p2 + "&interval=1d&events=history", "json"), x.rango)],
        ["CBOE (" + x.c + ")", async () => leerCboe(await traer("https://cdn.cboe.com/api/global/delayed_quotes/charts/historical/" + x.c + ".json", "json"), x.rango)],
        ["Stooq (" + x.s + ")", async () => leerStooq(await traer("https://stooq.com/q/d/l/?s=" + encodeURIComponent(x.s) + "&i=d", "texto"), x.rango)],
        ["FRED (" + x.f + ", solo cierre)", async () => leerFred(await traer("https://fred.stlouisfed.org/graph/fredgraph.csv?id=" + x.f + "&cosd=" + DESDE, "texto"), x.rango)]];
      for(const [nom, fn] of fuentes){ try{ const v = await fn(); if(!prueba && !fresca(v, 10)) throw new Error("la última vela es vieja"); d = v; fuente = nom; break; }catch(e){ errores.push(nom + ": " + e.message); } }
      if(!d) throw new Error(errores.join("; "));
      series[x.id] = {n:x.n, fuente:fuente + ", vela diaria", campos:"día desde 1970, apertura, máximo, mínimo, cierre, volumen", d}; notas.push(x.id + " " + d.length + " de " + fuente + (errores.length ? " (antes fallaron: " + errores.join("; ") + ")" : ""));
    }catch(e){ notas.push(x.id + " sin cambios (" + e.message + ")"); } }
  try{ const j = prueba ? ejemploBCE() : await traerBCE();
    const d = leerBCE(j); if(!prueba && !fresca(d, 10)) throw new Error("el último día es viejo");
    series.dxy = {n:"DXY aproximado", fuente:"Tipos de referencia del Banco Central Europeo (Frankfurter) con la fórmula del DXY", campos:"día desde 1970, valor", d}; notas.push("dxy " + d.length);
  }catch(e){ notas.push("dxy sin cambios (" + e.message + ")"); }
  if(!Object.keys(series).length) throw new Error("no hay ninguna serie");
  const out = {version:1, fecha:new Date().toISOString().slice(0, 10), desde:DESDE, series};
  if(prueba) return out;
  fs.writeFileSync(SALIDA, JSON.stringify(out)); console.log("Listo: " + notas.join(" · "));
}
async function traerBCE(){ const q = DESDE + "..?from=EUR&to=USD,JPY,GBP,CAD,SEK,CHF";
  try{ return await traer("https://api.frankfurter.app/" + q, "json"); }catch(e){ return await traer("https://api.frankfurter.dev/v1/" + q, "json"); } }
// ---------- datos de ejemplo para la prueba sin red ----------
function ejemploStooq(x){ const L = ["Date,Open,High,Low,Close,Volume"]; let p = x.id === "spx" ? 2500 : 6500;
  for(let i = 0; i < 1800; i++){ const f = new Date(Date.UTC(2018, 11, 3) + i*DIA), w = f.getUTCDay(); if(w === 0 || w === 6) continue; const c = p*(1 + 0.01*Math.sin(i/7));
    L.push(f.toISOString().slice(0, 10) + "," + p.toFixed(2) + "," + (Math.max(p, c)*1.004).toFixed(2) + "," + (Math.min(p, c)*0.996).toFixed(2) + "," + c.toFixed(2) + ",0"); p = c; }
  return L.join("\n"); }
function ejemploBCE(){ const rates = {};
  for(let i = 0; i < 1800; i++){ const f = new Date(Date.UTC(2018, 11, 3) + i*DIA), w = f.getUTCDay(); if(w === 0 || w === 6) continue;
    rates[f.toISOString().slice(0, 10)] = {USD:1.13 + 0.02*Math.sin(i/50), JPY:128, GBP:0.89, CAD:1.52, SEK:10.3, CHF:1.13}; }
  return {base:"EUR", rates}; }
if(require.main === module){
  const prueba = process.argv.includes("--prueba");
  correr(prueba).then(out => { if(prueba){ const s = out.series, u = s.dxy.d[s.dxy.d.length - 1];
      console.log("prueba: spx " + s.spx.d.length + " · ndx " + s.ndx.d.length + " · dxy " + s.dxy.d.length + " (último " + u[1] + ")");
      const ref = dxyDe({USD:1.0844, JPY:1.0844*151.25, GBP:1.0844/1.2645, CAD:1.0844*1.3620, SEK:1.0844*10.55, CHF:1.0844*0.8842});
      console.log("DXY con EURUSD 1,0844, USDJPY 151,25, GBPUSD 1,2645, USDCAD 1,3620, USDSEK 10,55, USDCHF 0,8842: " + ref.toFixed(3)); } })
    .catch(e => { console.error("Falló: " + e.message); process.exit(1); });
}
module.exports = {dxyDe, leerStooq, leerBCE};
