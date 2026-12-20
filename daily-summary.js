import {financeRows,financeTotals} from './finance.js?v=6.28';

const kinds={bookings:'Сеанс',courses:'Курс',certificates:'Сертификат'};
const sources={bookings:'Разовые сеансы',courses:'Курсы',certificates:'Сертификаты'};
const statusText={new:'Новая',confirmed:'Подтверждена',completed:'Выполнена'};
const dateFormat=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'});
const moneyFormat=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const money=cents=>moneyFormat.format(cents/100)+' ₽';
const statusNotice=states=>states.includes('error')?'Не удалось загрузить данные.':states.includes('loading')?'Загружаю данные…':'Нет связи с сервером. Данные пока не подтверждены.';
const visible=d=>d&&d.deletedAt==null&&!d.deletePhase;
const sessionStorageKey='alzhelisa.admin.daily-summary';
const node=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;};
function greeting(minute){
 if(minute>=330&&minute<=720)return 'Доброе утро, Алена!';
 if(minute>=721&&minute<=1080)return 'Добрый день, Алена!';
 if(minute>=1081&&minute<=1410)return 'Добрый вечер, Алена!';
 return 'Доброй ночи, Алена!';
}
const time=minute=>String(Math.floor(minute/60)).padStart(2,'0')+':'+String(Math.floor(minute%60)).padStart(2,'0');

