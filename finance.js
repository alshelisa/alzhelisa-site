// Доходы строятся из исходных карточек: отдельной копии платежей и миграции нет.
const DAY=86400000;
const amountFormat=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:0,maximumFractionDigits:2});
const limit=100;
const labels={bookings:'Разовые сеансы',courses:'Курсы',certificates:'Сертификаты'};
const types={bookings:'Сеанс',courses:'Курс',certificates:'Сертификат'};
const buckets=Object.keys(labels);
const dateISO=day=>new Date(day*DAY).toISOString().slice(0,10);
const dateLabel=day=>dateISO(day).split('-').reverse().join('.');
function isDay(v){return Number.isInteger(v)&&v>=0&&v<=2932896;}
function inputDay(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
 const day=Date.parse(value+'T00:00:00Z')/DAY;
 return isDay(day)&&dateISO(day)===value?day:null;
}
const minutes=offset=>Number.isInteger(offset)&&offset>=-720&&offset<=840?offset:300;
function millis(value){
 if(typeof value?.toMillis!=='function')return null;
 const ms=value.toMillis();return Number.isFinite(ms)&&ms>=0?ms:null;
}
function dayAt(ms,offset){
 if(ms==null)return null;const day=Math.floor((ms+minutes(offset)*60000)/DAY);
 return isDay(day)?day:null;
}
export function financePeriod(mode,today,start='',end=''){
 if(!isDay(today))return null;
 if(mode==='today')return [today,today];
 if(mode==='week'){const monday=today-((today+3)%7);return [monday,monday+6];}
 if(mode==='month'){
  const d=new Date(today*DAY),a=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)/DAY,b=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)/DAY-1;
  return [a,b];
 }
 if(mode!=='custom')return null;
 const a=inputDay(start),b=inputDay(end);return a!=null&&b!=null&&a<=b?[a,b]:null;
}
// A confirmed historical receipt for this existing visit only. Never infer a day
// for other legacy bookings or create a second receipt for an existing booking.
function confirmedLegacyDay(kind,d){
 return kind==='bookings'&&d.id==='v0ITmjFqdpJy3fngO5SU'&&d.status==='completed'&&
  d.day===20806&&d.startSlot===34&&d.duration===45&&d.price===2000?20806:null;
}
export function financeRows(records,offset){
 const rows=[], unpriced=[];
 for(const kind of buckets){
  const seen=new Set();
  for(const d of records[kind]||[]){
   if(!d?.id||d.deletedAt!=null||d.deletePhase)continue;
   if(kind==='bookings'&&(d.status!=='completed'||d.courseId||d.certificateId))continue;
   if(kind==='courses'&&!isDay(d.paidDay)&&millis(d.paidAt)==null)continue;
   if(kind==='certificates'&&millis(d.paidAt)==null)continue;
   if(seen.has(d.id))continue;
   seen.add(d.id);
   const raw=kind==='certificates'?d.amount:d.price;
   const cents=typeof raw==='number'&&raw>=0?Math.round(raw*100):NaN;
   const at=millis(kind==='bookings'?d.completedAt:d.paidAt);
   const day=kind==='courses'&&isDay(d.paidDay)?d.paidDay:(dayAt(at,offset)??confirmedLegacyDay(kind,d));
   const item={kind,id:d.id,day,at,cents,record:d,client:String((kind==='certificates'?d.from:d.name)||'—'),title:kind==='certificates'?'Подарочный сертификат '+(d.serial||'AZ-'+d.id):String(d.serviceName||types[kind])};
   (Number.isSafeInteger(cents)?rows:unpriced).push(item);
  }
 }
 const order=(a,b)=>(b.day??-1)-(a.day??-1)||(b.at??-1)-(a.at??-1)||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id);
 return {rows:rows.sort(order),unpriced:unpriced.sort(order)};
}
export function financeTotals(rows){
 const sums={all:{cents:0,count:0},...Object.fromEntries(buckets.map(k=>[k,{cents:0,count:0}]))};
 for(const row of rows)for(const k of ['all',row.kind]){sums[k].cents+=row.cents;sums[k].count++;}
 return sums;
}
const money=cents=>amountFormat.format(cents/100)+' ₽';
function countText(n){
 const end=n%10,last=n%100;return n+' '+(last>=11&&last<=14?'операций':end===1?'операция':end>=2&&end<=4?'операции':'операций');
}
function el(type,text='',className=''){
 const node=document.createElement(type);if(text)node.textContent=text;if(className)node.className=className;return node;
}
export function financePanel(env){
 const q=s=>env.host.querySelector(s), presets=[...env.host.querySelectorAll('[data-finance-period]')];
 const custom=q('#financeDates'),start=q('#financeStart'),end=q('#financeEnd'),summary=q('#financeSummary'),ledger=q('#financeLedger'),unknown=q('#financeUnknown'),note=q('#financeUnavailable');
 let mode='month',expand=false,n=limit,u=limit,shown=false;
 const resetRows=()=>{n=u=limit;};
 function row(item){
  const link=el('button','','finance-entry');link.type='button';
  link.setAttribute('aria-label','Открыть '+item.title+', '+item.client+', '+(item.day==null?'без даты':dateLabel(item.day))+', '+money(item.cents));
  const info=el('span','','finance-info');info.append(el('strong',item.title),el('small',item.client));
  const kind=el('span',types[item.kind],'finance-kind finance-'+item.kind);
  link.append(el('span',item.day==null?'Без даты':dateLabel(item.day),'finance-date'),kind,info,el('strong',money(item.cents),'finance-money'),el('span','›','finance-arrow'));
  link.onclick=()=>env.open(item.kind,item.record);return link;
 }
 function table(entries,cap,destination,empty,more){
  const result=document.createDocumentFragment(),h=el('div','','finance-tablehead');
  for(const t of ['Дата','Источник','Услуга / клиент','Сумма',''])h.append(el('span',t));
  if(entries.length){result.append(h);for(const ent of entries.slice(0,cap))result.append(row(ent));}
  else result.append(el('p',empty,'finance-empty'));
  if(entries.length>cap){
   const btn=el('button','Показать ещё ('+Math.min(limit,entries.length-cap)+')','ghost finance-more');btn.type='button';btn.onclick=more;result.append(btn);
  }
  destination.replaceChildren(result);
 }
 function render(){
  if(!shown)return;
  const day=env.today(), status=env.states(), range=financePeriod(mode,day,start.value,end.value);
  presets.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.financePeriod===mode)));
  custom.hidden=mode!=='custom';q('#financeRange').textContent=range?dateLabel(range[0])+' — '+dateLabel(range[1]):'Период не выбран';
  const failed=status.includes('error'), ready=status.every(s=>s==='ready'), wait=failed?'Не удалось загрузить все данные. Итоги не рассчитаны.':!ready?'Загружаю данные для расчёта…':!range?'Укажите даты начала и окончания периода.':'';
  note.textContent=wait;summary.replaceChildren();ledger.replaceChildren();unknown.hidden=true;q('#financeMissing').textContent='';q('#financeCount').textContent='';
  if(!ready)return;
  const {rows,unpriced}=financeRows(env.records(),env.offset());
  if(range){
   const selected=rows.filter(x=>x.day!=null&&x.day>=range[0]&&x.day<=range[1]), totals=financeTotals(selected);
   for(const key of ['all',...buckets]){
    const card=el('div','','finance-card finance-'+key);
    card.append(el('span',labels[key]||'Всего за период'),el('strong',money(totals[key].cents)),el('small',countText(totals[key].count)));summary.append(card);
   }
   q('#financeCount').textContent=countText(selected.length);
   table(selected,n,ledger,'За выбранный период поступлений нет.',()=>{n+=limit;render();});
  }
  const missing=unpriced.filter(x=>x.day==null||range&&x.day>=range[0]&&x.day<=range[1]).length;
  if(missing)q('#financeMissing').textContent='Записи без сохранённой суммы не включены в расчёт: '+missing+'.';
  const noDate=rows.filter(x=>x.day==null);unknown.hidden=noDate.length===0;
  if(noDate.length){
   const z=financeTotals(noDate).all;q('#financeNoDateTitle').textContent='Без даты · '+countText(z.count)+' · '+money(z.cents);
   if(expand)table(noDate,u,q('#financeNoDateList'),'Нет записей.',()=>{u+=limit;render();});
  }
 }
 for(const b of presets)b.onclick=()=>{
  mode=b.dataset.financePeriod;resetRows();
  if(mode==='custom'&&(!start.value||!end.value)){start.value=dateISO(env.today());end.value=start.value;}
  render();if(mode==='custom')start.focus();
 };
 for(const field of [start,end])field.onchange=()=>{resetRows();render();};
 unknown.ontoggle=()=>{expand=unknown.open;if(expand)render();else q('#financeNoDateList').replaceChildren();};
 return {render,show(active){shown=active;if(active)render();},reset(){mode='month';shown=false;expand=false;unknown.open=false;unknown.hidden=true;start.value=end.value='';summary.replaceChildren();ledger.replaceChildren();q('#financeNoDateList').replaceChildren();resetRows();}};
}
