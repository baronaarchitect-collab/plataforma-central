/* ============================================================
   bim-hub Worker — Backend de la Plataforma Central (Life City).
   Crea un bucket R2 por proyecto, guarda metadata en KV y genera
   URLs prefirmadas (S3 SigV4) para subir modelos IFC/LCD al CDE.

   Rutas:
     GET  /health
     GET  /projects
     POST /projects                      -> crea bucket R2 + guarda metadata
     GET  /projects/:id
     PUT  /projects/:id/members          -> reemplaza lista de actores/roles
     POST /projects/:id/upload-url       -> URL prefirmada PUT a R2
     POST /projects/:id/models           -> registra un modelo subido

   Bindings (wrangler.toml):
     KV: PROJECTS
   Secrets (wrangler secret put ...):
     CF_ACCOUNT_ID, CF_API_TOKEN         -> para crear buckets (API de Cloudflare)
     R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY -> para firmar uploads (S3 API de R2)
     AUTH_TOKEN                          -> bearer que exige este Worker al frontend
   ============================================================ */

const JSON_H = { 'Content-Type': 'application/json' };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    // CORS
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));

    try {
      if (pathname === '/health' && request.method === 'GET')
        return json({ ok: true, service: 'bim-hub', mode: 'live', time: new Date().toISOString() });

      // Auth para todo lo demás
      if (!authorized(request, env)) return json({ error: 'No autorizado' }, 401);

      if (pathname === '/projects' && request.method === 'GET')
        return json({ projects: await listProjects(env) });

      if (pathname === '/projects' && request.method === 'POST')
        return await createProject(request, env);

      const mProj = pathname.match(/^\/projects\/([^/]+)$/);
      if (mProj && request.method === 'GET')
        return json((await getProject(env, mProj[1])) || { error: 'No existe' }, mProj ? 200 : 404);

      const mMembers = pathname.match(/^\/projects\/([^/]+)\/members$/);
      if (mMembers && request.method === 'PUT')
        return await putMembers(request, env, mMembers[1]);

      const mUpload = pathname.match(/^\/projects\/([^/]+)\/upload-url$/);
      if (mUpload && request.method === 'POST')
        return await uploadUrl(request, env, mUpload[1]);

      const mModels = pathname.match(/^\/projects\/([^/]+)\/models$/);
      if (mModels && request.method === 'POST')
        return await addModel(request, env, mModels[1]);

      return json({ error: 'Ruta no encontrada' }, 404);
    } catch (err) {
      return json({ error: err.message || 'Error interno' }, 500);
    }
  },
};

/* ---------------- helpers HTTP ---------------- */
function json(obj, status = 200) {
  return cors(new Response(JSON.stringify(obj), { status, headers: JSON_H }));
}
function cors(res) {
  res.headers.set('Access-Control-Allow-Origin', '*');
  res.headers.set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.headers.set('Access-Control-Allow-Headers', 'Authorization,Content-Type');
  return res;
}
function authorized(request, env) {
  if (!env.AUTH_TOKEN) return true; // sin token configurado = abierto (dev)
  const h = request.headers.get('Authorization') || '';
  return h === 'Bearer ' + env.AUTH_TOKEN;
}

/* ---------------- KV (metadata de proyectos) ---------------- */
async function listProjects(env) {
  const list = await env.PROJECTS.list({ prefix: 'proj:' });
  const out = [];
  for (const k of list.keys) {
    const v = await env.PROJECTS.get(k.name, 'json');
    if (v) out.push(v);
  }
  return out;
}
async function getProject(env, id) { return env.PROJECTS.get('proj:' + id, 'json'); }
async function saveProject(env, p) { await env.PROJECTS.put('proj:' + p.id, JSON.stringify(p)); }

/* ---------------- POST /projects: crea bucket R2 ---------------- */
async function createProject(request, env) {
  const body = await request.json();
  const bucket = sanitizeBucket(body.bucket || ('lc-proj-' + body.code));

  // Crear bucket vía API de Cloudflare
  const endpoint = await createR2Bucket(env, bucket);

  const project = {
    id: body.id || crypto.randomUUID(),
    name: body.name || '',
    code: body.code || '',
    client: body.client || '',
    location: body.location || '',
    bucket,
    endpoint,
    status: 'ready',
    members: Array.isArray(body.members) ? body.members : [],
    models: [],
    createdAt: new Date().toISOString(),
  };
  await saveProject(env, project);
  return json({ ok: true, id: project.id, bucket, status: 'ready', endpoint, createdAt: project.createdAt });
}

