# mercado-datos

Datos que consulta la página «Mercado Datos» (antes «Simulador 2050») para ponerse al día sola.

| Archivo | Qué es |
|---|---|
| `datos/indice.json` | De qué fecha es cada archivo. Es lo único que la página pide en cada consulta. |
| `datos/relevamiento.cif.json` | El relevamiento (lectura del mercado, analistas, mesas y calendario), cifrado. Solo lo abre la página que tiene la llave. |
| `datos/flujos.json` | ETF de Bitcoin por emisor, Strategy, tesorerías y objetivos de precio publicados por firmas, con fuente y fecha por dato. |
| `datos/canales.cif.json` | Resúmenes de lo que publicaron unos canales de YouTube, cifrados. |
| `datos/listas.cif.json` | Las listas públicas de esos canales, cerradas con una llave pública; las escribe GitHub (`.github/workflows/listas.yml`). |
| `datos/indices.json` | La historia diaria del S&P 500 y del Nasdaq 100 (CNBC; si falla, Yahoo Finance, Nasdaq.com, WSJ, CBOE, Stooq o FRED: la primera que responda) y el DXY aproximado con los tipos del Banco Central Europeo; la escribe GitHub (`.github/workflows/indices.yml`) de lunes a viernes. |
| `herramientas/` | La herramienta que revisa y publica, y las instrucciones de la tarea que mantiene los datos. |

Los archivos los renuevan tareas programadas: el relevamiento cada día, los datos institucionales cada semana, los canales los lunes y jueves y los índices de lunes a viernes.

Nada de lo que hay acá es una recomendación de inversión: son datos con su fuente y un resumen de lo que publicaron terceros.
