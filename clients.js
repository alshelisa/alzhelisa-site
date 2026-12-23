import {db} from './fb.js';
import {attachPhoneMask,formatPhone,validPhone} from './phone.js';
import {collection,doc,onSnapshot,runTransaction,setDoc,serverTimestamp,getDocsFromServer,query,where} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {status as courseStatus,totals as courseTotals} from './course-model.js';
import {financeRows} from './finance.js?v=6.28';

export function clientPhone(raw){
 const d=String(raw??'').replace(/\D/g,'');
 if(/^\d{10}$/.test(d))return '+7'+d;
 return /^[78]\d{10}$/.test(d)?'+7'+d.slice(1):'';
}
const phoneLabel=p=>{const c=clientPhone(p);return c?formatPhone(c):p||'—';};
const clean=(s,n)=>String(s??'').trim().slice(0,n);
const norm=s=>String(s??'').toLocaleLowerCase('ru').replaceAll('ё','е').trim().replace(/\s+/g,' ');
const fullClientName=c=>[c.lastName,c.name,c.patronymic].filter(Boolean).join(' ');
const compareClients=(a,b)=>fullClientName(a).localeCompare(fullClientName(b),'ru')||a.id.localeCompare(b.id);
const initials=name=>name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const matches=(c,term)=>!term||norm(fullClientName(c)).includes(norm(term))||(
 /^\+?[\d() .-]+$/.test(term)&&!!term.replace(/\D/g,'')&&
 (clientPhone(term)?c.phone===clientPhone(term):c.phone?.replace(/\D/g,'').includes(term.replace(/\D/g,''))));
const key=(kind,id)=>kind+'_'+id;
const ms=t=>t?.toMillis?.()??0;
const dateOf=t=>ms(t)?new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Yekaterinburg'}).format(ms(t)):'';
const born=b=>b?b.split('-').reverse().join('.'):'';
const statuses={unknown:'Не уточняли',none:'Клиент сообщил, что нет',reported:'Клиент сообщил, что есть'};
const stateLabels={new:'Ожидает подтверждения',confirmed:'Подтверждена',completed:'Выполнен',cancelled:'Отменён'};
const money=n=>Number(n||0).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
function el(tag,text,cls){
 const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;
}
function btn(label,handler,cls='ghost'){
 const e=el('button',label,cls);e.type='button';e.onclick=handler;return e;
}
const row=(...child)=>{const e=el('div',null,'client-headline');e.append(...child);return e;};
const box=(...child)=>{const e=el('section',null,'box client-box');e.append(...child);return e;};
const badge=(label,cls='confirmed')=>el('span',label,'badge '+cls);
const input=(type,value='',max=100)=>{
 const e=el('input');e.type=type;e.value=value;e.maxLength=max;return e;
};
const field=(text,control)=>{const f=el('label',text);f.append(control);return f;};
function area(value,max){
 const e=el('textarea');e.value=value||'';e.rows=4;e.maxLength=max;return e;
}

export function birthdaysOnDay(profiles,day){
 if(!Number.isInteger(day))return [];
 const date=new Date(day*86400000);
 if(!Number.isFinite(+date))return [];
 const monthDay=date.toISOString().slice(5,10);
 return Array.from(profiles).filter(p=>{
  if(typeof p.birth!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(p.birth)||p.birth.slice(5)!==monthDay)return false;
  const birth=new Date(p.birth+'T00:00:00Z');
  return Number.isFinite(+birth)&&birth.toISOString().slice(0,10)===p.birth;
 }).sort(compareClients).map(c=>({id:c.id,name:fullClientName(c)}));
}

const emptyStats=()=>({visits:0,cents:0,missing:0,latestVisitDay:null});
export function clientStatisticsIndex(records,linkId,offset,parentDeleting,onlyId=null){
 const linked={}, stats=new Map(), visited=new Set();
 function entry(id){
  if(!stats.has(id))stats.set(id,emptyStats());
  return stats.get(id);
 }
 for(const kind of ['bookings','courses','certificates']){
  linked[kind]=(records[kind]||[]).filter(d=>{
   if(!d?.id||d.deletedAt!=null||d.deletePhase)return false;
   const id=linkId(kind,d.id);
   if(!id||(onlyId!==null&&id!==onlyId)||(kind==='bookings'&&parentDeleting(d)))return false;
   if(kind==='bookings'&&d.status==='completed'&&!visited.has(d.id)){
    visited.add(d.id);
    const client=entry(id);client.visits++;
    // Calendar day of the visit, not the date an admin changed its status.
    if(Number.isInteger(d.day)&&d.day>=0&&d.day<=2932896&&
       (client.latestVisitDay===null||d.day>client.latestVisitDay))client.latestVisitDay=d.day;
   }
   return true;
  });
 }
 const {rows,unpriced}=financeRows(linked,offset);
 for(const r of rows)entry(linkId(r.kind,r.id)).cents+=r.cents;
 for(const r of unpriced)entry(linkId(r.kind,r.id)).missing++;
 return stats;
}
export function clientStatistics(records,id,linkId,offset,parentDeleting){
 return clientStatisticsIndex(records,linkId,offset,parentDeleting,id).get(id)||emptyStats();
}
export function sortClientCatalog(entries,sort,stats){
 const adjustment=sort==='high'?-1:sort==='low'?1:0;
 const cents=p=>stats?.get(p.id)?.cents??0;
 return [...entries].sort((a,b)=>(adjustment&&stats?adjustment*(cents(a)-cents(b)):0)||
  compareClients(a,b));
}

