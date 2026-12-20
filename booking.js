// Общая логика расписания и заявок. Все даты и время — по часовому поясу студии.
import { db } from './fb.js';
import { courseType,checkDay,totals } from './course-model.js';
import { validPhone } from './phone.js';
import { collection, doc, runTransaction, serverTimestamp, onSnapshot, getDocFromServer, getDocsFromServer, query, where } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

export const DAY = 86400000, STEP = 30, REST = 15;
export const WEEKDAYS = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
export const WEEKDAYS_FULL = ['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];
export const STATUS = {new:'Новая',confirmed:'Подтверждена',completed:'Выполнена',cancelled:'Отменена'};
export const emptySlots = () => Array(48).fill('');
export const timeText = m => String(Math.floor(m / 60)).padStart(2,'0') + ':' + String(m % 60).padStart(2,'0');
export const slotText = s => timeText(s * STEP);
export function timeNumber(v) {
  if (!/^\d{2}:\d{2}$/.test(v || '')) return NaN;
  const [h,m] = v.split(':').map(Number);
  return h >= 0 && h < 24 && m >= 0 && m < 60 ? h*60+m : NaN;
}
export function parseDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return NaN;
  const ms = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(ms)) return NaN;
  const day = ms/DAY;
  return dateText(day) === value ? day : NaN;
}
export function dateText(day) { return new Date(day*DAY).toISOString().slice(0,10); }
export function displayDate(day) { return dateText(day).split('-').reverse().join('.'); }
export function weekday(day) { return ((day+4)%7+7)%7; }
export function localNow(offset, now=Date.now()) {
  const ms=now+offset*60000, day=Math.floor(ms/DAY);
  return {day, minute:(ms-day*DAY)/60000};
}
export const blockCount = duration => Math.ceil((duration+REST)/STEP);
export function defaultSchedule() {
  return {utcOffsetMinutes:300,requireRestBeforeClose:true,days:WEEKDAYS.map((_,i)=>({
    enabled:true,start:(i===0||i===6)?660:600,end:(i===0||i===6)?1200:1260,breaks:[]
  }))};
}
export function compileSchedule(input) {
  if (!Number.isInteger(input.utcOffsetMinutes)||input.utcOffsetMinutes < -720||input.utcOffsetMinutes>840) throw Error('Укажите корректный часовой пояс UTC.');
  if (typeof input.requireRestBeforeClose!=='boolean'||!Array.isArray(input.days)||input.days.length!==7) throw Error('Некорректное расписание.');
  const compileDay=(d,label)=>{
    if (typeof d.enabled!=='boolean'||!Number.isInteger(d.start)||!Number.isInteger(d.end)||d.start<0||d.end>1439||d.start>=d.end)
      throw Error(label+': начало должно быть раньше конца.');
    const breaks=(d.breaks||[]).map(x=>({start:x.start,end:x.end})).sort((a,b)=>a.start-b.start);
    breaks.forEach((b,j)=>{
      if (!Number.isInteger(b.start)||!Number.isInteger(b.end)||b.start>=b.end||b.start<d.start||b.end>d.end||(j&&b.start<breaks[j-1].end))
        throw Error(label+': перерывы должны быть внутри рабочего времени и не пересекаться.');
    });
    const maxProcedure=Array(48).fill(0), maxBlock=Array(48).fill(0);
    if(d.enabled) for(let slot=0;slot<48;slot++){
      const m=slot*STEP;
      if(m<d.start||m>=d.end||breaks.some(b=>m>=b.start&&m<b.end))continue;
      const next=breaks.find(b=>b.start>m);
      const boundary=next?next.start:d.end;
      maxProcedure[slot]=boundary-m;
      maxBlock[slot]=next||input.requireRestBeforeClose?boundary-m:1470-m;
    }
    return {enabled:d.enabled,start:d.start,end:d.end,breaks,maxProcedure,maxBlock};
  };
  const days=input.days.map((d,i)=>compileDay(d,WEEKDAYS_FULL[i]));
  const mode=input.mode==='individual'?'individual':'weekly';
  const overrides={};
  for(const [key,d] of Object.entries(input.overrides||{})){
    if(!/^\d+$/.test(key)||!Number.isSafeInteger(Number(key)))throw Error('Некорректная дата.');
    overrides[key]=compileDay(d,displayDate(Number(key)));
  }
  if(Object.keys(overrides).length>400)throw Error('Можно настроить до 400 отдельных дат.');
  return {utcOffsetMinutes:input.utcOffsetMinutes,requireRestBeforeClose:input.requireRestBeforeClose,days,mode,overrides};
}
// Apply one template to multiple explicit dates, preserving every other override.
export function applyScheduleDates(schedule,dates,template){
  const unique=[...new Set(dates)];
  if(!unique.length||unique.some(day=>!Number.isSafeInteger(day)||day<0))throw Error('Выберите корректные даты.');
  const overrides={...schedule.overrides};
  for(const day of unique){
    if(template===null)delete overrides[String(day)];
    else overrides[String(day)]={enabled:template.enabled,start:template.start,end:template.end,breaks:template.breaks.map(b=>({...b}))};
  }
  return compileSchedule({...schedule,overrides});
}
export function daySchedule(schedule,day){
  return schedule?.overrides?.[String(day)] || (schedule?.mode==='individual'?null:schedule?.days?.[weekday(day)]);
}
export function fitsSchedule(schedule,day,slot,duration) {
  if(!schedule||!Number.isInteger(day)||!Number.isInteger(slot)||slot<0||slot>47||!Number.isInteger(duration)||duration<1)return false;
  const d=daySchedule(schedule,day);
  return !!d?.enabled && duration<=d.maxProcedure?.[slot] && duration+REST<=d.maxBlock?.[slot];
}
export function portions(day,slot,count) {
  const end=slot+count;
  const parts=[{day,start:slot,end:Math.min(48,end)}];
  if(end>48)parts.push({day:day+1,start:0,end:end-48});
  return parts;
}
export const isNonWorkingDay = (schedule,day) => !!schedule && Number.isInteger(day) && !daySchedule(schedule,day)?.enabled;
function fitsOffDay(slot,duration){
 return Number.isInteger(slot)&&slot>=0&&slot<48&&Number.isInteger(duration)&&duration>0&&slot+blockCount(duration)<=48;
}
export function availableSlots(schedule,day,duration,occupied,now=Date.now()){
 return listAvailableSlots(schedule,day,duration,occupied,now,false);
}
export function manualBookingSlots(schedule,day,duration,occupied,now=Date.now()){
 return listAvailableSlots(schedule,day,duration,occupied,now,isNonWorkingDay(schedule,day));
}
function listAvailableSlots(schedule,day,duration,occupied,now,offDay){
  if(!schedule||!Number.isInteger(day)||!Number.isInteger(duration)||duration<=0)return [];
  const local=localNow(schedule.utcOffsetMinutes,now);
  if(day<local.day||day>local.day+365)return [];
  return Array.from({length:48},(_,i)=>i).filter(slot=>
    (day!==local.day||slot*STEP>local.minute) && (offDay?fitsOffDay(slot,duration):fitsSchedule(schedule,day,slot,duration)) &&
    portions(day,slot,blockCount(duration)).every(p=>{
      const slots=occupied[p.day];
      return Array.isArray(slots)&&slots.length===48&&slots.slice(p.start,p.end).every(x=>x==='');
    })
  );
}
export function readBusy(snap) {
  if(!snap.exists()) return emptySlots();
  const slots=snap.data().slots;
  if(!Array.isArray(slots)||slots.length!==48||!slots.every(v=>typeof v==='string')) throw Error('Некорректные данные занятости.');
  return slots.slice();
}
export function watchSchedule(onValue,onError) {
  return onSnapshot(doc(db,'settings','schedule'),s=>{
    try {onValue(s.exists()?compileSchedule(s.data()):null);}catch(e){onError(e);}
  },onError);
}
export function watchBusy(day,onValue,onError) {
  return onSnapshot(doc(db,'busy',String(day)),{includeMetadataChanges:true},s=>{
    if(s.metadata?.fromCache)return;
    try{onValue(readBusy(s));}catch(e){onError(e);}
  },onError);
}
export const toCertificateCents=price=>Math.round(price*100);
export function certificateBalance(c){
  const used=c.sessionUsedCents??0,nominal=toCertificateCents(c.amount);
  return {used,remaining:nominal-used};
}
export function certificateCanBook(c){
  return !!c && !c.deletePhase && c.status==='confirmed' && typeof c.paidAt?.toMillis==='function';
}
function certificateSpend(c,cost,approved){
  if(!certificateCanBook(c))throw Error('Можно назначать сеансы только по действующему оплаченному сертификату.');
  if(!Number.isSafeInteger(cost)||cost<0)throw Error('Некорректная стоимость сеанса.');
  const {used,remaining}=certificateBalance(c);
  if(!Number.isSafeInteger(used+cost)||used<0||!Number.isSafeInteger(remaining))throw Error('Некорректный остаток сертификата.');
  if(cost>Math.max(remaining,0)&&!(Number.isSafeInteger(approved)&&Math.max(0,cost-remaining)<=approved)){
    const err=Error('Стоимость сеанса превышает остаток сертификата.');
    err.certificateWarning={remaining,cost,excess:Math.max(0,cost-remaining)};
    throw err;
  }
  return used+cost;
}

