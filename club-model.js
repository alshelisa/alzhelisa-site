// A club login is mapped to a dedicated internal Firebase Auth identity.
// Authentication handles passwords; only encrypted administrator-only copies are stored separately.
export const CLUB_DOMAIN='club.alzhelisa.invalid';
export const normalizeLogin=s=>String(s??'').trim().toLowerCase();
export const validLogin=s=>/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalizeLogin(s));
export function loginEmail(s){const login=normalizeLogin(s);if(!validLogin(login))throw new Error('club/invalid-login');return login+'@'+CLUB_DOMAIN}
export const validName=s=>{const t=String(s??'').trim();return t.length>=2&&t.length<=60};
export const fullName=m=>[m.lastName,m.firstName,m.middleName].filter(Boolean).join(' ');
export const activeMember=(snap,user)=>!!(user&&snap?.exists()&&snap.data()?.active===true&&(!('clientId' in snap.data())||snap.data()?.invitedAt!=null)&&snap.data()?.login&&loginEmail(snap.data().login)===user.email);
