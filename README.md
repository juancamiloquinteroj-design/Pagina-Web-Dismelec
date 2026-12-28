# Sitio web -- DISMELEC Ingenieros SAS

Sitio estático (HTML/CSS/JS puro, sin build ni dependencias) pensado para
publicarse en **GitHub Pages**.

## Estructura

```
index.html            Inicio
servicios.html         Servicios (Redes / Subestaciones / Medida / RETIE)
proyectos.html         Portafolio de proyectos (con filtro por sector)
nosotros.html           Misión, visión, valores y metodología
contacto.html           Datos de contacto + formulario
portal-clientes.html    Portal de clientes -- PÚBLICO, aviso "en construcción" por ahora
admin.html              Ingreso privado -- PARA EL EQUIPO, edita el contenido del Inicio y lo publica al repo
assets/css/style.css    Estilos de todo el sitio
assets/css/admin.css    Estilos propios del panel privado
assets/js/main.js       Menú móvil, animaciones, filtro de proyectos y formulario
assets/js/icons.js      Librería de íconos (sitio + panel privado)
assets/js/site-content.js  Pinta en el Inicio lo que venga de assets/data/content.json
assets/js/admin.js      Lógica del panel privado (login, edición, publicar a GitHub)
assets/data/content.json  Contenido editable del Inicio (foto, textos, tarjetas)
assets/img/             Logo y demás imágenes
```

## Dos portales -- no confundir

- **"Portal clientes"** (botón del header, `portal-clientes.html`):
  PÚBLICO, para que los clientes de DISMELEC consulten sus proyectos --
  hoy es solo un aviso "en construcción", falta backend real.
- **"Ingreso privado"** (enlace chico en el footer junto a Contacto,
  `admin.html`): PRIVADO, solo para el equipo de DISMELEC -- edita la
  foto de portada, título/texto del hero y tarjetas de servicio del
  Inicio, sin tocar código. Ver la sección **"Panel privado de edición"**
  más abajo para la clave y cómo generar el token de GitHub.

## Publicar en GitHub Pages

1. `Settings` → `Pages` en el repositorio.
2. Source: `Deploy from a branch`, branch `main`, carpeta `/ (root)`.
3. Guardar -- el sitio queda en `https://<usuario>.github.io/<repo>/`.

## Pendiente antes de publicar en serio

Este sitio se armó con la imagen de referencia del Inicio y datos de
**contacto de relleno** (hay que reemplazarlos):

- Teléfono/WhatsApp: `+57 300 000 0000` -- aparece en el header, footer,
  botón flotante de WhatsApp y en `contacto.html`.
- Correo: `dismelecingenieros@gmail.com` -- footer, `contacto.html` y
  destino del formulario (`data-mailto` en el `<form>`).
- Dirección/oficina: solo dice "Colombia -- cobertura nacional" en
  `contacto.html`, sin dirección puntual.
- Las fotos de "Proyectos" son ilustraciones/iconos, no fotografías reales
  (para no usar imágenes de stock sin licencia) -- se pueden reemplazar por
  fotos reales en `assets/img/` y cambiar el `<div class="project-thumb">`
  por un `<img>`.
- El formulario de contacto arma un `mailto:` (abre el correo del
  visitante) -- no hay backend propio. Si más adelante se quiere recibir
  los mensajes directo (sin depender de que el visitante tenga cliente de
  correo configurado), se puede conectar a un servicio como Formspree o
  EmailJS cambiando el handler en `assets/js/main.js`.
## Panel privado de edición

El botón "Portal clientes" ahora abre `admin.html` -- un editor de
contenido casero, sin backend propio: los cambios se publican directo al
repositorio de GitHub usando la API REST con un token personal.

- **Clave de acceso por defecto: `dismelec2026`** -- cambiala pidiéndole
  a Claude que actualice `ADMIN_PASSWORD_HASH` en `assets/js/admin.js`
  (es un hash SHA-256, no queda la clave en texto plano en el código).
  Esta clave solo evita que un visitante casual entre a mirar el
  formulario -- no es una protección fuerte por sí sola.