export async function createBooking(input) {
  if(input.courseId&&input.certificateId)throw Error('Выберите один способ записи.');
  const booking=doc(collection(db,'bookings'));
  return runTransaction(db,async tx=>{
    const scheduleSnap=await tx.get(doc(db,'settings','schedule'));
    const cr=input.courseId?doc(db,'courses',input.courseId):null;
    const certRef=input.certificateId?doc(db,'certificates',input.certificateId):null;
    const [serviceSnap,certSnap]=await Promise.all([tx.get(cr||doc(db,'services',input.serviceId)),certRef?tx.get(certRef):null]);
    const cert=certSnap?.data();
    if(!scheduleSnap.exists())throw Error('Расписание ещё не настроено.');
    if(!serviceSnap.exists())throw Error('Услуга больше недоступна.');
    const schedule=compileSchedule(scheduleSnap.data()), raw=serviceSnap.data();
    if(!cr&&courseType(raw))throw Error('Для курса оформите заявку на покупку.');
    const service=cr?{...raw,name:raw.serviceName}:raw;
    if(cr){if(raw.deletePhase)throw Error('Курс удаляется.');checkDay(raw,input.day,localNow(schedule.utcOffsetMinutes).day);if(input.serviceId!==raw.serviceId)throw Error('Услуга курса изменилась.');}
    const duration=Number(service.duration);
    const slot=Number(input.startSlot), day=Number(input.day), count=blockCount(duration);
    const offDay=isNonWorkingDay(schedule,day),approved=input.approvedOutsideWorkday===day;
    if(approved&&!offDay)throw Error('Расписание изменилось: день теперь рабочий. Проверьте выбранное время и попробуйте снова.');
    if(!Number.isInteger(duration)||duration<1||!(offDay?approved&&fitsOffDay(slot,duration):fitsSchedule(schedule,day,slot,duration)))throw Error('Это время недоступно. Выберите другое.');
    const now=localNow(schedule.utcOffsetMinutes);
    if(day<now.day||day>now.day+365||(day===now.day&&slot*STEP<=now.minute))throw Error('Выберите будущее время.');
    if(duration!==input.duration||service.name!==input.serviceName||service.price!==input.price)throw Error('Услуга изменилась. Выберите её заново.');
    const name=(cr?raw.name:input.name).trim(),phone=(cr?raw.phone:input.phone).trim(),note=input.note.trim();
    if(name.length<2||name.length>100||!validPhone(phone)||note.length>1000)throw Error('Проверьте имя, телефон и пожелания.');
    const data={serviceId:input.serviceId,serviceName:service.name,duration,price:service.price,
      day,startSlot:slot,slotCount:count,utcOffsetMinutes:schedule.utcOffsetMinutes,
      name,phone,note,status:offDay?'confirmed':'new',createdAt:serverTimestamp(),...(offDay?{outsideWorkday:true}:{})};
    const cost=certRef?toCertificateCents(service.price):0;
    const used=certRef?certificateSpend(cert,cost,input.approvedCertificateExcess):0;
    const parts=portions(day,slot,count);
    const refs=parts.map(p=>doc(db,'busy',String(p.day)));
    const snapshots=await Promise.all(refs.map(ref=>tx.get(ref)));
    const updated=snapshots.map((snap,i)=>{
      const slots=readBusy(snap), p=parts[i];
      if(!slots.slice(p.start,p.end).every(x=>x===''))throw Error('Это время уже занято. Выберите другое.');
      slots.fill(booking.id,p.start,p.end);return slots;
    });
    if(cr){data.courseId=input.courseId;data.status='confirmed';data.price=0;tx.update(cr,{planned:raw.planned+1});}
    if(certRef){
      data.certificateId=input.certificateId;data.certificateCostCents=cost;data.status='confirmed';
      tx.update(certRef,{sessionUsedCents:used,sessionPlanned:(cert.sessionPlanned??0)+1,sessionCount:(cert.sessionCount??0)+1});
    }
    tx.set(booking,data);
    refs.forEach((ref,i)=>tx.set(ref,{slots:updated[i],lastBookingId:booking.id}));
    return booking.id;
  });
}
export async function removeBooking(id,{onlyNew=false,onlyOrphan=false}={}){
  const ref=doc(db,'bookings',id);
  return runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists()){if(onlyOrphan)return false;throw Error('Запись уже удалена.');}
    const b=snap.data(),isCourse=!!b.courseId;
    if(b.courseId&&b.certificateId)throw Error('У сеанса две связи. Удаление остановлено.');
    if(onlyNew&&(b.status!=='new'||b.courseId||b.certificateId))throw Error('Эта заявка уже обработана.');
    const parentId=b.courseId||b.certificateId;
    const parentRef=parentId?doc(db,isCourse?'courses':'certificates',parentId):null;
    const parent=parentRef?(await tx.get(parentRef)).data():null;
    const orphan=!!parentRef&&(!parent||parent.deletedAt!=null);
    if(onlyOrphan&&!orphan)return false;
    if(parent?.deletePhase&&!orphan)throw Error('Сначала завершите удаление карточки.');
    const planned=['new','confirmed'].includes(b.status)?1:0,completed=b.status==='completed'?1:0;
    let changes=null;
    if(parentRef&&!orphan){
      if(isCourse&&(planned||completed)){
        if(parent.planned<planned||parent.completed<completed)throw Error('Счётчик сеансов курса изменился.');
        changes={planned:parent.planned-planned,completed:parent.completed-completed,lastRemovedVisitId:id};
      }
      if(!isCourse){
        const cents=(planned||completed)?b.certificateCostCents:0;
        if(!Number.isSafeInteger(cents)||cents<0||parent.sessionUsedCents<cents||parent.sessionPlanned<planned||!(parent.sessionCount>0))throw Error('Остаток или счётчик сертификата изменился.');
        changes={sessionUsedCents:parent.sessionUsedCents-cents,sessionPlanned:parent.sessionPlanned-planned,sessionCount:parent.sessionCount-1};
      }
    }
    const parts=portions(b.day,b.startSlot,b.slotCount);
    const refs=parts.map(p=>doc(db,'busy',String(p.day)));
    const occupied=await Promise.all(refs.map(r=>tx.get(r)));
    occupied.forEach((ss,i)=>{
      if(!ss.exists())return;
      const slots=readBusy(ss),p=parts[i];let changed=false;
      for(let j=p.start;j<p.end;j++)if(slots[j]===id){slots[j]='';changed=true;}
      if(changed)tx.set(refs[i],{slots,lastBookingId:''});
    });
    if(changes)tx.update(parentRef,changes);
    tx.delete(ref);
    return true;
  });
}

