/* ============================================================
   importer.js — Interfaz de importación de modelos al CDE.
   Acepta IFC (.ifc / .ifczip) y Life City Design (.lcd).
   Sube al bucket del proyecto (real vía Worker, o simulado en DEMO).
   ============================================================ */
const Importer = (() => {
  const esc = s => UI._esc(s);
  const ACCEPT = ['.ifc','.ifczip','.lcd'];

  function fmtOf(name){
    const ext = (name.split('.').pop()||'').toLowerCase();
    if(ext==='lcd') return 'lcd';
    return 'ifc'; // ifc / ifczip
  }
  function human(bytes){
    if(!bytes && bytes!==0) return '—';
    const u=['B','KB','MB','GB']; let i=0,n=bytes;
    while(n>=1024&&i<u.length-1){ n/=1024; i++; }
    return n.toFixed(n<10&&i>0?1:0)+' '+u[i];
  }

  function render(root, project){
    if(!project){ root.innerHTML='<div class="empty-state">Sin proyecto activo.</div>'; return; }
    const ready = project.bucket.status==='ready';
    const models = project.models;

    const list = models.length ? models.map(m=>modelRow(m)).join('') :
      `<div class="muted small" style="padding:10px 0">Todavía no hay modelos importados.</div>`;

    root.innerHTML = `
      <div class="view-head">
        <div><div class="sub">${esc(project.name)} · 🪣 ${esc(project.bucket.name)}</div><h1>Importar modelos</h1></div>
        <div class="spacer"></div>
        <span class="pill"><span class="status-dot ${ready?'ready':'pending'}"></span>${ready?'CDE listo':'bucket no listo'}</span>
      </div>

      ${ready ? '' : `<div class="card" style="border-color:var(--warn);margin-bottom:16px">
        <b>El bucket aún no está listo.</b> <span class="muted">Ve a la vista <a href="#" onclick="UI.go('bucket');return false">Bucket</a> para aprovisionarlo antes de importar.</span></div>`}

      <div class="dropzone" id="dz" ${ready?'':'style="opacity:.5;pointer-events:none"'}>
        <div class="big">📥</div>
        <h2>Arrastra aquí tus modelos</h2>
        <p class="muted">o haz clic para seleccionar archivos</p>
        <div class="fmt-chips">
          <span class="fmt-chip ifc">.IFC</span>
          <span class="fmt-chip ifc">.IFCZIP</span>
          <span class="fmt-chip lcd">.LCD</span>
        </div>
        <input type="file" id="fileInput" accept="${ACCEPT.join(',')}" multiple style="display:none">
      </div>

      <div class="divider"></div>
      <h3>Modelos del proyecto <span class="muted small">(${models.length})</span></h3>
      <div id="modelList">${list}</div>`;

    if(ready) bindDropzone(root, project);
  }

  function modelRow(m){
    const pct = m.progress||0;
    const bar = m.status==='uploading'
      ? `<div class="progress"><i style="width:${pct}%"></i></div>`
      : `<span class="muted small">${m.status==='ready'?'✔ en el CDE':esc(m.status)}</span>`;
    return `<div class="model-row">
      <span class="fmt ${m.format}">${(m.format||'').toUpperCase()}</span>
      <div class="info" style="flex:1;min-width:0">
        <b>${esc(m.name)}</b>
        <div class="muted small">${human(m.size)} · ${new Date(m.uploadedAt).toLocaleString()} · ${esc(m.uploadedBy||'')}</div>
        ${bar}
      </div>
      ${m.status==='ready'?`<button class="ghost" onclick="Importer.openViewer('${m.id}')">Abrir</button>`:''}
      <button class="ghost danger" onclick="Importer.remove('${m.id}')">✕</button>
    </div>`;
  }

  function bindDropzone(root, project){
    const dz = root.querySelector('#dz');
    const input = root.querySelector('#fileInput');
    dz.onclick = () => input.click();
    input.onchange = () => { handleFiles([...input.files], project); input.value=''; };
    ['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('drag');}));
    ['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove('drag');}));
    dz.addEventListener('drop', e => handleFiles([...e.dataTransfer.files], project));
  }

  async function handleFiles(files, project){
    const valid = files.filter(f => ACCEPT.some(ext => f.name.toLowerCase().endsWith(ext)));
    const rejected = files.length - valid.length;
    if(rejected>0) UI._toast(`${rejected} archivo(s) ignorado(s): formato no soportado`,'warn');
    if(!valid.length) return;

    for(const file of valid){
      const format = fmtOf(file.name);
      const key = `models/${format}/${Date.now()}_${file.name}`.replace(/\s+/g,'_');
      const m = Store.addModel(project.id, { name:file.name, size:file.size, format, key });
      rerender(project);
      try{
        await Api.uploadModel(project, file, key, pct => {
          Store.updateModel(project.id, m.id, { progress:pct });
          const bar = document.querySelector(`#modelList .model-row`); // refresco ligero
          rerender(project);
        });
        Store.updateModel(project.id, m.id, { status:'ready', progress:100 });
        UI._toast(`${file.name} importado al CDE`,'ok');
      }catch(e){
        Store.updateModel(project.id, m.id, { status:'error' });
        UI._toast(`Error subiendo ${file.name}: ${e.message}`,'err',5000);
      }
      rerender(project);
    }
  }

  function rerender(project){ render(document.querySelector('#main'), Store.getProject(project.id)); }

  function remove(id){
    const p=Store.activeProject(); Store.removeModel(p.id,id); rerender(p);
  }

  function openViewer(id){
    const p=Store.activeProject(); const m=p.models.find(x=>x.id===id);
    if(!m) return;
    UI.modal(`
      <h2>Visor de modelo</h2>
      <div class="kv">
        <div class="k">Archivo</div><div class="v">${esc(m.name)}</div>
        <div class="k">Formato</div><div class="v">${(m.format||'').toUpperCase()}</div>
        <div class="k">Tamaño</div><div class="v">${human(m.size)}</div>
        <div class="k">Bucket key</div><div class="v">${esc(m.key)}</div>
      </div>
      <p class="muted small" style="margin-top:16px">
        El modelo está en el CDE del proyecto. El visor 3D (web-ifc / motor LCD) se conecta
        a este bucket para renderizar y coordinar. En esta plataforma central el objetivo es
        <b>crear el proyecto, asignar actores y dejar el CDE listo para importar</b>; el visor
        detallado vive en los editores del ecosistema (repos 82 · 4D LC Editor, 44 · Visor).
      </p>
      <div class="modal-actions"><button class="primary" onclick="UI.closeModal()">Entendido</button></div>`);
  }

  return { render, remove, openViewer, handleFiles };
})();
