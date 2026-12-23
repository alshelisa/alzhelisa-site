// A club login is mapped to a dedicated internal Firebase Auth identity.
// Authentication handles passwords; only encrypted administrator-only copies are stored separately.
export const CLUB_DOMAIN='club.alzhelisa.invalid';
export const normalizeLogin=s=>String(s??'').trim().toLowerCase();
export const validLogin=s=>/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalizeLogin(s));
export const validAuthSuffix=s=>typeof s==='string'&&/^[0-9a-f]{16}$/.test(s);
export function loginEmail(s,suffix=''){const login=normalizeLogin(s);if(!validLogin(login)||suffix&&!validAuthSuffix(suffix))throw new Error('club/invalid-login');return login+(suffix?'+'+suffix:'')+'@'+CLUB_DOMAIN}
export const memberEmail=m=>loginEmail(m.login,m.authSuffix||'');
export const newAuthSuffix=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),x=>x.toString(16).padStart(2,'0')).join('');
export async function loginRouteId(s){
 const login=normalizeLogin(s);if(!validLogin(login))throw Error('club/invalid-login');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('alzhelisa-club-login:v1:'+login));
 return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
}
export const validName=s=>{const t=String(s??'').trim();return t.length>=2&&t.length<=60};
export const fullName=m=>[m.lastName,m.firstName,m.middleName].filter(Boolean).join(' ');
export const activeMember=(snap,user)=>!!(user&&snap?.exists()&&snap.data()?.active===true&&(!('clientId' in snap.data())||snap.data()?.invitedAt!=null)&&snap.data()?.login&&memberEmail(snap.data())===user.email);

// Existing accounts without a role retain ordinary participant access.
export const clubRoleLabels=Object.freeze({member:'Участница',editor:'Редактор',admin:'Администратор'});
export const clubRole=m=>Object.hasOwn(clubRoleLabels,m?.role)?m.role:'member';
export const clubCanEdit=m=>['editor','admin'].includes(clubRole(m));
export const clubCanManage=m=>clubRole(m)==='admin';
