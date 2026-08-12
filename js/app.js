/* ============================================================
   app.js — Bootstrap y enrutado de la Plataforma Central.
   ============================================================ */
(function(){
  Store.load();

  // Semilla de un proyecto de ejemplo en la primera visita (solo DEMO).
  if(!Store.projects().length && !localStorage.getItem('lc_pc_seeded')){
    const p = Store.addProject({
      name:'Torre Norte — Etapa 1', code:'TN-E1',
      client:'Constructora Andina', location:'Cali, Colombia',
      description:'Proyecto de ejemplo generado automáticamente.'
    });
    Store.addMember(p.id,{ email:'bim@lifecity.com.co', name:'Juan Barona', role:'bim-manager' });
    Store.addMember(p.id,{ email:'ana@lifecity.com.co', name:'Ana Ruiz', role:'electrico' });
    Store.addMember(p.id,{ email:'carlos@lifecity.com.co', name:'Carlos Díaz', role:'hidrosanitario' });
    Store.updateProject(p.id,{ bucket:{ name:Store.slugBucket('TN-E1'), provider:'cloudflare-r2',
      status:'ready', endpoint:'https://<account>.r2.cloudflarestorage.com/lc-proj-tn-e1',
      createdAt:new Date().toISOString(), demo:true }});
    Store.setActive(null);
    localStorage.setItem('lc_pc_seeded','1');
  }

  // Navegación lateral
  document.querySelectorAll('.nav-item').forEach(btn=>{
    btn.addEventListener('click',()=>{ if(!btn.disabled) UI.go(btn.dataset.view); });
  });
  document.getElementById('btnSettings').addEventListener('click', UI.openSettings);

  // Ping inicial para fijar el badge de modo
  Api.ping().catch(()=>{});

  UI.render();
})();