export function clientPanel(env){
 const host=env.host,listTools=env.tools,search=env.search,sort=env.sort;
 const clientCol=collection(db,'clients'),linkCol=collection(db,'clientLinks');
 let profiles=new Map(),links=new Map(),stops=[],detailStop=null,detailData=null;
 let current=null,tab='overview',workspace='salon',clubOrigin='members',stateFilter='completed',kindFilter='all',generation=0,active=false;
 let serverProfiles=false,serverLinks=false,loadError='',dialog=null,leavePrompt=null,pendingDb=false;
 const authenticated=()=>env.authorized();
 const usable=()=>authenticated()&&serverProfiles&&serverLinks;
 const ref=id=>doc(clientCol,id);
 const notesCol=id=>collection(ref(id),'notes');
 const healthRef=id=>doc(ref(id),'private','health');
 const linkId=(kind,id)=>links.get(key(kind,id))?.clientId||null;
 function dismiss(value){
  if(!dialog)return;
  const d=dialog;dialog=null;d.ret=value;d.node.close();
 }
 function modal(title,inline=false){
  if(dialog)dismiss(null);
  const node=el('dialog',null,inline?'client-dialog client-inline':'client-dialog'),content=el('div',null,'client-fields');
  const heading=el('h2',title,'section-title');node.setAttribute('aria-label',title);
  const message=el('p',null,'msg');message.setAttribute('role','status');
  node.append(heading,content,message);
  (inline?env.editor:document.body).append(node);
  let resolve;const result=new Promise(r=>resolve=r);
  const d={node,content,message,result,ret:null,lock:false,inline,form:null,initial:null,afterSave:null};
  dialog=d;
  node.addEventListener('cancel',e=>{
   e.preventDefault();if(d.lock)return;
   if(d.inline)requestLeave(()=>{});else dismiss(null);
  });
  node.addEventListener('close',()=>{
   node.remove();if(dialog===d)dialog=null;resolve(d.ret);
   if(d.inline&&active&&authenticated())render();
  },{once:true});
  if(inline)node.show();else node.showModal();
  return d;
 }
 function values(d){
  return d.form?JSON.stringify([...d.form.querySelectorAll('input,textarea,select')].map(n=>n.value)):null;
 }
 function rememberForm(d,form){
  d.form=form;d.initial=values(d);
  if(d.inline&&active)render();
 }
 function requestLeave(proceed){
  if(!authenticated())return;
  const d=dialog;
  if(!d){if(tab==='club'&&env.club)env.club.requestLeave(proceed);else proceed();return;}
  // Create/link dialogs are modal and keep their own cancel buttons.
  if(!d.inline||d.lock||leavePrompt)return;
  if(values(d)===d.initial){dismiss(null);proceed();return;}
  const ask=el('dialog',null,'client-dialog');
  ask.setAttribute('aria-label','Несохранённые изменения');
  const actions=el('div',null,'actions');
  let follow=null;
  const close=mode=>{follow=mode;ask.close();};
  actions.append(btn('Остаться',()=>close(null)),btn('Выйти без сохранения',()=>close('discard'),'danger'),btn('Сохранить',()=>close('save'),''));
  ask.append(el('h2','Сохранить изменения?','section-title'),el('p','Изменения в карточке ещё не сохранены.'),actions);
  leavePrompt=ask;document.body.append(ask);
  ask.addEventListener('close',()=>{
   ask.remove();if(leavePrompt===ask)leavePrompt=null;
   if(dialog!==d||!authenticated())return;
   if(follow==='discard'){dismiss(null);proceed();}
   if(follow==='save'){
    d.afterSave=proceed;d.form?.requestSubmit();
    if(!d.lock)d.afterSave=null;
   }
  },{once:true});
  ask.showModal();actions.firstChild.focus();
 }
 async function action(d,work,success){
  if(d.lock||dialog!==d)return;
  d.lock=true;d.message.textContent='Сохраняю…';
  const controls=[...d.content.querySelectorAll('input,textarea,select,button')].map(n=>[n,n.disabled]);
  controls.forEach(([n])=>n.disabled=true);
  try{
   const data=await work();
   if(dialog===d){
    const onward=d.afterSave;d.afterSave=null;
    dismiss(data);success?.(data);onward?.();
   }
  }
  catch(e){if(dialog===d){d.afterSave=null;d.message.textContent=e.message||'Не удалось сохранить изменения.';}}
  finally{d.lock=false;controls.forEach(([n,disabled])=>n.disabled=disabled);}
 }
 function setDetail(){
  detailStop?.();detailStop=null;detailData=null;
  if(!active||!current||!authenticated()||!['health','notes'].includes(tab))return;
  const id=current,mode=tab,seq=generation;
  const cb=s=>{
   if(seq!==generation||id!==current||tab!==mode||!active)return;
   if(s.metadata.fromCache){detailData={error:'Нет подтверждённого ответа сервера. Проверьте соединение.'};render();return;}
   detailData=mode==='health'?(s.data()??{}):s.docs.map(d=>({...d.data(),id:d.id}));
   render();
  };
  const error=()=>{if(seq===generation&&id===current&&tab===mode&&active){detailData={error:'Не удалось загрузить данные. Проверьте доступ.'};render();}};
  detailStop=onSnapshot(mode==='health'?healthRef(id):notesCol(id),{includeMetadataChanges:true},cb,error);
 }
 function sections(shown){
  if(shown===active)return;
  active=shown;
  if(shown){render();setDetail();}
  else{detailStop?.();detailStop=null;detailData=null;host.replaceChildren();}
 }
 function reset(){
  generation++;stops.forEach(f=>f());stops=[];detailStop?.();detailStop=null;
  if(leavePrompt){leavePrompt.close();leavePrompt=null;}
  if(dialog)dismiss(null);env.editor.replaceChildren();
  profiles.clear();links.clear();search.value='';if(sort)sort.value='name';serverProfiles=serverLinks=false;
  current=null;tab='overview';workspace='salon';clubOrigin='members';stateFilter='completed';kindFilter='all';detailData=null;active=false;loadError='';pendingDb=false;
  host.replaceChildren();
 }
 function start(){
  if(!authenticated()||stops.length)return;
  const startGen=generation;
  function watch(col,dest){
   return onSnapshot(col,{includeMetadataChanges:true},s=>{
    if(startGen!==generation||!authenticated())return;
    if(s.metadata.fromCache){
     if(dest==='profile')serverProfiles=false;else serverLinks=false;
    }else{
     const data=new Map(s.docs.map(doc=>[doc.id,{...doc.data(),id:doc.id}]));
     if(dest==='profile'){profiles=data;serverProfiles=true;}else{links=data;serverLinks=true;}
     if(usable())loadError='';
    }
    if(active)render();env.onLinks?.();env.club?.onClients();
   },()=>{
    if(startGen!==generation)return;
    loadError='Раздел «Клиенты» недоступен. Проверьте соединение и правила доступа.';
    if(dest==='profile'){serverProfiles=false;profiles.clear();}else{serverLinks=false;links.clear();}
    if(active)render();env.onLinks?.();env.club?.onClients();
   });
  }
  stops.push(watch(clientCol,'profile'),watch(linkCol,'link'));
 }
 function view(id,options={}){
  if(!authenticated())return;
  if(id&&profiles.has(id)){current=id;tab=options.tab||'overview';workspace=options.workspace||'salon';clubOrigin=options.origin||'members';stateFilter='completed';kindFilter='all';}
  env.show(workspace,clubOrigin);render();setDetail();
  host.querySelector('h2')?.focus({preventScroll:true});
 }
 function all(){
  const origin=clubOrigin,fromClub=workspace==='club';
  current=null;tab='overview';workspace='salon';setDetail();if(fromClub){env.returnClub(origin);return}render();
  search.focus();
 }
 function tabTo(name){tab=name;setDetail();render();host.querySelector('[aria-current="page"]')?.focus();}
 function sayError(e){
  if(active){const n=el('p',e?.message||'Не удалось сохранить.','msg err');host.prepend(n);}
 }
 async function writeLink(source,id,{expected=null,profile=null}={}){
  if(!usable())throw Error('Не удалось сверить карточки клиентов с сервером. Попробуйте позже.');
  if(!['bookings','courses','certificates'].includes(source.kind)||!/^[A-Za-z0-9_-]{1,100}$/.test(source.id))
    throw Error('Эта запись недоступна для привязки.');
  const target=doc(linkCol,key(source.kind,source.id)),from=doc(db,source.kind,source.id),to=ref(id);
  const seq=generation;
  const linked=await runTransaction(db,async tx=>{
   const [orig,old,dest]=await Promise.all([tx.get(from),tx.get(target),tx.get(to)]);
   if(!orig.exists()||orig.data().deletedAt||orig.data().deletePhase)throw Error('Запись больше недоступна.');
   if(profile?dest.exists():!dest.exists())throw Error('Карточка клиента изменилась. Выберите её заново.');
   const found=old.data()?.clientId||null;
   if(found===id&&!profile)return id;
   if(found!==expected)throw Error('Эту запись уже привязали в другом окне. Откройте её заново.');
   if(profile)tx.set(to,{...profile,pin:'',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
   tx.set(target,{kind:source.kind,sourceId:source.id,clientId:id,updatedAt:serverTimestamp()});
   return id;
  });
  if(seq===generation&&authenticated()){
   if(profile)profiles.set(id,{...profile,pin:'',id});
   links.set(target.id,{kind:source.kind,sourceId:source.id,clientId:id});
   env.onLinks?.();if(active)render();
  }
  return linked;
 }
 function profileEditor({existing=null,source=null,prefill=null,expected=null,showSaved=false}={}){
  const subject=existing?'Редактировать карточку':'Новая карточка клиента';
  const d=modal(subject,!!existing&&!source),form=el('form',null,'client-fields');
  const name=input('text',existing?.name??source?.name??prefill?.name??'',100),phone=input('tel',existing?.phone??source?.phone??prefill?.phone??'',32),birth=input('date',existing?.birth??'');
  attachPhoneMask(phone);
  const lastName=input('text',existing?.lastName??'',100),patronymic=input('text',existing?.patronymic??'',100);
  name.required=phone.required=true;birth.max=new Date().toISOString().slice(0,10);
  const names=el('div',null,'client-name-fields');
  names.append(field('Фамилия',lastName),field('Имя',name),field('Отчество',patronymic));
  form.append(names,field('Телефон',phone),field('Дата рождения (необязательно)',birth));
  const foot=el('div',null,'actions');const saveBtn=el('button',source?'Создать карточку и привязать':'Сохранить','');saveBtn.type='submit';
  foot.append(btn(source?'Привязать позже':'Отмена',()=>{if(d.inline)requestLeave(()=>{});else dismiss(null);}),saveBtn);form.append(foot);d.content.append(form);
  form.onsubmit=e=>{
   e.preventDefault();
   const data={lastName:clean(lastName.value,100),name:name.value===existing?.name?existing.name:clean(name.value,100),patronymic:clean(patronymic.value,100),phone:clientPhone(phone.value),birth:birth.value};
   if(data.name.length<2||!validPhone(phone.value)||!data.phone){d.message.textContent='Введите имя и полный номер телефона.';return;}
   if(fullClientName(data).length>100){d.message.textContent='Фамилия, имя и отчество вместе должны занимать не больше 100 символов.';return;}
   if(data.birth&&(!/^\d{4}-\d{2}-\d{2}$/.test(data.birth)||data.birth>birth.max)){d.message.textContent='Проверьте дату рождения.';return;}
   if(!usable()){d.message.textContent='Нет подтверждённого ответа Firebase. Попробуйте позже.';return;}
   const dup=[...profiles.values()].find(c=>c.id!==existing?.id&&c.phone===data.phone&&norm(fullClientName(c))===norm(fullClientName(data)));
   if(dup){d.message.textContent='Уже есть карточка с таким именем и телефоном. Проверьте существующую карточку.';return;}
   const samePhone=[...profiles.values()].find(c=>c.id!==existing?.id&&c.phone===data.phone);
   if(samePhone&&!d.lock&&!confirm('Этот телефон уже есть в другой карточке. Сохранить отдельно?'))return;
   action(d,async()=>{
    const id=existing?.id||doc(clientCol).id,seq=generation;
    if(source)return writeLink(source,id,{expected,profile:data});
    if(existing){if(env.club)await env.club.saveProfile(id,data);else await setDoc(ref(id),{...data,updatedAt:serverTimestamp()},{merge:true});}
    else await setDoc(ref(id),{...data,pin:'',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
    if(seq===generation&&authenticated()){profiles.set(id,{...existing,...data,pin:existing?.pin??'',id});env.club?.onClients();}
    return id;
   },id=>{if(showSaved)view(id);else if(active)render();});
  };
  rememberForm(d,form);name.focus();return d.result;
 }
 function picker(source,change=false){
  if(!authenticated())return Promise.resolve(null);
  if(!usable()){
   start();
   const d=modal('Привязать к клиенту');
   d.content.append(el('p',loadError||'Ещё не удалось сверить карточки с сервером.'),btn('Закрыть',()=>dismiss(null)));
   return d.result;
  }
  const expected=linkId(source.kind,source.id);
  if(expected&&!change){view(expected);return Promise.resolve(expected);}
  const d=modal(change?'Изменить привязку':'Привязать к клиенту');
  d.content.append(el('p',[source.name,source.phone?phoneLabel(source.phone):''].filter(Boolean).join(' · ')||'В записи нет контактов.'));
  if(source.kind==='certificates')d.content.append(el('p','Здесь привязывается покупатель. Получателя можно указать отдельно в записи на сеанс.','client-sub'));
  const candidatePhone=clientPhone(source.phone),txt=input('search','',100);txt.placeholder='Найти по ФИО или телефону';
  const results=el('div',null,'client-picker-well'),hint=el('p',null,'client-sub');
  d.content.append(field('Поиск карточки',txt),hint,results);
  const foot=el('div',null,'actions'),create=btn('Создать карточку',null,'');
  foot.append(btn('Привязать позже',()=>dismiss(null)),create);
  d.content.append(foot);
  function fill(){
   const term=txt.value.trim(),candidates=[...profiles.values()].filter(c=>term?matches(c,term):candidatePhone&&c.phone===candidatePhone);
   hint.textContent=term?'Найдено: '+candidates.length:candidates.length?'Совпадения по телефону: '+candidates.length:'Совпадений по телефону нет. Можно найти клиента вручную или создать карточку.';
   results.replaceChildren();
   candidates.slice(0,30).forEach(c=>{
    const item=el('div',null,'client-match'),data=el('div');
    data.append(el('strong',fullClientName(c)),el('div',phoneLabel(c.phone)+(c.birth?' · '+born(c.birth):''),'client-sub'));
    const pick=btn(c.id===expected?'Уже привязана':'Привязать',()=>{
     if(change&&!confirm('Заменить привязку этой записи? Сам сеанс и его оплата не изменятся.'))return;
     action(d,()=>writeLink(source,c.id,{expected}));
    });
    pick.disabled=c.id===expected;item.append(data,pick);results.append(item);
   });
   if(candidates.length>30)results.append(el('p','Уточните запрос, чтобы увидеть остальные совпадения.','msg'));
  }
  txt.oninput=fill;fill();
  let next=null;
  create.onclick=()=>{
   if(d.lock)return;
   dismiss(null);
   next=profileEditor({source,expected});
  };
  return d.result.then(id=>next||id);
 }
 // Club applications reuse the same client catalog and profile editor, but
 // keep their linkage in the club transaction, not the salon's clientLinks.
 function pickClub(source={}){
  if(!usable())return Promise.resolve(null);
  const d=modal('Выбрать карточку клиента'),candidate=clientPhone(source.phone),txt=input('search','',100),results=el('div',null,'client-picker-well'),hint=el('p',null,'client-sub');
  txt.placeholder='Поиск по ФИО или телефону';d.content.append(el('p',[source.name,source.phone?phoneLabel(source.phone):''].filter(Boolean).join(' · ')||'Выберите клиентку или создайте новую карточку.'),field('Поиск карточки',txt),hint,results);
  function fill(){const term=txt.value.trim(),entries=[...profiles.values()].filter(c=>term?matches(c,term):candidate?clientPhone(c.phone)===candidate:true).sort(compareClients);hint.textContent=term?'Найдено: '+entries.length:candidate?'Совпадений по телефону: '+entries.length:'Карточек: '+entries.length;results.replaceChildren();
   for(const c of entries.slice(0,40)){const item=el('div',null,'client-match'),data=el('div');data.append(el('strong',fullClientName(c)),el('div',phoneLabel(c.phone),'client-sub'));item.append(data,btn('Выбрать',()=>{if(candidate&&clientPhone(c.phone)!==candidate&&!confirm('Номер телефона отличается от заявки. Привязать выбранную карточку?'))return;dismiss(c.id)}));results.append(item)}
   if(entries.length>40)results.append(el('p','Уточните поиск.','msg'));
  }
  txt.oninput=fill;fill();const actions=el('div',null,'actions');let next=null;
  actions.append(btn('Отмена',()=>dismiss(null)),btn('Создать карточку',()=>{dismiss(null);next=profileEditor({prefill:source})},''));d.content.append(actions);
  return d.result.then(id=>next||id);
 }
 function addControl(host,kind,d){
  const link=linkId(kind,d.id),source={kind,id:d.id,name:kind==='certificates'?d.from:d.name,phone:d.phone};
  const label=link?'Открыть карточку клиента':kind==='certificates'?'Привязать покупателя':'Привязать к клиенту';
  host.append(btn(label,()=>link?view(link):picker(source)));
  if(link)host.append(btn('Изменить привязку',()=>picker(source,true)));
 }
 async function afterAction(kind,id,name,phone,preferred=null){
  const source={kind,id,name,phone};
  if(linkId(kind,id))return;
  if(preferred){
   try{await writeLink(source,preferred);return;}
   catch(e){env.linkWarning('Запись сохранена. Привязку не удалось сохранить: '+e.message);return;}
  }
  await picker(source);
 }

 // Manual salon booking: verify the normalized phone against current server data,
 // then reuse the existing transaction that writes the client profile and link.
 async function manualPhoneMatches(phone){
  if(!usable())throw Error('Картотека ещё не загружена. Попробуйте позже.');
  const canonical=clientPhone(phone);
  if(!canonical)throw Error('Введите полный номер телефона.');
  const ss=await getDocsFromServer(query(clientCol,where('phone','==',canonical)));
  return ss.docs.map(d=>({...d.data(),id:d.id}));
 }
 async function afterManualAction(id,name,phone,preferred=null){
  if(preferred)return afterAction('bookings',id,name,phone,preferred);
  const source={kind:'bookings',id,name,phone};
  try{
   if(linkId('bookings',id))return;
   const matches=await manualPhoneMatches(phone);
   if(matches.length){await picker(source);return;}
   await writeLink(source,doc(clientCol).id,{profile:{name:clean(name,100),lastName:'',patronymic:'',phone:clientPhone(phone),birth:''}});
  }catch(e){env.linkWarning('Запись сохранена. Карточку клиента или привязку не удалось сохранить: '+e.message);}
 }

 function historyData(id){
  const items=[];
  const labels=env.visitLabels();
  const source=env.records();
  for(const b of source.bookings){
   if(linkId('bookings',b.id)!==id)continue;
   items.push({kind:'bookings',type:b.courseId?'courses':b.certificateId?'certificates':'single',id:b.id,
    day:b.day,minute:b.startSlot*env.step,status:b.status,label:b.serviceName||'Сеанс',
    sub:[b.courseId?(labels.get(b.id)||'Сеанс курса'):b.certificateId?'По сертификату':'Разовый визит',
    Number.isInteger(b.duration)?b.duration+' мин':''].filter(Boolean).join(' · '),record:b});
  }
  const owned=source.courses.filter(c=>!c.deletedAt&&!c.deletePhase&&linkId('courses',c.id)===id);
  const buyer=source.certificates.filter(c=>!c.deletePhase&&linkId('certificates',c.id)===id);
  for(const c of owned)items.push({kind:'courses',type:'courses',id:c.id,status:'purchase',at:c.createdAt,day:Number.isInteger(c.paidDay)?c.paidDay:null,label:c.serviceName||'Курс',sub:'Покупка курса · '+(c.paidDay!=null?'Оплачено':'Оплата не подтверждена'),record:c});
  for(const c of buyer)items.push({kind:'certificates',type:'certificates',id:c.id,status:'purchase',at:c.createdAt,label:'Сертификат '+env.certNumber(c),sub:'Клиент — покупатель · '+money(c.amount)+' · '+(c.paidAt?'Оплачено':'Оплата не подтверждена'),record:c});
  for(const item of items){
   if(!Number.isInteger(item.day)){item.day=env.dayOf(ms(item.at));item.minute=env.minuteOf(ms(item.at));}
   if(!Number.isFinite(item.minute))item.minute=0;
   item.when=(item.day||0)*1440+item.minute;
  }
  items.sort((a,b)=>b.when-a.when||b.id.localeCompare(a.id));
  return {items,owned,certificateUse:source.certificates.filter(c=>!c.deletePhase&&c.paidAt&&['confirmed','completed'].includes(c.status)&&items.some(b=>b.kind==='bookings'&&b.record.certificateId===c.id&&b.status!=='cancelled'))};
 }
 function dayLabel(d){return Number.isInteger(d)&&d>0&&d<=2932896?env.date(d):'Дата не указана';}
 function timeLabel(m){
  if(!Number.isInteger(m)||m<0||m>1439)return '';
  return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 }
 const itemTime=(i)=>[dayLabel(i.day),i.kind==='bookings'?timeLabel(i.minute):'',i.kind!=='bookings'&&i.at&&i.day===env.dayOf(ms(i.at))?timeLabel(i.minute):''].filter(Boolean).join(' · ');
 function badgeStatus(i){
  const label=i.status==='purchase'?(i.kind==='courses'?(i.record.paidDay!=null?'Оплачено':'Не оплачено'):(i.record.paidAt?'Оплачено':'Не оплачено')):(stateLabels[i.status]||i.status);
  return badge(label,i.status==='purchase'?(label==='Оплачено'?'confirmed':'new'):i.status);
 }
 function openItem(i){env.openRecord(i.kind,i.record);}
 const modes=[['completed','Выполненные'],['upcoming','Предстоящие'],['cancelled','Отменённые'],['purchase','Покупки'],['all','Все']];
 function isFuture(i){
  const now=env.now();
  return i.kind==='bookings'&&['new','confirmed'].includes(i.status)&&i.when>=now.day*1440+now.minute;
 }
 const byMode=(i,m)=>m==='all'||(m==='upcoming'?isFuture(i):i.status===m);
 function statistics(id){
  const ready=!env.sourcesPending();
  const title=el('h3','Статистика клиента'),period=el('small','За всё время','client-sub');
  const stats=ready?clientStatistics(env.records(),id,linkId,env.offset(),env.parentDeleting):null;
  const metric=(value,label)=>{
   const tile=el('div',null,'client-stat-metric');
   tile.append(el('strong',value),el('span',label));return tile;
  };
  const grid=el('div',null,'client-stat-grid');
  grid.append(metric(stats?String(stats.visits):'—','Выполнено посещений'),
   metric(stats?money(stats.cents/100):'—','Поступления от клиента'),
   metric(stats?.latestVisitDay!=null?env.date(stats.latestVisitDay):'—','Последнее посещение'));
  const panel=box(row(title,period),grid);
  panel.classList.add('client-statistics');
  if(stats?.missing)panel.append(el('p','В сумму не вошли операции без сохранённой стоимости.','client-sub'));
  return panel;
 }
 function overview(h,id){
  const content=el('div');
  const next=h.items.filter(isFuture).at(-1);
  const previous=h.items.find(i=>i.status==='completed');
  if(next){
   const date=el('p',itemTime(next),'client-date');
   const panel=box(row(el('h3','Ближайшая запись'),badgeStatus(next)),date,row(el('span',next.label+' · '+next.sub),btn('Открыть запись',()=>openItem(next))));
   panel.classList.add('client-snapshot');content.append(panel);
  }
  content.append(statistics(id));
  const tiles=el('div',null,'client-cols');
  for(const c of h.owned.filter(c=>courseStatus(c,env.now().day)==='active')){
   const n=courseTotals(c);const bar=el('progress');bar.max=n.total;bar.value=n.done;bar.setAttribute('aria-label','Пройдено сеансов');
   tiles.append(box(row(el('h3','Активный курс'),badge('Активен')),el('strong',c.serviceName),bar,
    el('p','Пройдено '+n.done+' из '+n.total+' · осталось '+n.remaining,'client-sub'),btn('Открыть курс',()=>env.openRecord('courses',c))));
  }
  for(const c of h.certificateUse){
   const remaining=env.balance(c).remaining;
   if(c.status!=='confirmed'||remaining<=0)continue;
   tiles.append(box(row(el('h3','Сертификат'),badge('Действует')),el('strong',env.certNumber(c)),el('p','Остаток: '+money(remaining/100)),btn('Открыть сертификат',()=>env.openRecord('certificates',c))));
  }
  if(tiles.childElementCount)content.append(tiles);
  if(previous)content.append(box(row(el('h3','Последний визит'),badgeStatus(previous)),el('strong',itemTime(previous)),el('p',previous.label+' · '+previous.sub),btn('Вся история',()=>tabTo('history'))));
  if(content.childElementCount===1)content.append(el('p','У клиента пока нет связанных визитов или активных услуг.','msg'));
  return content;
 }
 function history(h){
  const content=el('section');
  const options=el('select');options.style.width='auto';options.setAttribute('aria-label','Тип услуги');
  for(const [v,n] of [['all','Все типы услуг'],['single','Разовые визиты'],['courses','Курсы'],['certificates','Сертификаты']])options.add(new Option(n,v));
  options.value=kindFilter;options.onchange=()=>{kindFilter=options.value;render();};
  content.append(row(el('h3','История услуг'),options));
  const filtered=h.items.filter(i=>kindFilter==='all'||i.type===kindFilter);
  const filters=el('div',null,'client-filters');
  for(const [m,label] of modes){const b=btn(label+' · '+filtered.filter(i=>byMode(i,m)).length,()=>{stateFilter=m;render();},m===stateFilter?'ghost active':'ghost');b.setAttribute('aria-pressed',String(m===stateFilter));filters.append(b);}
  content.append(filters);
  const items=filtered.filter(i=>byMode(i,stateFilter));
  if(stateFilter==='upcoming')items.reverse();
  if(!items.length){content.append(el('p','По этому фильтру записей нет.','msg'));return content;}
  const entries=box();
  for(const i of items){
   const detail=el('div');detail.append(el('strong',i.label),el('div',i.sub,'client-sub'));
   const item=el('div',null,'client-row'),actions=el('div',null,'actions');
   actions.append(badgeStatus(i),btn('Открыть',()=>openItem(i)));
   item.append(el('strong',itemTime(i)),detail,actions);entries.append(item);
  }
  content.append(entries);return content;
 }
 function healthEdit(id,s){
  const d=modal('Обновить сведения о здоровье',true),form=el('form',null,'client-fields');
  const make=(name,prefix)=>{
   const status=el('select'),detail=area(s[prefix],1500);let base=s[prefix+'Status']||'unknown';
   for(const [key,text] of Object.entries(statuses))status.add(new Option(text,key));
   status.value=base;
   status.setAttribute('aria-label','Статус: '+name);detail.setAttribute('aria-label','Что сообщил клиент: '+name);
   const desc=field('Что сообщил клиент',detail);
   const toggle=()=>{desc.hidden=status.value!=='reported';detail.required=!desc.hidden;};
   status.onchange=toggle;toggle();
   const group=box(el('h3',name),field('Статус',status),desc);form.append(group);
   return [status,detail];
  };
  const [a,x]=make('Аллергические реакции','allergy'),[c,y]=make('Хронические заболевания','chronic');
  const foot=el('div',null,'actions'),save=el('button','Сохранить');save.type='submit';
  foot.append(btn('Отмена',()=>requestLeave(()=>{})),save);form.append(foot);d.content.append(form);
  form.onsubmit=e=>{
   e.preventDefault();
   const value={allergyStatus:a.value,allergy:a.value==='reported'?clean(x.value,1500):'',chronicStatus:c.value,chronic:c.value==='reported'?clean(y.value,1500):''};
   if((a.value==='reported'&&!value.allergy)||(c.value==='reported'&&!value.chronic)){d.message.textContent='Запишите, что именно сообщил клиент.';return;}
   action(d,async()=>{
    const target=healthRef(id);
    await runTransaction(db,async tx=>{
     const old=(await tx.get(target)).data()||{};
     if(ms(old.updatedAt)!==ms(s.updatedAt))throw Error('Сведения уже изменили в другом окне. Закройте форму и откройте заново.');
     tx.set(target,{...value,updatedAt:serverTimestamp()});
    });
    return true;
   });
  };
  rememberForm(d,form);
 }
 function health(id){
  const wrap=el('div'),d=detailData;
  const title=el('h3','Здоровье');
  if(!d||d.error){wrap.append(title,el('p',d?.error||'Загружаю сведения…','msg'));return wrap;}
  wrap.append(row(title,btn('Обновить сведения',()=>healthEdit(id,d),'')),el('p','Закрытые сведения. В списке клиентов, записях и на публичном сайте не отображаются.','client-sub'));
  const cols=el('div',null,'client-cols');
  for(const [prefix,label] of [['allergy','Аллергические реакции'],['chronic','Хронические заболевания']]){
   const state=d[prefix+'Status']||'unknown';
   cols.append(box(row(el('h3',label),badge(statuses[state]||statuses.unknown,state==='reported'?'new':'completed')),
    el('p',d[prefix]||(state==='none'?'Со слов клиента.':'Сведения ещё не записаны.'),'note-text')));
  }
  wrap.append(cols);
  if(d.updatedAt)wrap.append(el('p','Сведения обновлены: '+dateOf(d.updatedAt),'client-sub'));
  return wrap;
 }
 function noteEdit(id,n){
  const d=modal(n?'Редактировать заметку':'Новая заметка',true),form=el('form',null,'client-fields'),text=area(n?.text,4000);
  text.required=true;form.append(field('Текст заметки',text));
  const foot=el('div',null,'actions'),save=el('button','Сохранить');save.type='submit';
  foot.append(btn('Отмена',()=>requestLeave(()=>{})),save);form.append(foot);d.content.append(form);
  form.onsubmit=e=>{
   e.preventDefault();const value=clean(text.value,4000);
   if(!value){d.message.textContent='Введите текст заметки.';return;}
   action(d,async()=>{
    const dst=n?doc(notesCol(id),n.id):doc(notesCol(id));
    if(n)await runTransaction(db,async tx=>{
     const old=(await tx.get(dst)).data();
     if(!old||ms(old.updatedAt)!==ms(n.updatedAt))throw Error('Заметку уже изменили. Откройте её заново.');
     tx.update(dst,{text:value,updatedAt:serverTimestamp()});
    });
    else await setDoc(dst,{text:value,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
    return true;
   });
  };
  rememberForm(d,form);text.focus();
 }
 async function noteChange(id,n,cmd){
  if(pendingDb)return;
  if(cmd==='delete'&&!confirm('Удалить эту заметку?'))return;
  pendingDb=true;
  try{
   const c=ref(id),r=doc(notesCol(id),n.id);
   await runTransaction(db,async tx=>{
    const [p,s]=await Promise.all([tx.get(c),tx.get(r)]);
    if(!p.exists()||!s.exists())throw Error('Заметка больше недоступна.');
    const pinned=p.data().pin===n.id;
    if(cmd==='delete'){
     if(ms(s.data().updatedAt)!==ms(n.updatedAt))throw Error('Заметку уже изменили. Проверьте перед удалением.');
     if(pinned)tx.update(c,{pin:'',updatedAt:serverTimestamp()});
     tx.delete(r);
    }else if(cmd==='pin')tx.update(c,{pin:n.id,updatedAt:serverTimestamp()});
    else if(pinned)tx.update(c,{pin:'',updatedAt:serverTimestamp()});
   });
  }catch(e){sayError(e);}finally{pendingDb=false;}
 }
 function notes(id,p){
  const wrap=el('div');wrap.append(row(el('h3','Заметки'),btn('+ Добавить заметку',()=>noteEdit(id),'')));
  wrap.append(el('p','Внутренние записи студии. Клиенту не видны.','client-sub'));
  if(!detailData||detailData.error){wrap.append(el('p',detailData?.error||'Загружаю заметки…','msg'));return wrap;}
  if(!detailData.length){wrap.append(el('p','Заметок пока нет.','msg'));return wrap;}
  const list=[...detailData].sort((a,b)=>ms(b.createdAt)-ms(a.createdAt)||b.id.localeCompare(a.id));
  const draw=(n,pinned)=>{
   const when=el('span',dateOf(n.createdAt)||'Сохраняю…','client-sub');
   const controls=el('div',null,'client-note-controls');
   const menu=el('details'),toggle=el('summary','Действия');menu.append(toggle);
   const actions=el('div',null,'actions');
   actions.append(btn('Редактировать',()=>noteEdit(id,n)),btn(pinned?'Открепить':'Закрепить',()=>noteChange(id,n,pinned?'unpin':'pin')),
    btn('Удалить',()=>noteChange(id,n,'delete'),'danger'));
   menu.append(actions);controls.append(menu);
   if(pinned)controls.prepend(btn('Открепить',()=>noteChange(id,n,'unpin')));
   const e=box(row(pinned?badge('Закреплено','new'):when,controls),el('p',n.text,'note-text'));
   if(pinned){e.classList.add('client-pinned');e.append(when);}
   return e;
  };
  const pin=list.find(n=>n.id===p.pin);
  if(pin){wrap.append(draw(pin,true));if(list.some(n=>n!==pin))wrap.append(el('p','Остальные заметки','client-sub'));}
  list.filter(n=>n!==pin).forEach(n=>wrap.append(draw(n,false)));
  return wrap;
 }
 function render(){
  if(!active||!authenticated())return;
  listTools.hidden=!!current;
  env.add.disabled=!serverProfiles||!serverLinks;
  host.replaceChildren();
  if(!serverProfiles||!serverLinks){
   host.append(el('p',loadError||'Загружаю карточки клиентов…','msg'));return;
  }
  const p=current?profiles.get(current):null;
  if(!p){
   if(current){current=null;tab='overview';setDetail();}
   listTools.hidden=false;
   const term=search.value.trim(),ready=!env.sourcesPending();
   const stats=ready?clientStatisticsIndex(env.records(),linkId,env.offset(),env.parentDeleting):null;
   const filtered=sortClientCatalog([...profiles.values()].filter(p=>matches(p,term)),sort?.value||'name',stats);
   host.append(el('p',filtered.length?'Найдено: '+filtered.length:term?'Подходящих клиентов нет.':'Карточек пока нет.','client-sub'));
   if(filtered.length&&!ready)host.append(el('p','Суммы и сортировка по поступлениям появятся, когда загрузятся финансовые данные.','client-sub'));
   const list=el('div',null,'client-list');
   for(const entry of filtered){
    const button=btn(null,()=>view(entry.id));
    const displayName=fullClientName(entry),other=el('span',null,'client-list-identity'),title=el('strong',null,'client-name-with-crown');title.append(document.createTextNode(displayName));if(env.club?.active(entry.id))title.append(env.clubCrown());other.append(title,el('small',phoneLabel(entry.phone)));
    const revenue=el('span',null,'client-list-revenue');
    revenue.append(el('strong',stats?money((stats.get(entry.id)?.cents??0)/100):'—'),el('small','Поступления'));
    const arrow=el('span','›','client-list-arrow');arrow.setAttribute('aria-hidden','true');
    button.append(el('span',initials(displayName),'client-avatar'),other,revenue,arrow);
    list.append(button);
   }
   host.append(list);return;
  }
  host.append(btn(workspace==='club'?(clubOrigin==='applications'?'‹ К заявкам':'‹ К участницам'):'‹ Все клиенты',()=>requestLeave(all)));
  const panel=el('div',null,'client-profile-head'),who=el('div',null,'client-who'),nameBlock=el('div');
  const displayName=fullClientName(p),name=el('h2',null,'client-name-with-crown');name.append(document.createTextNode(displayName));if(env.club?.active(p.id))name.append(env.clubCrown());name.tabIndex=-1;
  nameBlock.append(name,el('p',phoneLabel(p.phone)+(p.birth?' · Дата рождения: '+born(p.birth):''),'client-sub'));
  who.append(el('span',initials(displayName),'client-avatar'),nameBlock);
  const controls=el('div',null,'actions');const call=el('a','Позвонить','ghost');call.href='tel:'+p.phone;
  controls.append(call,btn('Редактировать',()=>requestLeave(()=>profileEditor({existing:p}))),btn('Записать',()=>requestLeave(()=>env.book({...p,name:displayName})),''));
  panel.append(who,controls);host.append(panel);
  const tabs=el('nav',null,'client-tabs');tabs.setAttribute('aria-label','Вкладки карточки клиента');
  for(const [key,label] of [['overview','Обзор'],['history','История'],['health','Здоровье'],['notes','Заметки'],...(env.club?[['club','Клуб']]:[])]){
   const button=btn(label,()=>{if(key!==tab)requestLeave(()=>tabTo(key));},key===tab?'ghost active':'ghost');
   if(key===tab)button.setAttribute('aria-current','page');tabs.append(button);
  }
  host.append(tabs);
  if(dialog?.inline)return;
  if(tab==='health')host.append(health(p.id));
  else if(tab==='notes')host.append(notes(p.id,p));
  else if(tab==='club')host.append(env.club.card(p));
  else{
   const h=historyData(p.id);
   if(env.sourcesPending())host.append(el('p','История может быть неполной, пока загружаются записи, курсы и сертификаты.','client-sub'));
   host.append(tab==='history'?history(h):overview(h,p.id));
  }
 }
 search.addEventListener('input',render);
 sort?.addEventListener('change',render);
 env.add.onclick=()=>profileEditor({showSaved:true});
 return {addControl,afterAction,afterManualAction,manualPhoneMatches,linkId,start,reset,sections,render,view,all,requestLeave,salon:()=>{workspace='salon';clubOrigin='members';if(active)render()},pickClub,createClub:source=>profileEditor({prefill:source}),catalog:()=>({ready:usable(),profiles:[...profiles.values()]}),
  birthdays:day=>authenticated()&&serverProfiles?birthdaysOnDay(profiles.values(),day):[]
 };
}
