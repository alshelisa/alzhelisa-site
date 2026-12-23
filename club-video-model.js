// Only canonical RUTUBE URLs are built; never render unsanitized iframe code.
export function parseRutube(value){
 const raw=String(value??'').trim();let u;
 try{u=new URL(raw)}catch{throw Error('Вставьте полную ссылку на видео RUTUBE.')}
 if(u.protocol!=='https:'||!['rutube.ru','www.rutube.ru'].includes(u.hostname)||u.username||u.password||u.port)throw Error('Нужна ссылка с rutube.ru.');
 const match=u.pathname.match(/^\/(?:video\/(?:private\/)?|play\/embed\/|shorts\/)([0-9a-f]{32})\/?$/i);
 if(!match)throw Error('Ссылка должна вести на конкретный ролик RUTUBE.');
 const accessKey=u.searchParams.get('p')||'';
 if(!/^[A-Za-z0-9_-]{0,150}$/.test(accessKey)||(u.pathname.startsWith('/video/private/')&&!accessKey))throw Error('Для видео по ссылке нужен полный адрес с ключом доступа.');
 return {videoId:match[1].toLowerCase(),accessKey};
}
const valid=v=>/^[0-9a-f]{32}$/.test(v?.videoId||'')&&/^[A-Za-z0-9_-]{0,150}$/.test(v?.accessKey??'');
const params=(v,base={})=>{const p=new URLSearchParams(base);if(v.accessKey)p.set('p',v.accessKey);return p.toString()};
export const rutubeLink=v=>valid(v)?'https://rutube.ru/video/'+(v.accessKey?'private/':'')+v.videoId+'/'+(v.accessKey?'?'+params(v):''):'';
export const rutubeEmbed=v=>valid(v)?'https://rutube.ru/play/embed/'+v.videoId+'/?'+params(v,{autoplay:'true',skinColor:'e2ae62',getPlayOptions:'duration'}):'';
export const rutubeThumbnail=v=>valid(v)?'https://rutube.ru/api/video/'+v.videoId+'/thumbnail/?'+params(v,{redirect:'1'}):'';
export const categoryOrder=(a,b)=>Number(a.order)-Number(b.order)||a.name.localeCompare(b.name,'ru')||a.id.localeCompare(b.id);
export const latestFirst=(a,b)=>(b.createdAt?.toMillis?.()??(b.createdAt?.seconds??0)*1000)-(a.createdAt?.toMillis?.()??(a.createdAt?.seconds??0)*1000)||b.id.localeCompare(a.id);
