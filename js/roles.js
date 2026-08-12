/* ============================================================
   roles.js — Catálogo de roles del CDE (Common Data Environment)
   Cada rol define su alcance de permisos sobre el bucket del proyecto.
   Permisos: view (ver modelos) · edit (subir/editar su disciplina)
             · manage (administrar proyecto/miembros/bucket)
   ============================================================ */
const ROLES = [
  { id:'bim-manager',   label:'BIM Manager',        color:'#3b82f6', disc:'Coordinación', perms:['view','edit','manage'] },
  { id:'coordinador',   label:'Coordinador BIM',    color:'#6366f1', disc:'Coordinación', perms:['view','edit','manage'] },
  { id:'arquitectura',  label:'Arquitectura',       color:'#a855f7', disc:'ARQ',          perms:['view','edit'] },
  { id:'estructura',    label:'Estructural',        color:'#ef4444', disc:'EST',          perms:['view','edit'] },
  { id:'electrico',     label:'Eléctrico',          color:'#f59e0b', disc:'ELE',          perms:['view','edit'] },
  { id:'hidrosanitario',label:'Hidrosanitario',     color:'#06b6d4', disc:'HID',          perms:['view','edit'] },
  { id:'gas',           label:'Gas',                color:'#eab308', disc:'GAS',          perms:['view','edit'] },
  { id:'mecanico',      label:'Mecánico / HVAC',    color:'#14b8a6', disc:'MEC',          perms:['view','edit'] },
  { id:'constructor',   label:'Constructor',        color:'#22c55e', disc:'Obra',         perms:['view','edit'] },
  { id:'cliente',       label:'Cliente / Viewer',   color:'#8b98a9', disc:'—',            perms:['view'] },
];

const ROLE_MAP = Object.fromEntries(ROLES.map(r => [r.id, r]));

function roleById(id){ return ROLE_MAP[id] || ROLES[ROLES.length-1]; }
function roleColor(id){ return roleById(id).color; }
function roleCan(id, perm){ return roleById(id).perms.includes(perm); }
function initials(nameOrEmail){
  const s = (nameOrEmail||'').trim();
  if(!s) return '?';
  const parts = s.replace(/@.*/,'').split(/[.\s_-]+/).filter(Boolean);
  return (parts[0][0] + (parts[1]?parts[1][0]:'')).toUpperCase();
}
