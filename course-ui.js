// Vanilla DOM: names, contacts and history are text, never injected markup.
import {buyCourse,updateTerm,closeCourse,isNewCourse,acceptCourse} from './courses.js';
import {courseType,states,status,totals,numberVisits,matchesCourse} from './course-model.js';
import {dateText,displayDate,parseDay,slotText,STATUS,changeBooking} from './booking.js?v=6.12';
import {attachPhoneMask,PHONE_PREFIX} from './phone.js';
import {db} from './fb.js';
import {collection,doc,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
function el(tag,txt,cls){const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e;}
function courseStatus(state){
 const badge=el('span',states[state],'course-status');
 badge.dataset.state=state;
 return badge;
}
function courseClient(c){
 const client=el('div',null,'course-client');
 const name=el('p',null,'course-client-name');
 name.append(el('strong',c.name||'Имя не указано'));
 client.append(name,el('p',c.phone||'Телефон не указан','course-client-phone'));
 return client;
}
function btn(label,fn){const b=el('button',label,'ghost');b.type='button';b.onclick=fn;return b;}
function field(form,label,input){const l=el('label',label);l.append(input);form.append(l);return input;}
function inp(type){const n=el('input');n.type=type;return n;}
function dialog(title){
 const d=el('dialog',null,'course-dialog');const form=el('form',null,'move-form');const h=el('h2',title);form.append(h);d.setAttribute('aria-label',title);d.append(form);document.body.append(d);
 d.addEventListener('close',()=>d.remove(),{once:true});return {d,form};
}
function controls(d,form,label,save){
 const msg=el('p','','msg');msg.setAttribute('role','status');const actions=el('div',null,'actions'),cancel=btn('Закрыть',()=>d.close()),submit=el('button',label);submit.type='submit';actions.append(cancel,submit);form.append(msg,actions);
 let saving=false;d.oncancel=e=>{if(saving)e.preventDefault()};form.onsubmit=async e=>{e.preventDefault();if(saving)return;saving=true;cancel.disabled=submit.disabled=true;msg.textContent='Сохраняем…';try{await save();d.close();}catch(e){msg.textContent=e.message||'Не удалось сохранить.';msg.className='msg err';}finally{saving=false;cancel.disabled=submit.disabled=false;}};
}
export function purchase(items,done,publicMode=false){
 const choices=items.filter(courseType);if(!choices.length)throw Error('Нет доступных курсов.');
 const {d,form}=dialog(publicMode?'Заявка на покупку курса':'Добавить курс');
 let select;if(publicMode){
  const cost=el('p',null,'order-price'),label=el('span','Полная стоимость курса'),value=el('output',Number(choices[0].price).toLocaleString('ru-RU')+' ₽');
  label.id='course-price-label';value.setAttribute('aria-labelledby',label.id);cost.append(label,value);
  form.append(el('p',choices[0].name),cost,el('p','Оплата на сайте не списывается. Администратор свяжется с вами.','msg'));
 }
 else{select=field(form,'Курс',el('select'));for(const v of choices)select.add(new Option(v.name+' · '+v.price+' ₽',v.id));}
 const name=field(form,'Имя клиента',inp('text'));name.autocomplete='name';name.required=true;name.minLength=2;name.maxLength=100;
 const phone=field(form,'Телефон',inp('tel'));phone.required=true;phone.autocomplete='tel';attachPhoneMask(phone);phone.value=PHONE_PREFIX;
 controls(d,form,publicMode?'Отправить заявку':'Добавить',async()=>{const id=await buyCourse(publicMode?choices[0]:choices.find(i=>i.id===select.value),name.value,phone.value);d.addEventListener('close',()=>done?.(id,name.value,phone.value),{once:true});});d.showModal();name.focus();
}
export function coursePanel(env){
 const $=id=>document.getElementById(id),list=$('coursesList'),detail=$('courseDetail'),filter=$('courseFilter'),search=$('courseSearch'),tools=$('courseTools'),msg=$('coursesMsg');
 let rows=[],sel=null,stop=null,logStop=null,events=[],running=false,timer;
 for(const [v,t] of Object.entries(states))filter.add(new Option(t,v));
 const scope=el('small','Во время поиска показаны курсы всех статусов.','msg');
 scope.id='courseSearchScope';scope.hidden=true;filter.closest('label').append(scope);
 search.setAttribute('aria-describedby',scope.id);
 const visitLabels=()=>numberVisits(env.bookings(),rows);
 const say=(s='')=>{msg.textContent=s;};const run=async(fn)=>{if(running)return;running=true;try{if(await fn()!==false)say('Изменения сохранены ✓');}catch(e){say(e.message);}finally{running=false;render();}};
 const show=id=>{sel=id;events=[];logStop?.();logStop=null;if(id)logStop=onSnapshot(collection(doc(db,'courses',id),'history'),snap=>{events=snap.docs.map(s=>s.data());drawDetail();},()=>say('Не удалось загрузить историю курса.'));render();};
 function drawDetail(){detail.replaceChildren();const c=rows.find(x=>x.id===sel&&x.deletedAt==null);if(!c)return;
  const today=env.today(),st=status(c,today),n=totals(c),h=el('h3',c.serviceName);
  const title=el('div',null,'course-status-line');
  title.append(h,courseStatus(st));
  detail.append(btn('← Все курсы',()=>show(null)),title,courseClient(c),el('p',Number(c.price).toLocaleString('ru-RU')+' ₽'),el('p','Сеанс: '+c.duration+' мин'));
  if(c.acceptedAt!=null&&c.paidDay==null)detail.append(el('p','Заявка подтверждена. Оплата ещё не подтверждена.','msg'));
  if(c.paidDay!=null){detail.append(el('p','Оплата: '+displayDate(c.paidDay)+' · Действует по '+displayDate(c.expiresDay)+' включительно'),el('p','Дней до окончания: '+Math.max(0,c.expiresDay-today),st==='expired'?'course-warn':''));}
  const progress=el('progress');progress.max=n.total;progress.value=n.done;progress.setAttribute('aria-label','Пройдено сеансов');detail.append(progress,el('p','Выполнено: '+n.done+' из '+n.total+' · Запланировано: '+n.planned+(c.closedAt!=null?' · Не использовано: ':' · Осталось: ')+n.remaining+' · Доступно для назначения: '+(['pending','expired','completed'].includes(st)?0:n.available)));
  const acts=el('div',null,'actions');detail.append(acts);
  if(!c.deletePhase){
  env.client?.(acts,'courses',c);
  if(isNewCourse(c))acts.append(btn('Подтвердить заявку',()=>run(async()=>{await acceptCourse(c.id);void env.onAccepted?.(c);})));
  if(st==='pending')acts.append(btn('Подтвердить оплату',()=>{if(confirm('Подтвердить полную оплату курса и начать срок 180 дней?'))run(()=>updateTerm(c.id,'pay'));}));
  if(st==='active'&&n.available)acts.append(btn('Назначить сеанс',()=>env.schedule(c)));
  if(c.paidDay!=null&&c.closedAt==null)acts.append(btn('Продлить срок действия',()=>{
   const {d,form}=dialog('Продлить срок действия');form.append(el('p','Текущая дата: '+displayDate(c.expiresDay)));
   const date=field(form,'Новая дата окончания',inp('date'));date.required=true;date.min=dateText(Math.max(today,c.expiresDay+1));
   const days=el('p','Выберите дату','msg');form.append(days);date.oninput=()=>{const v=parseDay(date.value)-c.expiresDay;days.textContent=v>0?'Продление в днях: '+v:'Выберите более позднюю дату';};
   const why=field(form,'Причина (необязательно)',inp('text'));why.maxLength=300;
   controls(d,form,'Сохранить',()=>updateTerm(c.id,'extend',parseDay(date.value),why.value));d.showModal();
  }));
  if(c.paidDay!=null&&st!=='completed'){
   const done=btn('Выполнено',()=>{if(confirm('Завершить курс? Новые сеансы назначить будет нельзя. История посещений сохранится.'))run(()=>closeCourse(c.id,'complete'));});
   done.disabled=n.planned>0||running;acts.append(done);
  }
  }
  const remove=btn(c.deletePhase?'Продолжить удаление':'Удалить',()=>run(async()=>{if(!await env.remove(c.id))return false;show(null);}));
  remove.className='danger';remove.disabled=running;acts.append(remove);
  if(c.deletePhase)detail.append(el('p','Удаление не завершено.','msg'));
  else if(n.planned)detail.append(el('p','Чтобы завершить курс, сначала завершите или отмените назначенные сеансы.','msg'));
  detail.append(el('h4','Сеансы'));const labels=visitLabels(),bs=env.bookings().filter(b=>b.courseId===c.id).sort((a,b)=>a.day-b.day||a.startSlot-b.startSlot);
  if(!bs.length)detail.append(el('p','Сеансов пока нет.','msg'));
  for(const b of bs){const line=el('div',null,'course-line');line.append(el('p',[labels.get(b.id),displayDate(b.day),slotText(b.startSlot),STATUS[b.status]].filter(Boolean).join(' · ')));
   if(!c.deletePhase&&['new','confirmed'].includes(b.status)){line.append(btn('Перенести',()=>env.move(b)),btn('Отменить',()=>{if(confirm('Отменить этот сеанс?'))run(()=>changeBooking(b.id,'cancelled'));}),btn('Отметить выполненным',()=>run(()=>changeBooking(b.id,'completed'))));}
   if(!c.deletePhase)env.client?.(line,'bookings',b);
   if(!c.deletePhase){const del=btn('Удалить сеанс',()=>{if(confirm('Удалить только этот сеанс? Курс останется.'))run(()=>changeBooking(b.id,'delete'));});del.className='danger';del.disabled=running;line.append(del);}
   detail.append(line);}
  detail.append(el('h4','История оплаты и продлений'));
  for(const v of [...events].sort((a,b)=>(a.at?.seconds||0)-(b.at?.seconds||0))){const when=v.at?.seconds?new Date(v.at.seconds*1000).toLocaleDateString('ru-RU')+': ':'';detail.append(el('p',when+(v.action==='pay'?'Оплата подтверждена; до '+displayDate(v.end):displayDate(v.from)+' → '+displayDate(v.end)+(v.reason?' · '+v.reason:'')),'msg'));}
 }
 function render(){const day=env.today(), term=search.value.trim(), searching=term.length>0;list.replaceChildren();const selected=rows.some(c=>c.id===sel&&c.deletedAt==null);detail.hidden=!selected;list.hidden=selected;tools.classList.toggle('hidden',selected);filter.disabled=searching;scope.hidden=!searching;
  if(!selected){const rs=rows.filter(c=>c.deletedAt==null&&(searching||!filter.value||status(c,day)===filter.value)&&matchesCourse(c,term)).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));if(!rs.length)list.append(el('p',searching?'Курсов по этому запросу нет.':'Курсов по этому фильтру нет.','msg'));
   for(const c of rs){const a=el('article',null,'box'), title=el('div',null,'course-status-line'),counts=totals(c);title.append(el('h3',c.serviceName),courseStatus(status(c,day)));a.append(title,courseClient(c),el('p','Завершено сеансов: '+counts.done+' из '+counts.total),btn('Открыть курс',()=>show(c.id)));list.append(a);}}
  drawDetail();
 }
 $('newCourse').onclick=()=>{try{purchase(env.services(),(id,name,phone)=>{say('Курс добавлен ✓');void env.onAccepted?.({id,name,phone});});}catch(e){say(e.message);}};filter.onchange=render;search.addEventListener('input',render);
 function clear(){stop?.();logStop?.();stop=logStop=null;clearInterval(timer);rows=[];sel=null;events=[];search.value='';filter.value='';list.replaceChildren();detail.replaceChildren();say('');document.querySelectorAll('dialog.course-dialog').forEach(d=>d.close());}
 return {visitLabels,records:()=>rows.slice(),open:id=>show(id),showList(){if(sel!==null)show(null);},newRequests:()=>rows.filter(c=>!c.deletePhase&&isNewCourse(c)),hasLiveCourse:id=>rows.some(c=>c.id===id&&c.deletedAt==null),isDeleting:id=>rows.some(c=>c.id===id&&['verify','ready'].includes(c.deletePhase)),isClosed:id=>rows.some(c=>c.id===id&&(c.closedAt!=null||c.deletedAt!=null||c.deletePhase)),start(){clear();stop=onSnapshot(collection(db,'courses'),{includeMetadataChanges:true},snap=>{rows=snap.docs.map(s=>({...s.data(),id:s.id}));render();env.onChange?.(snap.metadata.fromCache?'stale':'ready');},e=>{rows=[];render();env.onChange?.('error');say('Не удалось загрузить курсы: '+e.message);});timer=setInterval(render,60000);},clear,render};
}
