// День — номер календарного дня в часовом поясе студии; последний день включён.
export const WINDOW=180, WARN_DAYS=14;
export const states={pending:'Ожидает оплаты',active:'Активен',expiring:'Истекает',completed:'Завершён',expired:'Просрочен'};
export const courseType=s=>s?.type==='course';
export function totals(c){
 const {sessions:n,planned:p,completed:k}=c;
 if(![n,p,k].every(Number.isSafeInteger)||n<1||p<0||k<0||p+k>n)throw Error('Некорректные счётчики курса.');
 return {total:n,planned:p,done:k,remaining:n-k,available:n-p-k};
}
export const courseClosed=c=>c.closedAt!=null||c.deletedAt!=null;
export function status(c,day){const t=totals(c);return c.closedAt!=null?'completed':c.paidDay==null?'pending':!t.remaining?'completed':c.expiresDay<day?'expired':c.expiresDay-day<=WARN_DAYS?'expiring':'active';}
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
