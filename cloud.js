/* FORTE: Auth + API, no private key in browser. */
window.Forte=(()=>{
 const url='https://jxvnmnapwrhkcymfhwdy.supabase.co', apiKey='sb_publishable_wf024Eog-FVPBtM6Iafb0w__LkL68w-', storageKey='forte-cloud-session-v2';
 const subjects={cn1:'Ciencias Naturales 1.º',bio2:'Biología 2.º',fq2:'Fisicoquímica 2.º',fq3:'Fisicoquímica 3.º',bio3:'Biología 3.º',fis4:'Introducción a la Física 4.º',bio4:'Biología 4.º',sal4:'Salud y Adolescencia 4.º'};
 const norm=s=>String(s).trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').toLowerCase();
 const read=(key,fallback=null)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
 const write=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
 const session=()=>read(storageKey); const setSession=s=>write(storageKey,s); const uid=()=>session()?.user?.id;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 async function request(path,{method='GET',body,token,prefer}={}){
  const headers={apikey:apiKey};if(token)headers.Authorization='Bearer '+token;if(body!==undefined)headers['Content-Type']='application/json';if(prefer)headers.Prefer=prefer;
  const response=await fetch(url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(20000)});
  const txt=await response.text();let data=null;try{data=JSON.parse(txt)}catch{data=txt}
  if(!response.ok){const error=new Error(data?.message||data?.msg||data?.error_description||data?.error||'Error '+response.status);error.status=response.status;throw error}return data;
 }
 let refreshing;
 async function token(){
  let s=session();if(!s)throw Error('Iniciá sesión');if(s.expires_at>Date.now()/1000+60)return s.access_token;
  if(!refreshing){const refresh=async()=>{s=session();if(!s)throw Error('Iniciá sesión');if(s.expires_at>Date.now()/1000+60)return s.access_token;
   const a=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:s.refresh_token}});
   if(session()?.user.id!==s.user.id)throw Error('La sesión cambió');setSession({...a,expires_at:a.expires_at||Date.now()/1000+a.expires_in,profile:s.profile,assigned:s.assigned});return a.access_token;};
   refreshing=(navigator.locks?navigator.locks.request('forte-auth-refresh',refresh):refresh()).finally(()=>refreshing=null);
  }return refreshing;
 }
 async function authRequest(path,opts={}){return request(path,{...opts,token:await token()})}
 const table=(name,query='',opts={})=>authRequest('/rest/v1/forte_'+name+(query?'?'+query:''),opts);
 const rpc=(name,body)=>authRequest('/rest/v1/rpc/forte_'+name,{method:'POST',body});
 async function signIn({first,last,code,email,password,teacher=false}){
  if(session())throw Error('Cerrá la sesión anterior primero');
  if(!teacher){code=String(code).toLowerCase().replace(/\s/g,'');if(!/^[a-f0-9]{12}-[a-f0-9]{20}$/.test(code))throw Error('Código personal inválido');email='alumno-'+code.split('-')[0]+'@forte.example';password=code;}
  const s=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
  try{const p=(await request('/rest/v1/forte_profiles?id=eq.'+s.user.id,{token:s.access_token}))[0];if(p?.role==='student'&&p.account_status&&p.account_status!=='active')throw Error('Cuenta deshabilitada o archivada');if(!p||p.role!==(teacher?'teacher':'student')||(!teacher&&(norm(first)!==norm(p.first_name)||norm(last)!==norm(p.last_name))))throw Error('Los datos de acceso no coinciden');
   const assigned=p.role==='student'?(await request('/rest/v1/forte_enrollments?select=subject&student_id=eq.'+s.user.id,{token:s.access_token})).map(x=>x.subject):[];
   setSession({...s,expires_at:s.expires_at||Date.now()/1000+s.expires_in,profile:p,assigned});return p;
  }catch(e){try{await request('/auth/v1/logout?scope=local',{method:'POST',token:s.access_token})}catch{}throw e;}
 }
 async function refreshProfile(){const s=session();if(!s)throw Error('Iniciá sesión');const p=(await table('profiles','id=eq.'+s.user.id))[0];if(!p||(p.role==='student'&&p.account_status&&p.account_status!=='active')){const e=Error('Cuenta deshabilitada, archivada o eliminada');e.status=403;throw e;}const assigned=p.role==='student'?(await table('enrollments','select=subject&student_id=eq.'+s.user.id)).map(x=>x.subject):[];const latest=session();if(latest?.user.id!==s.user.id)throw Error('La sesión cambió');setSession({...latest,profile:p,assigned});return session()}
 const localKey=(subject,id=uid())=>'forte-cloud-'+id+'-'+subject+'-v2';
 const blank=()=>({fields:{},photos:{},last:'home',theme:'light',font:1.06});
 const clean=data=>({fields:Object.fromEntries(Object.entries(data?.fields||{}).filter(([k,v])=>/^(?:answer:[1-9][A-E]|(?:check|review|read):[1-9]\.[1-3]|doubt:[1-9])$/.test(k)&&(typeof v==='string'||typeof v==='boolean'))),photos:Object.fromEntries(Object.entries(data?.photos||{}).filter(([k,v])=>/^[1-9][A-E]$/.test(k)&&typeof v==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v))),last:/^[1-9](?:\.[1-3]|a)$/.test(data?.last)?data.last:'home'});
 const stable=v=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
 const eq=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
 const pending=record=>!!record&&!eq(clean(record.state),clean(record.base));
 function getRecord(subject){return read(localKey(subject),{state:blank(),base:clean(blank()),revision:0})}
 function putRecord(subject,record){write(localKey(subject),record)}
 // Three-way merge: distinct fields combine; conflicts require an explicit choice.
 function merge(base,local,remote,resolve){const result={fields:{},photos:{},last:remote.last};for(const group of ['fields','photos']){const b=base[group]||{},l=local[group]||{},r=remote[group]||{};for(const k of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){let value;if(eq(l[k],b[k]))value=r[k];else if(eq(r[k],b[k])||eq(l[k],r[k]))value=l[k];else value=resolve(group,k,l[k],r[k]);if(value!==undefined)result[group][k]=value;}}result.last=local.last!==base.last?local.last:remote.last;return result}
 function resolveConflict(group,k,l,r){const desc=group==='photos'?'Imagen '+k:k;const display=v=>group==='photos'?(v?'[Imagen adjunta]':'[Sin imagen]'):String(v??'[Sin respuesta]').slice(0,600);return confirm('Conflicto en '+desc+'\n\nEste dispositivo: '+display(l)+'\n\nServidor: '+display(r)+'\n\nAceptar = conservar este dispositivo. Cancelar = usar el servidor.')?l:r}
 async function serverRecord(subject){const rows=await table('work','select=data,revision&subject=eq.'+subject+'&student_id=eq.'+uid());if(!rows[0]){const s=await refreshProfile();if(!s.assigned.includes(subject)){const e=Error('Acceso denegado');e.status=403;throw e;}}return rows[0]?{revision:rows[0].revision,data:clean(rows[0].data)}:{revision:0,data:clean(blank())}}
 async function saveRemote(subject,record){let base=clean(record.base),local=clean(record.state),rev=record.revision;for(let i=0;i<5;i++){
  if(eq(base,local))return {revision:rev,data:local};const out=await rpc('save',{p_subject:subject,p_revision:rev,p_data:local});if(out.ok)return {revision:out.revision,data:clean(out.data)};const remote=clean(out.data);local=merge(base,local,remote,resolveConflict);base=remote;rev=out.revision;
 }throw Error('Hay cambios simultáneos. Reintentá la sincronización.');}
 async function flush(subject){let record=getRecord(subject);if(!pending(record))return;const out=await saveRemote(subject,record);const latest=getRecord(subject);const combined=merge(clean(record.state),clean(latest.state),out.data,resolveConflict);putRecord(subject,{state:{...latest.state,...combined},base:out.data,revision:out.revision});}
 async function signOut(){const s=session();if(!s)return;const dirty=Object.keys(subjects).filter(k=>pending(getRecord(k)));if(dirty.length){try{for(const k of dirty)await flush(k)}catch{}if(dirty.some(k=>pending(getRecord(k)))){alert('Hay trabajo pendiente. Conectate y sincronizá, o exportá una copia antes de cerrar sesión.');if(!confirm('¿Cerrar sesión y borrar de este dispositivo los cambios que aún no llegaron al servidor?'))return false;}}
  try{await authRequest('/auth/v1/logout?scope=local',{method:'POST'})}catch{}for(const k of Object.keys(subjects))localStorage.removeItem(localKey(k,s.user.id));localStorage.removeItem(storageKey);location.replace('index.html');return true;}
 return {subjects,esc,session,uid,table,rpc,authRequest,signIn,signOut,refreshProfile,localKey,blank,clean,eq,pending,getRecord,putRecord,merge,resolveConflict,serverRecord,saveRemote,flush};
})();
