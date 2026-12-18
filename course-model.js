// День — номер календарного дня в часовом поясе студии; последний день включён.
export const WINDOW=180, WARN_DAYS=14;
export const states={pending:'Ожидает оплаты',active:'Активен',expiring:'Истекает',completed:'Завершён',expired:'Просрочен'};
export const courseType=s=>s?.type==='course';
export function totals(c){
 const {sessions:n,planned:p,completed:k}=c;
 if(![n,p,k].every(Number.isSafeInteger)||n<1||p<0||k<0||p+k>n)throw Error('Некорректные счётчики курса.');
 return {total:n,planned:p,done:k,remaining:n-k,available:n-p-k};
}
export function status(c,day){const t=totals(c);return c.paidDay==null?'pending':!t.remaining?'completed':c.expiresDay<day?'expired':c.expiresDay-day<=WARN_DAYS?'expiring':'active';}
export function checkDay(c,day,today,extra=true){
 const t=totals(c);if(c.paidDay==null)throw Error('Сначала подтвердите оплату.');
 if(c.expiresDay<today||day>c.expiresDay||day<c.paidDay)throw Error('Дата вне срока действия курса.');
 if(!t.remaining||(extra&&!t.available))throw Error('Нет доступных для назначения сеансов.');
}