- **La protección real es el token de GitHub**: la primera vez que se
  entra al panel, pide generar uno en
  [github.com/settings/tokens/new](https://github.com/settings/tokens/new)
  (tipo "classic", permiso `repo` completo) y pegarlo -- queda guardado
  SOLO en `localStorage` de ese navegador, nunca se manda a otro lado que
  no sea `api.github.com`. Cualquiera con acceso a ese navegador y ese
  token podría publicar cambios, así que conviene generarlo solo en el
  equipo de confianza del equipo DISMELEC y no compartirlo.
- Al tocar "Publicar cambios", sube (si cambió) la foto nueva a
  `assets/img/` con un nombre único y actualiza
  `assets/data/content.json` -- GitHub Pages redespliega solo en
  30-60 segundos.

## Proyectos y portal de clientes

- **Panel privado > Proyectos** (`assets/js/admin-proyectos.js`): se crean los
  proyectos y se configura todo lo que ve el cliente (datos, cronograma,
  presupuesto, avances con fotos, documentos, mensajes, usuarios con acceso y
  secciones visibles). Un proyecto puede tener varios usuarios y un usuario
  varios proyectos.
- **Portal de clientes** (`assets/js/portal-clientes.js`): tablero de solo
  lectura, descargas (PDF, Excel, imágenes) y mensajes a DISMELEC.
- `assets/js/proyectos-core.js` tiene los cálculos y gráficas que comparten los
  dos; `assets/js/proyectos-informes.js` arma el PDF y el Excel.
- Las fotos y documentos de clientes viven en Firestore, **nunca en este
  repositorio, que es público**.
- **Permisos: `firestore.rules`**. GitHub no los publica: cada vez que cambie
  ese archivo hay que copiarlo en Firebase Console > Firestore Database >
  Reglas > Publicar.

**Cronograma de construcción** (pestaña Cronograma → Obra; `assets/js/proyectos-actividades.js`): es el único cronograma de obra. Lista de actividades (Ítem, Frente, Actividad, Inicio, Fin, Responsable, Predecesora, Entregable, Condición, Avance %) en `proyectos/{id}.actividades`; se crean en la página o se cargan desde Excel (fila de encabezados con «Actividad» e «Inicio»; filas combinadas de título se ignoran) y se descargan a Excel con barras. Se chulean en la tabla o en el Gantt. Las etapas (`etapas`) ya no se editan: se rehacen solas, una por frente (fechas, avance pesado por días, peso = días), así el avance del proyecto, recorrido, curva, informes y portal siguen igual. Los proyectos de antes convierten cada etapa en una actividad al abrirlos (se guarda al dar Guardar). Filtros del Gantt por responsable, frente y estado (panel y portal). Legalización sigue con su tabla de trámites.

**Materiales del proyecto** (pestaña Materiales, `assets/js/proyectos-materiales.js`): hoja Item, Descripción, Unidad, cantidad por estructura/apoyo, Cantidad total, Valor unitario, Total y Observación. Se descarga a Excel y se vuelve a cargar (lee también la "Lista de materiales" de obra tal cual: busca la fila que dice Descripción; las columnas Cantidad son estructuras y sus nombres salen de las filas de arriba). Se guarda en `proyectos/{id}/secciones/materiales` (solo el equipo) y un resumen (7 materiales de más valor + Otros) va en `secciones/presupuesto.mat` para la torta "Gastos en materiales" del portal. No necesita reglas nuevas.

## Propuestas y presupuestos

Módulo del panel privado (`admin-propuestas.js`, cálculos en
`propuestas-core.js`, archivos en `propuestas-archivos.js`). Solo lo ve el
equipo; los clientes no tienen acceso (regla `comercial/**` de
`firestore.rules`, que se publica a mano en Firebase).

- **Materiales y personal**: cinco listas de precios (materiales, personal,
  equipos, EPP y dotación, transporte). El personal se calcula con el factor
  salarial de cada cargo, el salario mínimo y los porcentajes de parafiscales,
  prestaciones y seguridad social; equipos, EPP y transporte se escriben por
  mes o por día. Se editan en la tabla o se cargan
  con la plantilla de Excel; antes de guardar se muestra qué es nuevo y qué
  precios cambian. Lo que no viene en el archivo no se borra.
- **Biblioteca de APUs**: cada actividad tiene un solo rendimiento por día,
  con la opción de uno distinto por fila. Materiales = precio x cantidad; equipos,
  EPP y transporte = valor día x cantidad / rendimiento por día; personal =
  valor día x personas x dedicación % / rendimiento. Unidad
  `%MO` = porcentaje de la mano de obra (herramienta menor).
  Se descargan en PDF (uno por página) o en Excel (una hoja por APU, que se
  imprime completa en una página), con el formato de reporte de APU.
- **Propuestas**: capítulos y actividades con AIU, descuento e IVA,
  versiones, y descarga en PDF de una página, PDF completo (portada y
  membrete) o Excel con fórmulas, con la hoja
  "Resumen general". Una aprobada se convierte en proyecto.
- Cada propuesta guarda su copia de precios y APUs: cambiar la lista no la
  mueve hasta usar "Actualizar precios".
- Todo se redondea al peso línea por línea, igual en pantalla, PDF y Excel.
- Al cargar el Excel, el valor mes manda sobre el valor día.
- Un capítulo puede tener subcapítulos (`c.subs`, y `it.sub` en cada actividad);
  `PR.esquema` da el orden y la numeración para pantalla, PDF y Excel.
- Equipos y EPP: valor mes = precio de compra ÷ vida útil en meses (`PR.porVida`).
  Sin esos dos datos, el valor mes se escribe a mano.
- **Al publicar cambios de JS o CSS**, subir el `?v=` de `admin.html` y
  `portal-clientes.html`: evita que el navegador mezcle archivos viejos y nuevos.

## Dimensionamiento solar

Cálculo técnico y proyección de energía, sin costos ni tarifas. El panel edita
(`admin-solar.js`) y el portal de clientes solo muestra y descarga.

- `solar-core.js`: cálculo puro, sin pantalla. Pruebas:
  `node tests/solar-core.test.js`.
- `solar-vista.js`: indicadores, gráficas y tablas, iguales en panel y portal.
- `solar-archivos.js`: Excel con fórmulas, en tres hojas.
- `solar-datos.js`: radiación y temperatura mensual de los 1.122 municipios
  (PVGIS 5.2, base NSRDB 2005-2015; coordenadas DIVIPOLA de datos.gov.co).
- Los estudios se guardan en `comercial/base/solar`, que el cliente no puede
  leer. Los escenarios marcados "El cliente lo ve" se copian al campo `solar`
  del proyecto al guardar.
- El factor de CO2 por defecto (0,22 t/MWh) se actualiza en la tarjeta
  Proyección cuando la UPME publique uno nuevo.
