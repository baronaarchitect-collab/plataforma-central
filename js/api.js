/* ============================================================
   api.js — Puente al Worker de Cloudflare (bim-hub).
   Si Store.isLive() → habla con el Worker real (crea bucket R2,
   sube modelos vía URL prefirmada). Si no → modo DEMO (simulado
   local, con latencia falsa para que la UI se sienta real).
   ============================================================ */
const Api = (() => {

  function headers(){
    const h = { 'Content-Type':'application/json' };
    const t = Store.config.token;
    if(t) h['Authorization'] = 'Bearer ' + t;
    return h;
  }
  function base(){ return (Store.config.workerUrl||'').replace(/\/+$/,''); }
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function req(path, opts={}){
    const res = await fetch(base()+path, { headers: headers(), ...opts });
    let body = null;
    try{ body = await res.json(); }catch(e){}
    if(!res.ok) throw new Error((body && body.error) || ('HTTP '+res.status));
    return body;
  }

  return {
    /* Prueba de conexión con el Worker */
    async ping(){
      if(!Store.isLive()) return { ok:true, mode:'demo' };
      const r = await req('/health');
      return { ok:true, mode:'live', ...r };
    },

    /* Aprovisiona el bucket R2 del proyecto.
       LIVE: POST /projects → el Worker llama a la API de Cloudflare
             (POST /accounts/:id/r2/buckets) y guarda metadata.
       DEMO: simula la creación. */
    async provisionBucket(project){
      if(!Store.isLive()){
        await sleep(1400);
        return {
          name: project.bucket.name,
          provider:'cloudflare-r2',
          status:'ready',
          endpoint:`https://<account>.r2.cloudflarestorage.com/${project.bucket.name}`,
          createdAt: new Date().toISOString(),
          demo:true,
        };
      }
      const payload = {
        id: project.id, name: project.name, code: project.code,
        client: project.client, location: project.location,
        bucket: project.bucket.name,
        members: project.members,
      };
      const r = await req('/projects', { method:'POST', body: JSON.stringify(payload) });
      return { name:r.bucket, provider:'cloudflare-r2', status: r.status||'ready',
               endpoint:r.endpoint||'', createdAt:r.createdAt||new Date().toISOString() };
    },

    /* Sincroniza miembros del proyecto con el Worker (autorización del CDE). */
    async syncMembers(project){
      if(!Store.isLive()) { await sleep(300); return { ok:true, demo:true }; }
      return req(`/projects/${project.id}/members`, {
        method:'PUT', body: JSON.stringify({ members: project.members })
      });
    },

    /* Sube un modelo (IFC/LCD) al bucket del proyecto.
       LIVE: pide URL prefirmada al Worker y hace PUT directo a R2
             (evita pasar el archivo por el Worker → sin límite de tamaño).
       DEMO: simula progreso. onProgress(0..100). */
    async uploadModel(project, file, key, onProgress){
      if(!Store.isLive()){
        for(let p=0;p<=100;p+=10){ onProgress && onProgress(p); await sleep(90); }
        return { ok:true, key, url:`(demo)://${project.bucket.name}/${key}`, demo:true };
      }
      // 1) pedir URL prefirmada
      const signed = await req(`/projects/${project.id}/upload-url`, {
        method:'POST',
        body: JSON.stringify({ key, contentType: file.type || 'application/octet-stream', size: file.size })
      });
      // 2) PUT directo a R2 con seguimiento de progreso
      await putWithProgress(signed.url, file, onProgress);
      // 3) confirmar registro en el Worker
      await req(`/projects/${project.id}/models`, {
        method:'POST',
        body: JSON.stringify({ key, name:file.name, size:file.size, format: key.split('.').pop().toLowerCase() })
      });
      return { ok:true, key, url: signed.publicUrl || '' };
    },
  };

  function putWithProgress(url, file, onProgress){
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', url, true);
      if(file.type) xhr.setRequestHeader('Content-Type', file.type);
      xhr.upload.onprogress = e => { if(e.lengthComputable && onProgress) onProgress(Math.round(e.loaded/e.total*100)); };
      xhr.onload = () => (xhr.status>=200 && xhr.status<300) ? resolve() : reject(new Error('PUT '+xhr.status));
      xhr.onerror = () => reject(new Error('Error de red al subir'));
      xhr.send(file);
    });
  }
})();
