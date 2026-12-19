import {db} from './fb.js';
import {validPhone} from './phone.js';
import {collection,doc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {localNow} from './booking.js';
import {courseType,courseClosed,WINDOW,totals} from './course-model.js';
export async function buyCourse(s,name,phone){
 name=name.trim();phone=phone.trim();if(name.length<2||name.length>100||!validPhone(phone))throw Error('Проверьте имя и полный номер телефона.');
 const ref=doc(collection(db,'courses'));
 return runTransaction(db,async tx=>{
  const snap=await tx.get(doc(db,'services',s.id));if(!snap.exists())throw Error('Услуга недоступна.');
  const v=snap.data();if(!courseType(v)||v.name!==s.name||v.price!==s.price||v.sessions!==s.sessions||v.duration!==s.duration)throw Error('Условия курса изменились. Откройте форму заново.');
  const c={serviceId:s.id,serviceName:v.name,price:v.price,duration:v.duration,sessions:v.sessions,name,phone,planned:0,completed:0,paidDay:null,expiresDay:null,createdAt:serverTimestamp()};
  totals(c);tx.set(ref,c);return ref.id;
 });
}
export const isNewCourse=c=>c.paidDay==null&&c.acceptedAt==null&&!courseClosed(c);
export async function acceptCourse(id){
 const ref=doc(db,'courses',id);
 return runTransaction(db,async tx=>{
  const snap=await tx.get(ref);
  if(!snap.exists()||!isNewCourse(snap.data()))throw Error('Эта заявка уже обработана.');
  tx.update(ref,{acceptedAt:serverTimestamp()});
 });
}
export async function closeCourse(id,action,{onlyNew=false}={}){
 if(!['complete','delete'].includes(action))throw Error('Неизвестное действие.');
 const ref=doc(db,'courses',id);
 return runTransaction(db,async tx=>{
  const snap=await tx.get(ref);
  if(!snap.exists()||snap.data().deletedAt!=null)throw Error('Курс уже удалён.');
  const c=snap.data(), n=totals(c);
  if(onlyNew&&!isNewCourse(c))throw Error('Эта заявка уже обработана.');
  if(n.planned)throw Error('Сначала завершите или отмените назначенные сеансы.');
  if(action==='complete'&&(c.paidDay==null||c.closedAt!=null||!n.remaining))throw Error('Нет активного оплаченного курса для завершения.');
  tx.update(ref,{[action==='complete'?'closedAt':'deletedAt']:serverTimestamp()});
 });
}
export async function updateTerm(id,action,newDay,reason=''){
 const ref=doc(db,'courses',id),ev=doc(collection(ref,'history'));
 return runTransaction(db,async tx=>{
  const [cs,ss]=await Promise.all([tx.get(ref),tx.get(doc(db,'settings','schedule'))]);
  if(!cs.exists())throw Error('Курс не найден.');
  const c=cs.data();if(courseClosed(c))throw Error('Курс закрыт.');
  const day=localNow(ss.data()?.utcOffsetMinutes??300).day;
  if(action==='pay'){if(c.paidDay!=null)throw Error('Оплата уже подтверждена.');
   tx.update(ref,{paidDay:day,expiresDay:day+WINDOW,paidAt:serverTimestamp()});
   tx.set(ev,{action:'pay',at:serverTimestamp(),end:day+WINDOW});return;
  }
  if(action!=='extend'||c.paidDay==null||!Number.isSafeInteger(newDay)||newDay<=c.expiresDay||newDay<day||reason.length>300)throw Error('Выберите более позднюю дату не раньше сегодняшнего дня.');
  tx.update(ref,{expiresDay:newDay});tx.set(ev,{action:'extend',at:serverTimestamp(),from:c.expiresDay,end:newDay,reason:reason.trim()});
 });
}