export function dailySummary(env){
 const {host,trigger}=env,q=s=>host.querySelector(s);
 const buttons=[...host.querySelectorAll('[data-summary-tab]')], list=q('.daily-list');
 let birthdayKey='';
 let kind='today',view='summary',timer=0, listKey='', activeAccount=null, fallbackAccount=null, pending=false;
 const label=(element,s)=>{if(element.textContent!==s)element.textContent=s;};
 const close=()=>{if(host.open)host.close();};
 function resetList(){listKey='';list.scrollTop=0;}
 function navigate(action){close();action();}
 function makeRow(source,d,column,title,meta,state){
  const b=node('button','','daily-row');b.type='button';
  const detail=node('span','','daily-row-detail');detail.append(node('strong',title),node('small',meta));
  b.append(node('span',column,'daily-row-key'),detail,node('span',statusText[state]||'Новая','daily-status '+state),node('span','›','daily-arrow'));
  b.onclick=()=>navigate(()=>env.open(source,d));return b;
 }
 function renderBirthdays(day){
  const panel=q('.daily-birthdays'),list=q('.daily-birthday-list');
  const matches=day==null?[]:env.birthdays(day);
  const key=JSON.stringify(matches);
  panel.hidden=matches.length===0;
  if(key===birthdayKey)return;
  birthdayKey=key;
  label(q('.daily-birthday-count'),matches.length?String(matches.length):'');
  const focused=list.contains(document.activeElement)?document.activeElement.dataset.birthdayClient:null;
  const rows=matches.map(({id,name})=>{
   const li=node('li'),button=node('button','','daily-birthday-button');
   button.type='button';button.dataset.birthdayClient=id;
   button.append(node('strong',name),node('span','Открыть карточку ›'));
   button.onclick=()=>navigate(()=>env.openClient(id));li.append(button);return li;
  });
  list.replaceChildren(...rows);
  if(focused)(rows.find(r=>r.firstChild.dataset.birthdayClient===focused)?.firstChild||q('#dailyTitle')).focus({preventScroll:true});
 }
 function render(){
  if(!host.open)return;
  const {day,minute}=env.now(), records=env.records(), states=env.states();
  const todayReady=states.bookings==='ready', allReady=Object.values(states).every(s=>s==='ready');
  const today=todayReady?records.bookings.filter(d=>visible(d)&&d.day===day&&Object.hasOwn(statusText,d.status)&&!env.parentDeleting(d)).sort((a,b)=>a.startSlot-b.startSlot||a.id.localeCompare(b.id)):[];
  const done=today.filter(b=>b.status==='completed').length;
  const requests=allReady?env.requests().filter(({data})=>visible(data)):[];
  const split={bookings:0,courses:0,certificates:0};for(const row of requests)split[row.kind]++;
  label(q('.daily-date'),dateFormat.format(new Date(day*86400000)));
  label(q('.daily-asof'),'На '+time(minute)+' по времени студии');
  label(q('#dailyTitle'),view==='summary'?greeting(minute):'Итоги дня');
  q('.daily-welcome').hidden=view!=='summary';
  q('.daily-results').hidden=view!=='results';
  if(view==='results'){
   label(q('#dailyDone'),todayReady?done+' из '+today.length:'—');
   label(q('#dailyDoneNote'),todayReady?(today.length===0?'На сегодня сеансов нет':today.length===done?'Все сеансы завершены':'Осталось завершить: '+(today.length-done)):statusNotice([states.bookings]));
   label(q('#dailyMoneyNote'),allReady?'По разделу «Поступления»':statusNotice(Object.values(states)));
   q('#dailyMoneyBreakdown').hidden=!allReady;
   if(allReady){
    const {rows,unpriced}=financeRows(records,env.offset());
    const totals=financeTotals(rows.filter(r=>r.day===day));
    label(q('#dailyMoney'),money(totals.all.cents));
    for(const k of Object.keys(sources))label(q('[data-daily-money="'+k+'"]'),money(totals[k].cents));
    const missing=unpriced.filter(r=>r.day===day||r.day==null).length;
    label(q('#dailyFinanceNote'),missing?'В поступления не включены записи без сохранённой суммы.':'');
   }else{label(q('#dailyMoney'),'—');label(q('#dailyFinanceNote'),'');}
   return;
  }
  renderBirthdays(day);
  label(q('#dailyTodayNum'),todayReady?String(today.length):'—');
  label(q('#dailyTodayNote'),todayReady?'Не завершено: '+(today.length-done)+' · выполнено: '+done:statusNotice([states.bookings]));
  label(q('#dailyNewNum'),allReady?String(requests.length):'—');
  label(q('#dailyNewNote'),allReady?'Сеансы: '+split.bookings+' · курсы: '+split.courses+' · сертификаты: '+split.certificates:statusNotice(Object.values(states)));
  for(const b of buttons){
   const chosen=b.dataset.summaryTab===kind;b.setAttribute('aria-selected',String(chosen));b.tabIndex=chosen?0:-1;
  }
  q('#dailyListPanel').setAttribute('aria-labelledby',kind==='today'?'dailyTodayTab':'dailyNewTab');
  label(q('#dailyListHeading'),kind==='today'?'Записи на сегодня':'Новые заявки');
  label(q('#dailyListJump'),kind==='today'?'К расписанию ›':'К списку заявок ›');
  q('#dailyListJump').disabled=kind==='today'?!todayReady:!allReady;
  const description=kind==='today'?today.map(d=>['bookings',d,env.slot(d.startSlot),d.serviceName||'Услуга',[d.name||'Клиент',d.courseId?'По курсу':d.certificateId?'По сертификату':''].filter(Boolean).join(' · '),d.status]):
   requests.map(({kind:source,data:d})=>[source,d,kinds[source],source==='certificates'?'Подарочный сертификат':d.serviceName||'Услуга',
   [source==='certificates'?d.from||'Клиент':d.name||'Клиент',source==='bookings'&&Number.isInteger(d.day)?env.date(d.day)+', '+env.slot(d.startSlot):''].filter(Boolean).join(' · '),'new']);
  const placeholder=kind==='today'?(todayReady?'Записей на сегодня нет.':statusNotice([states.bookings])):(allReady?'Новых заявок нет.':statusNotice(Object.values(states)));
  const sig=JSON.stringify([kind,day,placeholder,description.map(([s,d,...f])=>[s,d.id,...f])]);
  if(sig!==listKey){
   const old=list.scrollTop,current=document.activeElement;
   const active=current?.dataset?.dailyRow;
   const rows=description.map(([s,d,...f])=>{const r=makeRow(s,d,...f);r.dataset.dailyRow=s+':'+d.id;return r;});
   list.replaceChildren(...(rows.length?rows:[node('p',placeholder,'daily-empty')]));
   list.scrollTop=old;
   if(active)(rows.find(n=>n.dataset.dailyRow===active)||list).focus({preventScroll:true});
   listKey=sig;
  }
 }
 function open(){
  if(!activeAccount||host.open)return;
  if(pending){try{sessionStorage.setItem(sessionStorageKey,activeAccount);}catch{}fallbackAccount=activeAccount;}
  pending=false;kind='today';view='summary';resetList();host.showModal();render();
  q('#dailyTitle').focus({preventScroll:true});
  clearInterval(timer);timer=setInterval(render,15000);
 }
 function select(next,focus=false){if(kind!==next){kind=next;resetList();render();}if(focus)buttons.find(b=>b.dataset.summaryTab===kind).focus();}
 for(const b of buttons){
  b.onclick=()=>select(b.dataset.summaryTab);
  b.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   e.preventDefault();select(e.key==='Home'?'today':e.key==='End'?'new':kind==='today'?'new':'today',true);
  };
 }
 q('.daily-close').onclick=close;
 q('#dailyWork').onclick=close;
 q('#dailyDoneButton').onclick=close;
 q('#dailyFinish').onclick=()=>{view='results';render();q('#dailyTitle').focus({preventScroll:true});};
 q('#dailyBack').onclick=()=>{view='summary';render();q('#dailyFinish').focus({preventScroll:true});};
 q('#dailyListJump').onclick=()=>navigate(()=>env.jump(kind,env.now().day));
 host.addEventListener('close',()=>{clearInterval(timer);if(activeAccount&&host.contains(document.activeElement))trigger.focus();});
 trigger.onclick=open;
 return {
  auth(user){
   if(!user){
    activeAccount=fallbackAccount=null;pending=false;close();clearInterval(timer);list.replaceChildren();listKey='';renderBirthdays(null);
    for(const id of ['dailyTodayNum','dailyNewNum','dailyDone','dailyMoney'])label(q('#'+id),'—');
    for(const s of ['#dailyTodayNote','#dailyNewNote','#dailyDoneNote','#dailyMoneyNote','#dailyFinanceNote','[data-daily-money]'])for(const e of host.querySelectorAll(s))label(e,'');
    try{sessionStorage.removeItem(sessionStorageKey);}catch{}return;
   }
   activeAccount=user.uid||user.email||'admin';
   let last=fallbackAccount;try{last=sessionStorage.getItem(sessionStorageKey);}catch{}
   if(last===activeAccount)return;
   pending=true;
  },
  render(){
   if(pending&&activeAccount&&(Object.values(env.states()).every(s=>s==='ready')||env.states().bookings==='error')){
    open();
   }else render();
  },
  start(){
   // Give live snapshots a chance to arrive, but don't block the greeting offline.
   if(pending){const id=activeAccount;setTimeout(()=>{if(pending&&activeAccount===id)open();},900);}
  }
 };
}