export async function changeBooking(id,action,{onlyNew=false}={}) {
  if(action==='delete')return removeBooking(id,{onlyNew});
  const ref=doc(db,'bookings',id);
  return runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists())throw Error('Запись уже удалена.');
    const b=snap.data();
    if(onlyNew&&(b.status!=='new'||b.courseId))throw Error('Эта заявка уже обработана.');
    const cr=b.courseId?doc(db,'courses',b.courseId):null;
    const c=cr?(await tx.get(cr)).data():null;
    const certRef=b.certificateId?doc(db,'certificates',b.certificateId):null;
    const cert=certRef?(await tx.get(certRef)).data():null;
    if(certRef){
      if(!cert||!certificateCanBook(cert)||b.status!=='confirmed'||!(cert.sessionPlanned>0)||!(cert.sessionUsedCents>=b.certificateCostCents))throw Error('Состояние сеанса или сертификата изменилось.');
    }
    if(cr){if(!c)throw Error('Курс не найден.');if(c.deletePhase)throw Error('Курс удаляется.');totals(c);if(['cancelled','completed'].includes(action)&&c.planned<1)throw Error('Счётчики курса изменились.');}
    if(action==='confirmed'||action==='completed'){
      if(!['new','confirmed'].includes(b.status))throw Error('Запись уже закрыта.');
      if(cr&&action==='completed')tx.update(cr,{planned:c.planned-1,completed:c.completed+1});
      if(certRef&&action==='completed')tx.update(certRef,{sessionPlanned:cert.sessionPlanned-1});
      // Only standalone visits start income; linked visits keep their existing transaction schema.
      tx.update(ref,action==='completed'&&!cr&&!certRef?{status:action,completedAt:serverTimestamp()}:{status:action});return;
    }
    if(action!=='cancelled')throw Error('Неизвестное действие.');
    if(action==='cancelled'&&!['new','confirmed'].includes(b.status))throw Error('Запись уже закрыта.');
    const parts=portions(b.day,b.startSlot,b.slotCount);
    const refs=parts.map(p=>doc(db,'busy',String(p.day)));
    const snaps=await Promise.all(refs.map(r=>tx.get(r)));
    snaps.forEach((ss,i)=>{
      if(!ss.exists())return;
      const slots=readBusy(ss),p=parts[i];let changed=false;
      for(let j=p.start;j<p.end;j++)if(slots[j]===id){slots[j]='';changed=true;}
      if(changed)tx.set(refs[i],{slots,lastBookingId:''});
    });
    if(cr)tx.update(cr,{planned:c.planned-1});
    if(certRef)tx.update(certRef,{sessionPlanned:cert.sessionPlanned-1,sessionUsedCents:cert.sessionUsedCents-b.certificateCostCents});
    tx.update(ref,{status:'cancelled',previousStatus:b.status});
  });
}

