/* ============================================================
   ui.js — Render de vistas y componentes de la Plataforma Central.
   Vistas: projects · new (wizard) · members · bucket · importer
   ============================================================ */
const UI = (() => {
  const $  = (s,r=document) => r.querySelector(s);
  const $$ = (s,r=document) => [...r.querySelectorAll(s)];
  const esc = s => (s||'').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const main = () => $('#main');

  let currentView = 'projects';
  let wizardStep = 0;
  let draft = null;          // proyecto en construcción (wizard)

  /* ---------------- toasts ---------------- */
  function toast(msg, type='info', ms=3200){
    const t = document.createElement('div');
    t.className = 'toast '+({info:'',ok:'ok',err:'err',warn:'warn'}[type]||'');
    t.textContent = msg;
    $('#toastRoot').appendChild(t);
    setTimeout(()=>{ t.style.opacity='0'; t.style.transition='.3s'; setTimeout(()=>t.remove(),300); }, ms);
  }

  /* ---------------- modal ---------------- */
  function modal(html){
    const root = $('#modalRoot');
    root.innerHTML = `<div class="modal">${html}</div>`;
    root.classList.add('open');
    root.onclick = e => { if(e.target===root) closeModal(); };
    return root;
  }
  function closeModal(){ $('#modalRoot').classList.remove('open'); $('#modalRoot').innerHTML=''; }

  /* ---------------- navegación ---------------- */
  function setView(view){
    const p = Store.activeProject();
    if(['members','bucket','importer'].includes(view) && !p){ toast('Selecciona o crea un proyecto primero','warn'); return; }
    currentView = view;
    $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view===view));
    render();
  }

  function refreshNav(){
    const p = Store.activeProject();
    const box = $('#activeProjectBox');
    if(p){
      box.classList.remove('empty');
      box.innerHTML = `<b>${esc(p.name)}</b><span class="code">${esc(p.code)}</span>`;
    }else{
      box.classList.add('empty'); box.textContent = 'Ninguno seleccionado';
    }
    $$('.nav-item.sub').forEach(b => b.disabled = !p);
    // badge modo
    const badge = $('#modeBadge');
    if(Store.isLive()){ badge.textContent='LIVE'; badge.className='badge badge-live'; }
    else{ badge.textContent='DEMO'; badge.className='badge badge-demo'; }
    // usuario
    $('#userName').textContent = Store.state.user.name || '—';
    $('#userAvatar').textContent = initials(Store.state.user.name || Store.state.user.email);
  }

  /* ---------------- render dispatcher ---------------- */
  function render(){
    refreshNav();
    const v = currentView;
    if(v==='projects') return renderProjects();
    if(v==='new')      return renderWizard();
    if(v==='members')  return renderMembers();
    if(v==='bucket')   return renderBucket();
    if(v==='importer') return Importer.render(main(), Store.activeProject());
  }

  /* ================= VISTA: PROYECTOS ================= */
  function renderProjects(){
    const list = Store.projects();
    let body;
    if(!list.length){
      body = `<div class="empty-state">
        <div class="big">📁</div>
        <h2>Aún no hay proyectos</h2>
        <p>Crea tu primer proyecto: define los actores, aprovisiona el bucket en Cloudflare e importa modelos IFC/LCD.</p>
        <button class="primary" onclick="UI.go('new')">➕ Crear proyecto</button>
      </div>`;
    }else{
      body = `<div class="grid">` + list.map(p => {
        const st = p.bucket.status;
        const dot = {ready:'ready',pending:'pending',error:'error',none:'none'}[st]||'none';
        return `<div class="proj-card" onclick="UI.openProject('${p.id}')">
          <div class="accentbar"></div>
          <div class="code">${esc(p.code)}</div>
          <h3>${esc(p.name)}</h3>
          <div class="small muted">${esc(p.client||'—')}${p.location?' · '+esc(p.location):''}</div>
          <div class="meta">
            <div><b>${p.members.length}</b>actores</div>
            <div><b>${p.models.length}</b>modelos</div>
            <div><b><span class="status-dot ${dot}"></span></b>${bucketLabel(st)}</div>
          </div>
        </div>`;
      }).join('') + `</div>`;
    }
    main().innerHTML = `
      <div class="view-head">
        <div><div class="sub">Life City BIM Hub · CDE</div><h1>Proyectos</h1></div>
        <div class="spacer"></div>
        <button class="primary" onclick="UI.go('new')">➕ Nuevo proyecto</button>
      </div>${body}`;
  }
  function bucketLabel(st){ return {ready:'CDE listo',pending:'creando…',error:'error',none:'sin bucket'}[st]||'sin bucket'; }

  /* ================= VISTA: WIZARD (nuevo proyecto) ================= */
  const STEPS = ['Datos del proyecto','Actores y roles','Bucket (CDE)','Importar'];

  function renderWizard(){
    if(!draft) draft = { name:'', code:'', client:'', location:'', description:'', members:[] };
    const stepsHtml = STEPS.map((s,i)=>`
      <div class="step ${i===wizardStep?'active':''} ${i<wizardStep?'done':''}">
        <div class="dot">${i<wizardStep?'✓':i+1}</div><div class="lbl">${s}</div>
      </div>`).join('');

    let content='';
    if(wizardStep===0) content = wizardStep1();
    if(wizardStep===1) content = wizardStep2();
    if(wizardStep===2) content = wizardStep3();

    main().innerHTML = `
      <div class="view-head"><div><div class="sub">Asistente de creación</div><h1>Nuevo proyecto</h1></div></div>
      <div class="wizard">
        <div class="steps">${stepsHtml}</div>
        <div class="card">${content}</div>
      </div>`;
    if(wizardStep===1) bindStep2();
  }

  function wizardStep1(){
    return `
      <h2>1 · Datos del proyecto</h2>
      <p class="muted small">El código genera el nombre del bucket en Cloudflare R2.</p>
      <div class="divider"></div>
      <div class="row">
        <div class="field"><label>Nombre del proyecto *</label>
          <input id="w_name" value="${esc(draft.name)}" placeholder="Ej. Torre Norte — Etapa 1"></div>
        <div class="field"><label>Código *</label>
          <input id="w_code" value="${esc(draft.code)}" placeholder="Ej. TN-E1" oninput="UI.previewBucket(this.value)"></div>
      </div>
      <div class="row">
        <div class="field"><label>Cliente</label>
          <input id="w_client" value="${esc(draft.client)}" placeholder="Ej. Constructora Andina"></div>
        <div class="field"><label>Ubicación</label>
          <input id="w_location" value="${esc(draft.location)}" placeholder="Ej. Cali, Colombia"></div>
      </div>
      <div class="field"><label>Descripción</label>
        <textarea id="w_desc" rows="2" placeholder="Alcance / notas del proyecto">${esc(draft.description)}</textarea></div>
      <div class="field">
        <label>Bucket que se creará en Cloudflare R2</label>
        <div class="pill" style="font-family:ui-monospace,monospace">🪣 <span id="bucketPreview">${esc(Store.slugBucket(draft.code||''))||'lc-proj-…'}</span></div>
        <div class="tag-help">Un bucket dedicado por proyecto = Common Data Environment (CDE) aislado.</div>
      </div>
      <div class="wizard-actions">
        <button onclick="UI.go('projects')">Cancelar</button>
        <div class="spacer"></div>
        <button class="primary" onclick="UI.wizardNext()">Continuar →</button>
      </div>`;
  }

  function wizardStep2(){
    const rows = draft.members.length ? draft.members.map(memberRowHtml).join('') :
      `<div class="muted small" style="padding:14px 0">Sin actores todavía. Agrega al menos uno (el desarrollador suele ir como BIM Manager).</div>`;
    const roleOpts = ROLES.map(r=>`<option value="${r.id}">${r.label}</option>`).join('');
    return `
      <h2>2 · Actores y roles</h2>
      <p class="muted small">Cada actor recibe permisos sobre el CDE según su rol (ver / editar / administrar).</p>
      <div class="divider"></div>
      <div class="row">
        <div class="field" style="flex:1.4"><label>Correo *</label><input id="m_email" placeholder="persona@empresa.com"></div>
        <div class="field"><label>Nombre</label><input id="m_name" placeholder="Opcional"></div>
        <div class="field"><label>Rol</label><select id="m_role">${roleOpts}</select></div>
        <div class="field" style="flex:0 0 auto;display:flex;align-items:flex-end"><button class="primary" onclick="UI.wizardAddMember()">+ Agregar</button></div>
      </div>
      <div id="memberList" style="margin-top:8px">${rows}</div>
      <div class="wizard-actions">
        <button onclick="UI.wizardBack()">← Atrás</button>
        <div class="spacer"></div>
        <button class="primary" onclick="UI.wizardNext()">Continuar →</button>
      </div>`;
  }
  function bindStep2(){
    const em = $('#m_email');
    if(em) em.addEventListener('keydown', e => { if(e.key==='Enter') wizardAddMember(); });
  }

  function memberRowHtml(m, idx){
    const r = roleById(m.role);
    const dots = ['view','edit','manage'].map(p=>`<i class="${r.perms.includes(p)?'on':''}" title="${p}"></i>`).join('');
    return `<div class="member-row">
      <div class="av" style="background:${r.color}">${initials(m.name||m.email)}</div>
      <div class="info"><b>${esc(m.name||m.email.split('@')[0])}</b><span>${esc(m.email)}</span></div>
      <div class="perm-dots" title="ver · editar · administrar">${dots}</div>
      <span class="role-tag" style="background:${r.color}22;color:${r.color}">${r.label}</span>
      <button class="ghost danger" onclick="UI.wizardRemoveMember(${idx})" title="Quitar">✕</button>
    </div>`;
  }

  function wizardStep3(){
    const bn = Store.slugBucket(draft.code||'');
    const rolesSummary = draft.members.reduce((a,m)=>{ a[m.role]=(a[m.role]||0)+1; return a; },{});
    const chips = Object.entries(rolesSummary).map(([rid,n])=>{
      const r=roleById(rid); return `<span class="role-tag" style="background:${r.color}22;color:${r.color}">${r.label} · ${n}</span>`;
    }).join(' ') || '<span class="muted small">sin actores</span>';
    return `
      <h2>3 · Aprovisionar bucket & crear</h2>
      <p class="muted small">Al confirmar se crea el proyecto y su bucket en Cloudflare R2 (o simulado en modo DEMO).</p>
      <div class="divider"></div>
      <div class="kv">
        <div class="k">Proyecto</div><div class="v">${esc(draft.name)||'—'}</div>
        <div class="k">Código</div><div class="v">${esc(draft.code)||'—'}</div>
        <div class="k">Cliente</div><div class="v">${esc(draft.client)||'—'}</div>
        <div class="k">Bucket R2</div><div class="v">🪣 ${esc(bn)}</div>
        <div class="k">Proveedor</div><div class="v">cloudflare-r2 ${Store.isLive()?'· <b style="color:var(--accent2)">LIVE</b>':'· <b style="color:var(--warn)">DEMO</b>'}</div>
      </div>
      <div class="field" style="margin-top:18px"><label>Actores</label><div>${chips}</div></div>
      <div class="wizard-actions">
        <button onclick="UI.wizardBack()">← Atrás</button>
        <div class="spacer"></div>
        <button class="success" id="btnCreate" onclick="UI.wizardCreate()">🚀 Crear proyecto y bucket</button>
      </div>`;
  }

  /* ---- acciones del wizard ---- */
  function saveStep1(){
    draft.name=$('#w_name').value; draft.code=$('#w_code').value; draft.client=$('#w_client').value;
    draft.location=$('#w_location').value; draft.description=$('#w_desc').value;
  }
  function wizardNext(){
    if(wizardStep===0){ saveStep1(); if(!draft.name.trim()||!draft.code.trim()){ toast('Nombre y código son obligatorios','warn'); return; } }
    wizardStep=Math.min(2,wizardStep+1); renderWizard();
  }
  function wizardBack(){ wizardStep=Math.max(0,wizardStep-1); renderWizard(); }
  function previewBucket(code){ const el=$('#bucketPreview'); if(el) el.textContent = Store.slugBucket(code)||'lc-proj-…'; }

  function wizardAddMember(){
    const email=$('#m_email').value.trim().toLowerCase();
    if(!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ toast('Correo inválido','warn'); return; }
    if(draft.members.some(m=>m.email===email)){ toast('Ese correo ya está agregado','warn'); return; }
    draft.members.push({ email, name:$('#m_name').value.trim(), role:$('#m_role').value });
    renderWizard();
  }
  function wizardRemoveMember(idx){ draft.members.splice(idx,1); renderWizard(); }

  async function wizardCreate(){
    const btn=$('#btnCreate'); if(btn){ btn.disabled=true; btn.textContent='Creando…'; }
    // 1) crear proyecto en el store
    const p = Store.addProject(draft);
    draft.members.forEach(m => Store.addMember(p.id, m));
    // 2) aprovisionar bucket
    Store.updateProject(p.id, { bucket:{...p.bucket, status:'pending'} });
    try{
      const b = await Api.provisionBucket(Store.getProject(p.id));
      Store.updateProject(p.id, { bucket: b });
      await Api.syncMembers(Store.getProject(p.id));
      toast('Proyecto creado · bucket '+b.name+' listo','ok');
      draft=null; wizardStep=0;
      Store.setActive(p.id);
      setView('importer');   // ← abre la interfaz lista para importar IFC/LCD
    }catch(e){
      Store.updateProject(p.id, { bucket:{...Store.getProject(p.id).bucket, status:'error'} });
      toast('Error al crear bucket: '+e.message,'err',5000);
      Store.setActive(p.id); setView('bucket');
    }
  }

  /* ================= VISTA: MIEMBROS (proyecto existente) ================= */
  function renderMembers(){
    const p = Store.activeProject();
    const roleOpts = ROLES.map(r=>`<option value="${r.id}">${r.label}</option>`).join('');
    const rows = p.members.length ? p.members.map((m,i)=>{
      const r=roleById(m.role);
      const sel = ROLES.map(x=>`<option value="${x.id}" ${x.id===m.role?'selected':''}>${x.label}</option>`).join('');
      return `<div class="member-row">
        <div class="av" style="background:${r.color}">${initials(m.name||m.email)}</div>
        <div class="info"><b>${esc(m.name||m.email.split('@')[0])}</b><span>${esc(m.email)}</span></div>
        <select class="role-select" onchange="UI.changeRole('${esc(m.email)}',this.value)">${sel}</select>
        <button class="ghost danger" onclick="UI.dropMember('${esc(m.email)}')">✕</button>
      </div>`;
    }).join('') : `<div class="muted small" style="padding:14px 0">Sin actores.</div>`;
    main().innerHTML = `
      <div class="view-head"><div><div class="sub">${esc(p.name)}</div><h1>Actores y roles</h1></div></div>
      <div class="card" style="max-width:820px">
        <div class="row">
          <div class="field" style="flex:1.4"><label>Correo</label><input id="am_email" placeholder="persona@empresa.com"></div>
          <div class="field"><label>Nombre</label><input id="am_name" placeholder="Opcional"></div>
          <div class="field"><label>Rol</label><select id="am_role">${roleOpts}</select></div>
          <div class="field" style="flex:0 0 auto;display:flex;align-items:flex-end"><button class="primary" onclick="UI.addMemberNow()">+ Agregar</button></div>
        </div>
        <div class="divider"></div>
        ${rows}
      </div>`;
  }
  async function addMemberNow(){
    const p=Store.activeProject();
    const email=$('#am_email').value.trim().toLowerCase();
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ toast('Correo inválido','warn'); return; }
    const m=Store.addMember(p.id,{ email, name:$('#am_name').value.trim(), role:$('#am_role').value });
    if(!m){ toast('Correo duplicado','warn'); return; }
    await Api.syncMembers(Store.getProject(p.id));
    toast('Actor agregado','ok'); renderMembers();
  }
  async function changeRole(email,role){ const p=Store.activeProject(); Store.updateMemberRole(p.id,email,role); await Api.syncMembers(Store.getProject(p.id)); toast('Rol actualizado','ok'); }
  async function dropMember(email){ const p=Store.activeProject(); Store.removeMember(p.id,email); await Api.syncMembers(Store.getProject(p.id)); renderMembers(); }

  /* ================= VISTA: BUCKET ================= */
  function renderBucket(){
    const p=Store.activeProject(); const b=p.bucket;
    const dot={ready:'ready',pending:'pending',error:'error',none:'none'}[b.status]||'none';
    main().innerHTML = `
      <div class="view-head"><div><div class="sub">${esc(p.name)}</div><h1>Bucket · CDE</h1></div></div>
      <div class="card" style="max-width:760px">
        <div class="bucket-status">
          <div class="bucket-icon">🪣</div>
          <div style="flex:1">
            <h2 style="margin:0"><span class="status-dot ${dot}"></span>${esc(b.name)}</h2>
            <div class="muted small">${bucketLabel(b.status)} · ${esc(b.provider)}</div>
          </div>
          ${b.status==='ready' ? '' : `<button class="success" onclick="UI.reprovision()">${b.status==='error'?'↻ Reintentar':'Crear bucket'}</button>`}
        </div>
        <div class="kv">
          <div class="k">Estado</div><div class="v">${b.status}</div>
          <div class="k">Endpoint</div><div class="v">${esc(b.endpoint||'—')}</div>
          <div class="k">Creado</div><div class="v">${b.createdAt?new Date(b.createdAt).toLocaleString():'—'}</div>
          <div class="k">Modelos</div><div class="v">${p.models.length}</div>
        </div>
        ${b.status==='ready'?`<div class="divider"></div><button class="primary" onclick="UI.go('importer')">📥 Ir a importar modelos</button>`:''}
      </div>`;
  }
  async function reprovision(){
    const p=Store.activeProject();
    Store.updateProject(p.id,{bucket:{...p.bucket,status:'pending'}}); renderBucket();
    try{ const b=await Api.provisionBucket(Store.getProject(p.id)); Store.updateProject(p.id,{bucket:b}); toast('Bucket listo','ok'); }
    catch(e){ Store.updateProject(p.id,{bucket:{...Store.getProject(p.id).bucket,status:'error'}}); toast('Error: '+e.message,'err'); }
    renderBucket();
  }

  /* ================= CONFIG (Worker) ================= */
  function openSettings(){
    const c=Store.config;
    modal(`
      <h2>⚙ Conexión al Worker de Cloudflare</h2>
      <p class="muted small">Deja la URL vacía para trabajar en modo DEMO (todo local).</p>
      <div class="field"><label>Worker URL</label><input id="cfg_url" value="${esc(c.workerUrl)}" placeholder="https://bim-hub.tu-cuenta.workers.dev"></div>
      <div class="field"><label>Token (Bearer)</label><input id="cfg_token" type="password" value="${esc(c.token)}" placeholder="••••••"></div>
      <div class="row">
        <div class="field"><label>Account ID (informativo)</label><input id="cfg_acct" value="${esc(c.accountId)}"></div>
        <div class="field"><label>Prefijo de bucket</label><input id="cfg_prefix" value="${esc(c.bucketPrefix)}"></div>
      </div>
      <div class="field"><label>Tu nombre</label><input id="cfg_user" value="${esc(Store.state.user.name)}"></div>
      <div class="modal-actions">
        <button onclick="UI.testConn()">Probar conexión</button>
        <div class="spacer"></div>
        <button onclick="UI.closeModal()">Cancelar</button>
        <button class="primary" onclick="UI.saveSettings()">Guardar</button>
      </div>`);
  }
  async function testConn(){
    saveSettingsSilent();
    try{ const r=await Api.ping(); toast('Conexión OK · modo '+(r.mode||'').toUpperCase(),'ok'); }
    catch(e){ toast('Falló: '+e.message,'err',5000); }
  }
  function saveSettingsSilent(){
    Store.setConfig({ workerUrl:$('#cfg_url').value.trim(), token:$('#cfg_token').value.trim(),
      accountId:$('#cfg_acct').value.trim(), bucketPrefix:($('#cfg_prefix').value.trim()||'lc-proj') });
    Store.setUser({ name:$('#cfg_user').value.trim()||'Desarrollador' });
  }
  function saveSettings(){ saveSettingsSilent(); closeModal(); refreshNav(); toast('Configuración guardada','ok'); }

  function openProject(id){ Store.setActive(id); setView('importer'); }

  /* ---- API pública ---- */
  return {
    render, setView, refreshNav, toast, modal, closeModal,
    go:setView,
    wizardNext, wizardBack, wizardAddMember, wizardRemoveMember, wizardCreate, previewBucket,
    addMemberNow, changeRole, dropMember, reprovision,
    openSettings, testConn, saveSettings, openProject,
    // helpers para importer.js
    _esc:esc, _toast:toast,
  };
})();
