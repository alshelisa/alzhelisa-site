// День — номер календарного дня в часовом поясе студии; последний день включён.
export const WINDOW=180;
export const states={pending:'Ожидает оплаты',active:'Активен',completed:'Завершён',expired:'Просрочен'};
export const courseType=s=>s?.type==='course';
export function totals(c){
 const {sessions:n,planned:p,completed:k}=c;
 if(![n,p,k].every(Number.isSafeInteger)||n<1||p<0||k<0||p+k>n)throw Error('Некорректные счётчики курса.');
 return {total:n,planned:p,done:k,remaining:n-k,available:n-p-k};
}
export const courseClosed=c=>c.closedAt!=null||c.deletedAt!=null;
export function status(c,day){const t=totals(c);return c.closedAt!=null?'completed':c.paidDay==null?'pending':!t.remaining?'completed':c.expiresDay<day?'expired':'active';}
const nameKey=value=>String(value??'').trim().toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/\s+/g,' ');
export function matchesCourse(c,query){
 const term=String(query??'').trim();
 if(!term)return true;
 if(/^[+\d\s().\-\u2010-\u2015]+$/.test(term)){
  const needle=term.replace(/\D/g,''), phone=String(c.phone??'').replace(/\D/g,'');
  if(!needle)return false;
  const national=/^[78]\d{10}$/.test(phone)?phone.slice(1):/^\d{10}$/.test(phone)?phone:null;
  return national===null?phone.includes(needle):[national,'7'+national,'8'+national].some(n=>n.includes(needle));
 }
 return nameKey(c.name).includes(nameKey(term));
}
export function numberVisits(bookings, courses) {
 const groups=new Map(), labels=new Map(), byId=new Map(courses.map(c=>[c.id,c]));
 for(const b of bookings) {
  if(!b.courseId||!['new','confirmed','completed'].includes(b.status))continue;
  if(!groups.has(b.courseId))groups.set(b.courseId,[]);
  groups.get(b.courseId).push(b);
 }
 for(const [id,visits] of groups) {
  const total=byId.get(id)?.sessions;
  if(!Number.isSafeInteger(total)||total<visits.length)continue;
  visits.sort((a,b)=>a.day-b.day||a.startSlot-b.startSlot||a.id.localeCompare(b.id));
  visits.forEach((b,i)=>labels.set(b.id,'Сеанс '+(i+1)+' из '+total));
 }
 return labels;
}
export function checkDay(c,day,today,extra=true){
 const t=totals(c);if(courseClosed(c))throw Error('Курс закрыт.');if(c.paidDay==null)throw Error('Сначала подтвердите оплату.');
 if(c.expiresDay<today||day>c.expiresDay||day<c.paidDay)throw Error('Дата вне срока действия курса.');
 if(!t.remaining||(extra&&!t.available))throw Error('Нет доступных для назначения сеансов.');
}