// Перенос и восстановление: читаем все затронутые дни до первой записи,
// освобождаем только слоты этой заявки, затем резервируем новое время.
export async function moveBooking(id,day,slot,restore=false,approvedCertificateExcess=null){
  const ref=doc(db,'bookings',id);
  return runTransaction(db,async tx=>{
    const [bs,ss]=await Promise.all([tx.get(ref),tx.get(doc(db,'settings','schedule'))]);
    if(!bs.exists()||!ss.exists())throw Error('Запись или расписание недоступны.');
    const b=bs.data(),cfg=compileSchedule(ss.data());
    if(restore?b.status!=='cancelled':!['new','confirmed'].includes(b.status))throw Error('Статус записи изменился.');
    if(restore&&(day!==b.day||slot!==b.startSlot))throw Error('Восстановите на исходную дату.');
    const now=localNow(cfg.utcOffsetMinutes);
    if(day<now.day||day>now.day+365||(day===now.day&&slot*30<=now.minute)||!fitsSchedule(cfg,day,slot,b.duration))throw Error('Это время недоступно по расписанию.');
    const cr=b.courseId?doc(db,'courses',b.courseId):null, c=cr?(await tx.get(cr)).data():null;
    if(cr){if(!c)throw Error('Курс не найден.');if(c.deletePhase)throw Error('Курс удаляется.');checkDay(c,day,now.day,restore);}
    const certRef=b.certificateId?doc(db,'certificates',b.certificateId):null;
    const cert=certRef?(await tx.get(certRef)).data():null;
    if(certRef&&!certificateCanBook(cert))throw Error('Сертификат не действует.');
    const used=certRef&&restore?certificateSpend(cert,b.certificateCostCents,approvedCertificateExcess):0;
    const old=portions(b.day,b.startSlot,b.slotCount),count=blockCount(b.duration),next=portions(day,slot,count);
    const dates=[...new Set([...old,...next].map(p=>p.day))];
    const refs=dates.map(d=>doc(db,'busy',String(d)));
    const snaps=await Promise.all(refs.map(r=>tx.get(r)));
    const map=Object.fromEntries(dates.map((d,i)=>[d,readBusy(snaps[i])]));
    for(const p of old)for(let j=p.start;j<p.end;j++)if(map[p.day][j]===id)map[p.day][j]='';
    for(const p of next){
      if(!map[p.day].slice(p.start,p.end).every(x=>x===''))throw Error('Выбранное время уже занято. Выберите другое.');
      map[p.day].fill(id,p.start,p.end);
    }
    refs.forEach((r,i)=>tx.set(r,{slots:map[dates[i]],lastBookingId:id}));
    if(cr&&restore)tx.update(cr,{planned:c.planned+1});
    if(certRef&&restore)tx.update(certRef,{sessionUsedCents:used,sessionPlanned:cert.sessionPlanned+1});
    const status=restore?(b.previousStatus==='confirmed'?'confirmed':'new'):b.status;
    tx.update(ref,{day,startSlot:slot,slotCount:count,utcOffsetMinutes:cfg.utcOffsetMinutes,status,updatedAt:serverTimestamp()});
  });
}

