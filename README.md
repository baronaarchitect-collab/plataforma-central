# Plataforma Central · Life City BIM Hub

Plataforma web donde un **desarrollador** crea un proyecto, **asigna los actores** (usuarios + rol), y cada proyecto nuevo **aprovisiona su propio bucket en Cloudflare R2** como CDE (*Common Data Environment*). Terminado el alta, se abre la **interfaz de importación** lista para cargar modelos en **IFC** o en el formato **Life City Design (LCD)**.

Construida sobre la arquitectura del **repo 73 · Modelo Central (CDE) / BIM Hub**: un Worker de Cloudflare + un bucket R2 por proyecto (mismo patrón que consume el repo 74 · ARQ Life City).

---

## Cómo ejecutar

**Opción rápida (modo DEMO, sin backend):**
```
python serve.py
```
o doble clic en **`Iniciar Plataforma Central.bat`** → abre `http://localhost:8140/index.html`.
También puedes abrir `index.html` directo en el navegador.

En **modo DEMO** todo funciona (crear proyecto, actores, "crear bucket", importar modelos) usando `localStorage`; las subidas y el bucket se **simulan**. El badge del encabezado muestra `DEMO`.

**Modo LIVE (bucket real en Cloudflare):** configura el Worker (abajo), pega su URL en **⚙ Conexión** y el badge pasa a `LIVE`.

---

## Flujo (4 pasos)

1. **Datos del proyecto** — nombre, código (genera el nombre del bucket), cliente, ubicación.
2. **Actores y roles** — agrega usuarios por correo y su rol del CDE (BIM Manager, Coordinador, Arquitectura, Estructura, Eléctrico, Hidrosanitario, Gas, Mecánico, Constructor, Cliente/Viewer). Cada rol define permisos: **ver / editar / administrar**.
3. **Bucket (CDE)** — al confirmar se crea el proyecto y su **bucket R2** (real o simulado).
4. **Importar** — se abre automáticamente la interfaz de importación: arrastra `.ifc`, `.ifczip` o `.lcd` y se suben al bucket del proyecto.

---

## Arquitectura

```
Frontend (Vanilla JS, sin build)          Worker Cloudflare (worker/)
  index.html                                GET  /health
  css/styles.css                            POST /projects        -> crea bucket R2 (API CF)
  js/roles.js    catálogo de roles CDE      PUT  /projects/:id/members
  js/store.js    estado + localStorage      POST /projects/:id/upload-url -> URL prefirmada (S3 SigV4)
  js/api.js      puente Worker + DEMO        POST /projects/:id/models
  js/ui.js       vistas + wizard                 |
  js/importer.js dropzone IFC/LCD                v
  js/app.js      bootstrap                  R2: 1 bucket por proyecto (CDE)
                                             KV PROJECTS: metadata (actores, modelos)
```

Un **bucket R2 por proyecto** = un CDE aislado. Las subidas van **directo del navegador a R2** mediante URL prefirmada (el archivo no pasa por el Worker → sin límite de tamaño).

---

## Desplegar el Worker (modo LIVE)

Requisitos: cuenta Cloudflare con **R2 activado** y `wrangler` (`npm i -g wrangler`).

```bash
cd worker
npm install

# 1) KV para metadata
wrangler kv namespace create PROJECTS       # copia el id -> wrangler.toml

# 2) Secrets
wrangler secret put CF_ACCOUNT_ID           # ID de cuenta Cloudflare
wrangler secret put CF_API_TOKEN            # token con permiso "R2 Storage: Edit"
wrangler secret put R2_ACCESS_KEY_ID        # Access Key R2 (S3 API)
wrangler secret put R2_SECRET_ACCESS_KEY    # Secret Key R2 (S3 API)
wrangler secret put AUTH_TOKEN              # bearer que exigirá el Worker

# 3) Deploy
wrangler deploy
```

Luego en la plataforma: **⚙ Conexión** → pega la URL del Worker (`https://bim-hub.<cuenta>.workers.dev`) y el `AUTH_TOKEN`. Prueba con **Probar conexión** → badge `LIVE`.

### Tokens de Cloudflare
- **CF_API_TOKEN**: permiso *Account · R2 Storage · Edit* (para crear buckets vía API).
- **R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY**: se generan en *R2 → Manage R2 API Tokens* (S3-compatible), necesarios para firmar las subidas.

---

## Roles del CDE

| Rol | Disciplina | Permisos |
|---|---|---|
| BIM Manager | Coordinación | ver · editar · administrar |
| Coordinador BIM | Coordinación | ver · editar · administrar |
| Arquitectura | ARQ | ver · editar |
| Estructural | EST | ver · editar |
| Eléctrico | ELE | ver · editar |
| Hidrosanitario | HID | ver · editar |
| Gas | GAS | ver · editar |
| Mecánico / HVAC | MEC | ver · editar |
| Constructor | Obra | ver · editar |
| Cliente / Viewer | — | ver |

---

## Notas
- El visor 3D detallado (web-ifc / motor LCD) vive en los editores del ecosistema (repos **82 · 4D LC Editor**, **44 · Visor**). Esta plataforma central se enfoca en **crear el proyecto, asignar actores y dejar el CDE listo para importar**.
- Puerto local por defecto: **8140** (`python serve.py 8145` para cambiarlo).
- El estado DEMO se guarda en `localStorage`; para reiniciarlo, borra los datos del sitio en el navegador.
