/* ============================================================
   store.js — Estado de la Plataforma Central + persistencia.
   Fuente de verdad local (localStorage). El api.js sincroniza
   con el Worker de Cloudflare cuando está configurado (modo LIVE);
   en modo DEMO todo vive aquí.
   ============================================================ */
const Store = (() => {
  const LS_KEY   = 'lc_plataforma_central_v1';
  const CFG_KEY  = 'lc_pc_config_v1';

  let state = {
    projects: [],          // ver shape en Store.newProject()
    activeProjectId: null,
    user: { name:'Desarrollador', email:'', role:'bim-manager' },
  };

  let config = {
    workerUrl: '',         // p.ej. https://bim-hub.tu-cuenta.workers.dev
    token: '',             // bearer para el Worker
    accountId: '',         // Cloudflare account id (solo informativo en UI)
    bucketPrefix: 'lc-proj', // prefijo de nombres de bucket
  };

  function load(){
    try{ const raw = localStorage.getItem(LS_KEY); if(raw) state = {...state, ...JSON.parse(raw)}; }catch(e){}
    try{ const raw = localStorage.getItem(CFG_KEY); if(raw) config = {...config, ...JSON.parse(raw)}; }catch(e){}
  }
  function persist(){ localStorage.setItem(LS_KEY, JSON.stringify(state)); }
  function persistCfg(){ localStorage.setItem(CFG_KEY, JSON.stringify(config)); }

  /* ---- helpers de identidad ---- */
  function uid(prefix='p'){ return prefix+'_'+Date.now().toString(36)+Math.random().toString(36).slice(2,7); }

  /* Nombre de bucket válido para R2/S3: minúsculas, dígitos y guiones */
  function slugBucket(code){
    const base = (config.bucketPrefix||'lc-proj') + '-' + (code||'') ;
    return base.toLowerCase().replace(/[^a-z0-9-]/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'').slice(0,63);
  }

  /* ---- CRUD proyectos ---- */
  function newProject(data){
    const code = (data.code||'').trim() || ('PRJ'+Math.floor(Math.random()*9000+1000));
    return {
      id: uid('prj'),
      name: (data.name||'').trim(),
      code,
      client: (data.client||'').trim(),
      location: (data.location||'').trim(),
      description: (data.description||'').trim(),
      createdAt: new Date().toISOString(),
      createdBy: state.user.email || state.user.name,
      bucket: { name: slugBucket(code), provider:'cloudflare-r2', status:'none', endpoint:'', createdAt:'' },
      members: [],
      models: [],
    };
  }

  const api = {
    get state(){ return state; },
    get config(){ return config; },
    load,

    setUser(u){ state.user = {...state.user, ...u}; persist(); },
    setConfig(c){ config = {...config, ...c}; persistCfg(); },
    isLive(){ return !!(config.workerUrl && config.workerUrl.trim()); },

    projects(){ return state.projects; },
    getProject(id){ return state.projects.find(p => p.id === id) || null; },
    activeProject(){ return api.getProject(state.activeProjectId); },
    setActive(id){ state.activeProjectId = id; persist(); },

    addProject(data){
      const p = newProject(data);
      state.projects.unshift(p);
      state.activeProjectId = p.id;
      persist();
      return p;
    },
    updateProject(id, patch){
      const p = api.getProject(id); if(!p) return null;
      Object.assign(p, patch); persist(); return p;
    },
    removeProject(id){
      state.projects = state.projects.filter(p => p.id !== id);
      if(state.activeProjectId === id) state.activeProjectId = null;
      persist();
    },

    /* ---- miembros ---- */
    addMember(projectId, { email, name, role }){
      const p = api.getProject(projectId); if(!p) return null;
      email = (email||'').trim().toLowerCase();
      if(!email) return null;
      if(p.members.some(m => m.email === email)) return null; // sin duplicados
      const m = { email, name:(name||'').trim()||email.split('@')[0], role: role||'cliente', addedAt:new Date().toISOString() };
      p.members.push(m); persist(); return m;
    },
    updateMemberRole(projectId, email, role){
      const p = api.getProject(projectId); if(!p) return;
      const m = p.members.find(x => x.email===email); if(m){ m.role=role; persist(); }
    },
    removeMember(projectId, email){
      const p = api.getProject(projectId); if(!p) return;
      p.members = p.members.filter(m => m.email !== email); persist();
    },

    /* ---- modelos ---- */
    addModel(projectId, model){
      const p = api.getProject(projectId); if(!p) return null;
      const m = { id: uid('mdl'), status:'uploading', progress:0, uploadedAt:new Date().toISOString(),
                  uploadedBy: state.user.email||state.user.name, ...model };
      p.models.unshift(m); persist(); return m;
    },
    updateModel(projectId, modelId, patch){
      const p = api.getProject(projectId); if(!p) return;
      const m = p.models.find(x=>x.id===modelId); if(m){ Object.assign(m,patch); persist(); }
    },
    removeModel(projectId, modelId){
      const p = api.getProject(projectId); if(!p) return;
      p.models = p.models.filter(x=>x.id!==modelId); persist();
    },

    persist,
    slugBucket,
    uid,
  };
  return api;
})();