// Delete only bookings linked to the approved parent. Reserve the parent before
// rechecking the approved list; unfinished confirmed deletions can be resumed.
export async function deleteBookingGroup(kind,id,{onlyNew=false,approve}={}){
  if(!['courses','certificates'].includes(kind)||!id||typeof approve!=='function')throw Error('Не удалось определить, что удалять.');
  const dbParent=doc(db,kind,id),isCourse=kind==='courses',link=isCourse?'courseId':'certificateId';
  const label=isCourse?'курс':'сертификат';
  const live=async()=> (await getDocsFromServer(query(collection(db,'bookings'),where(link,'==',id)))).docs;
  const verifyParent=snap=>{
    if(!snap.exists()||snap.data().deletedAt!=null)throw Error('Карточка уже удалена.');
    const data=snap.data();
    if(onlyNew&&(isCourse?(data.paidDay!=null||data.acceptedAt!=null):data.status!=='new'))throw Error('Эта заявка уже обработана.');
    return data;
  };
  const [snapshot,approved]=await Promise.all([getDocFromServer(dbParent),live()]);
  const initial=verifyParent(snapshot),remainingCount=approved.length;
  const prompt=(initial.deletePhase==='ready'?'Продолжить удаление? ':'')+
    (remainingCount?'С карточкой связано сеансов: '+remainingCount+' (включая завершённые и отменённые). Удалить '+label+' и все эти сеансы из календаря?':'Связанных сеансов нет. Удалить '+label+'?');
  if(!await approve(prompt))return false;
  let token=doc(collection(db,'bookings')).id,inReady=false;
  let rows;
  try{
    const started=await runTransaction(db,async tx=>{
      const current=verifyParent(await tx.get(dbParent));
      if(current.deletePhase==='ready')return {token:current.deleteToken,ready:true};
      tx.update(dbParent,{deletePhase:'verify',deleteToken:token,deleteLeft:null});
      return {token,ready:false};
    });
    token=started.token;inReady=started.ready;
    rows=await live();
    if(!inReady){
      const before=new Set(approved.map(x=>x.id));
      if(rows.length!==before.size||rows.some(x=>!before.has(x.id)))throw Error('Список сеансов изменился. Нажмите «Удалить» ещё раз, чтобы подтвердить актуальный список.');
      await runTransaction(db,async tx=>{
        const data=verifyParent(await tx.get(dbParent));
        if(data.deleteToken!==token||data.deletePhase!=='verify')throw Error('Удаление уже открыто в другой вкладке.');
        tx.update(dbParent,{deletePhase:'ready',deleteLeft:rows.length});
      });
      inReady=true;
    }
    // Keep well below Firestore transaction limits even for long lists.
    for(let from=0;from<rows.length;from+=8){
      const group=rows.slice(from,from+8);
      await runTransaction(db,async tx=>{
        const snap=await tx.get(dbParent);
        if(!snap.exists()||snap.data().deletedAt!=null)return;
        const parent=snap.data();
        if(parent.deleteToken!==token||parent.deletePhase!=='ready')throw Error('Удаление прервано.');
        const sessions=(await Promise.all(group.map(x=>tx.get(x.ref)))).filter(x=>x.exists());
        if(!sessions.length)return;
        if(parent.deleteLeft<sessions.length)throw Error('Список сеансов изменился.');
        const days=new Map();
        for(const session of sessions){
          const b=session.data();
          if(b[link]!==id)throw Error('Связь сеанса изменилась.');
          for(const p of portions(b.day,b.startSlot,b.slotCount)){
            if(!days.has(p.day))days.set(p.day,[]);
            days.get(p.day).push({...p,id:session.id});
          }
        }
        const busy=await Promise.all([...days].map(async([day,parts])=>({snap:await tx.get(doc(db,'busy',String(day))),parts})));
        for(const {snap:s,parts} of busy){
          if(!s.exists())continue;
          const slots=readBusy(s);let changed=false;
          for(const p of parts)for(let j=p.start;j<p.end;j++)if(slots[j]===p.id){slots[j]='';changed=true;}
          if(changed)tx.set(s.ref,{slots,lastBookingId:''});
        }
        sessions.forEach(s=>tx.delete(s.ref));
        tx.update(dbParent,{deleteLeft:parent.deleteLeft-sessions.length});
      });
    }
    if((await live()).length)throw Error('Не все сеансы удалены.');
    await runTransaction(db,async tx=>{
      const snap=await tx.get(dbParent);
      if(!snap.exists()||snap.data().deletedAt!=null)return;
      const data=snap.data();
      if(data.deletePhase!=='ready'||data.deleteToken!==token||data.deleteLeft!==0)throw Error('Удаление ещё не завершено.');
      if(isCourse)tx.update(dbParent,{deletedAt:serverTimestamp(),deletePhase:'done'});
      else tx.delete(dbParent);
    });
    return true;
  }catch(e){
    if(!inReady){
      try{await runTransaction(db,async tx=>{
        const snap=await tx.get(dbParent);
        if(snap.exists()&&snap.data().deletePhase==='verify'&&snap.data().deleteToken===token){
          tx.update(dbParent,{deletePhase:null,deleteToken:null,deleteLeft:null});
        }
      });}catch{}
    }
    if(inReady)throw Error('Удаление не завершилось. Нажмите «Продолжить удаление», чтобы завершить.');
    throw e;
  }
}
