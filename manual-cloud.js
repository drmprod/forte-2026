/* Integration with the existing manual's state. */
window.ForteManual=async function(subject,init){
 const F=Forte,s=F.session();if(!s||s.profile?.role!=='student'){location.replace('index.html');return;}
 const account=s.user.id; let record=F.getRecord(subject), running=false,timer,stopped=false,changed=false;let stateAccessor,apply;
 const status=t=>{const el=document.getElementById('saveStatus');if(el)el.textContent=t};
 const sameAccount=()=>F.uid()===account;
 const withName=state=>{const profile=F.session()?.profile||s.profile;return {...state,fields:{...state.fields,name:profile.first_name+' '+profile.last_name},photos:{...state.photos}}};
 try{if(navigator.onLine){await F.refreshProfile();if(!F.session().assigned.includes(subject)){location.replace('index.html');return;}const remote=await F.serverRecord(subject);record={state:{...record.state,...F.merge(F.clean(record.base),F.clean(record.state),remote.data,F.resolveConflict)},base:remote.data,revision:remote.revision};F.putRecord(subject,record);}}catch(e){if(e.status===401||e.status===403){alert('No se pudo verificar la sesión. Volvé a ingresar.');location.replace('index.html');return;}console.warn('Inicio sin sincronización',e);}
 if(!F.session()?.assigned?.includes(subject)){location.replace('index.html');return;}
 function persist(state){if(stopped||!sameAccount())return false;const next={...record,state:withName(state)};if(!F.eq(F.clean(record.state),F.clean(next.state)))changed=true;record=next;let ok=true;try{F.putRecord(subject,record);status(F.pending(record)?(navigator.onLine?'Pendiente de sincronizar':'Sin conexión · guardado local'):'Sin cambios pendientes');}catch{ok=false;status('Sin espacio local; exportá una copia');}clearTimeout(timer);if(navigator.onLine&&F.pending(record))timer=setTimeout(sync,900);return ok;}
 async function sync(){if(running||stopped||!sameAccount()||!navigator.onLine||!stateAccessor)return;running=true;changed=false;try{status('Sincronizando…');const current=await F.refreshProfile();if(!sameAccount()||stopped)return;if(!current.assigned.includes(subject)){const e=Error('Acceso denegado');e.status=403;throw e;}const snapshot=structuredClone(record);let out;
  if(F.pending(snapshot))out=await F.saveRemote(subject,snapshot);else out=await F.serverRecord(subject);
  if(!sameAccount()||stopped)return;const now=stateAccessor();const merged=F.merge(F.clean(snapshot.state),F.clean(now),out.data,F.resolveConflict);const next=withName({...now,...merged});record={state:withName(next),base:out.data,revision:out.revision};try{F.putRecord(subject,record)}catch{status('Sin espacio local; exportá una copia');}
  if(!F.eq(F.clean(now),F.clean(next))){apply(next)}status(F.pending(record)?'Pendiente de sincronizar':'Guardado en servidor');
 }catch(e){if(e.status===403){status('Acceso bloqueado · cambios locales');return;}status('Pendiente · '+(e.status===401?'sesión vencida':e.status===403?'acceso denegado':'reintentar'));}finally{running=false;if(changed){changed=false;if(F.pending(record))timer=setTimeout(sync,1200)}}}
 // Shared reading preference, scoped to the signed-in account on this device.
 const themeKey='forte-reading-theme-v1-'+account;
 const readTheme=()=>{try{const value=localStorage.getItem(themeKey);return value==='dark'||value==='light'?value:null}catch{return null}};
 const style=document.createElement('style');
 style.textContent=`
 @media screen {
 .top #theme{display:inline-flex;align-items:center;justify-content:center;flex:none;width:44px;height:44px;min-width:44px;font-size:1.3rem;line-height:1;padding:6px}
 body.dark .top{background:#132c26}
 }
 @media screen and (max-width:800px){
 .top{flex-wrap:wrap;gap:6px}
 .top .brand{flex:1 1 100px}
 .top #menu{order:0}.top .brand{order:1}.top #theme{order:2}.top #home{order:3}
 .top .save{order:4;display:block;flex:1 1 50%;max-width:none;white-space:normal}
 .top .forte-sync-button{order:5;flex:none}
 }
 @media screen and (max-width:370px){.top{padding-left:8px;padding-right:8px}.top .brand{flex-basis:80px}.top #home{min-width:44px;padding:6px}}
 `;
 document.head.append(style);
 let lastTheme=readTheme()||record.state.theme||'light';
 init({...withName(record.state),theme:lastTheme},state=>{
  if(state.theme!==lastTheme&&(state.theme==='light'||state.theme==='dark')){
   lastTheme=state.theme;try{localStorage.setItem(themeKey,lastTheme)}catch{}
  }
  return persist(state);
 },(get,update)=>{stateAccessor=get;apply=update;});
 const themeButton=document.getElementById('theme');
 if(themeButton){
  const updateThemeButton=()=>{const dark=document.body.classList.contains('dark');themeButton.textContent=dark?'☀':'☾';themeButton.title=dark?'Activar modo claro':'Activar modo oscuro';themeButton.setAttribute('aria-label',themeButton.title);themeButton.setAttribute('aria-pressed',String(dark))};
  new MutationObserver(updateThemeButton).observe(document.body,{attributes:true,attributeFilter:['class']});
  updateThemeButton();
 }
 const btn=document.createElement('button');btn.textContent='Sincronizar';btn.type='button';btn.classList.add('forte-sync-button');btn.onclick=sync;btn.style.cssText='font-size:.75rem;padding:4px 8px;min-height:32px';const statusEl=document.getElementById('saveStatus');statusEl?.after(btn);
 const feedback=document.createElement('details');feedback.style.cssText='padding:12px;background:var(--surface,#fff);border:1px solid var(--line,#ccc);margin:12px auto;max-width:800px;color:var(--ink,inherit)';feedback.innerHTML='<summary>Devoluciones del profesor</summary><div></div>';document.querySelector('main')?.prepend(feedback);if(!feedback.isConnected)document.getElementById('content')?.before(feedback);
 feedback.addEventListener('toggle',async()=>{if(!feedback.open)return;const box=feedback.querySelector('div');box.textContent='Consultando…';try{const [comments,grades]=await Promise.all([F.table('feedback','subject=eq.'+subject+'&student_id=eq.'+account),F.table('grades','subject=eq.'+subject+'&student_id=eq.'+account)]);box.replaceChildren();for(const x of comments){const p=document.createElement('p');p.textContent=x.activity+': '+x.comment;box.append(p)}if(grades[0]){const p=document.createElement('p');p.textContent='Estado: '+({pending:'Pendiente',continue:'Continúa intensificando',accredited:'Acreditada'}[grades[0].status])+(grades[0].grade?' · Nota: '+grades[0].grade:'')+' · '+grades[0].notes;box.append(p)}if(!box.childNodes.length)box.textContent='Sin devoluciones todavía.'}catch{box.textContent='No se pudieron consultar las devoluciones. Volvé a intentar con conexión.'}});
 addEventListener('online',sync);addEventListener('storage',e=>{if(!sameAccount()){stopped=true;location.replace('index.html')}});setInterval(sync,30000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')sync()});sync();
};