async function createR2Bucket(env, name) {
  if (!env.CF_ACCOUNT_ID || !env.CF_API_TOKEN)
    throw new Error('Faltan secrets CF_ACCOUNT_ID / CF_API_TOKEN');
  const api = `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/r2/buckets`;
  const res = await fetch(api, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + env.CF_API_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const data = await res.json();
  // 409 = ya existe: lo tratamos como idempotente
  if (!res.ok && !(data.errors || []).some(e => e.code === 10004 /* bucket already exists */)) {
    throw new Error('Cloudflare R2: ' + JSON.stringify(data.errors || data));
  }
  return `https://${env.CF_ACCOUNT_ID}.r2.cloudflarestorage.com/${name}`;
}

function sanitizeBucket(n) {
  return String(n).toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 63);
}

/* ---------------- PUT /projects/:id/members ---------------- */
async function putMembers(request, env, id) {
  const p = await getProject(env, id);
  if (!p) return json({ error: 'Proyecto no existe' }, 404);
  const { members } = await request.json();
  p.members = Array.isArray(members) ? members : [];
  await saveProject(env, p);
  return json({ ok: true, count: p.members.length });
}

/* ---------------- POST /projects/:id/models ---------------- */
async function addModel(request, env, id) {
  const p = await getProject(env, id);
  if (!p) return json({ error: 'Proyecto no existe' }, 404);
  const { key, name, size, format } = await request.json();
  p.models = p.models || [];
  p.models.unshift({ key, name, size, format, uploadedAt: new Date().toISOString(), status: 'ready' });
  await saveProject(env, p);
  return json({ ok: true, count: p.models.length });
}

/* ---------------- POST /projects/:id/upload-url ---------------- */
/* Devuelve una URL prefirmada (S3 SigV4) para hacer PUT directo a R2. */
async function uploadUrl(request, env, id) {
  const p = await getProject(env, id);
  if (!p) return json({ error: 'Proyecto no existe' }, 404);
  if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY)
    throw new Error('Faltan secrets R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY');
  const { key } = await request.json();
  const signed = await presignPut({
    accountId: env.CF_ACCOUNT_ID,
    accessKey: env.R2_ACCESS_KEY_ID,
    secretKey: env.R2_SECRET_ACCESS_KEY,
    bucket: p.bucket,
    key,
    expires: 3600,
  });
  return json({ url: signed, key, publicUrl: '' });
}

/* ============================================================
   AWS Signature V4 — presign de un PUT para R2 (S3-compatible).
   Region fija "auto" para R2.
   ============================================================ */
async function presignPut({ accountId, accessKey, secretKey, bucket, key, expires = 3600 }) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const region = 'auto';
  const service = 's3';
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');   // YYYYMMDDTHHMMSSZ
  const dateStamp = amzDate.slice(0, 8);
  const credScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const encKey = key.split('/').map(encodeURIComponent).join('/');
  const canonicalUri = `/${bucket}/${encKey}`;

  const q = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKey}/${credScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': 'host',
  });
  const canonicalQuery = [...q.entries()].sort().map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');
  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = ['PUT', canonicalUri, canonicalQuery, canonicalHeaders, 'host', 'UNSIGNED-PAYLOAD'].join('\n');

  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credScope, await sha256Hex(canonicalRequest)].join('\n');
  const signingKey = await getSigningKey(secretKey, dateStamp, region, service);
  const signature = toHex(await hmac(signingKey, stringToSign));

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
function enc(s) { return encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()); }
async function sha256Hex(msg) { return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg))); }
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
}
async function getSigningKey(secret, dateStamp, region, service) {
  let k = new TextEncoder().encode('AWS4' + secret);
  k = await hmac(k, dateStamp); k = new Uint8Array(k);
  k = await hmac(k, region); k = new Uint8Array(k);
  k = await hmac(k, service); k = new Uint8Array(k);
  k = await hmac(k, 'aws4_request'); return new Uint8Array(k);
}
function toHex(buf) { return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join(''); }
