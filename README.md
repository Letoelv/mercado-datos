# mercado-datos

Datos que consulta la página «Mercado Datos» (antes «Simulador 2050») para ponerse al día sola.

| Archivo | Qué es |
|---|---|
| `datos/indice.json` | De qué fecha es cada archivo. Es lo único que la página pide en cada consulta. |
| `datos/relevamiento.cif.json` | El relevamiento (lectura del mercado, analistas, mesas y calendario), cifrado. Solo lo abre la página que tiene la llave. |
| `datos/flujos.json` | ETF de Bitcoin por emisor, Strategy, tesorerías y objetivos de precio publicados por firmas, con fuente y fecha por dato. |
| `herramientas/` | La herramienta que revisa y publica, y las instrucciones de la tarea que mantiene los datos. |

Los archivos los renueva una tarea programada: el relevamiento cada día, los datos institucionales cada semana.

Nada de lo que hay acá es una recomendación de inversión: son datos con su fuente y un resumen de lo que publicaron terceros.
