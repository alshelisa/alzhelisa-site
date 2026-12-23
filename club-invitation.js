// Invitation is composed locally in the administrator's browser. No credentials
// are written into the public template or sent to an image-generation service.
const TEMPLATE=new URL('./club-invitation-template.png',import.meta.url).href;
const image=()=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('Не удалось загрузить макет приглашения.'));i.src=TEMPLATE});
const blobOf=(canvas,type,quality)=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Не удалось сформировать приглашение.')),type,quality));
const enc=s=>new TextEncoder().encode(s);
function join(parts){let size=parts.reduce((n,p)=>n+p.length,0),out=new Uint8Array(size),offset=0;for(const p of parts){out.set(p,offset);offset+=p.length}return out}
// Standard single-page PDF with exact 90 × 50 mm media box; source art is high-res.
export function invitationPdfBytes(jpeg,width,height){
 const W=90*72/25.4,H=50*72/25.4;
 const draw=enc(`q\n${W.toFixed(5)} 0 0 ${H.toFixed(5)} 0 0 cm\n/Im0 Do\nQ\n`);
 const entries=[
  enc('<< /Type /Catalog /Pages 2 0 R >>'),
  enc('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
  enc(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W.toFixed(5)} ${H.toFixed(5)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`),
  join([enc(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),jpeg,enc('\nendstream')]),
  join([enc(`<< /Length ${draw.length} >>\nstream\n`),draw,enc('endstream')])
 ];
 const header=new Uint8Array([...enc('%PDF-1.4\n%'),226,227,207,211,10]),parts=[header],offsets=[0];let offset=header.length;
 entries.forEach((v,i)=>{const object=join([enc(`${i+1} 0 obj\n`),v,enc('\nendobj\n')]);offsets.push(offset);parts.push(object);offset+=object.length;});
 parts.push(enc(`xref\n0 ${entries.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${entries.length+1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`));return join(parts);
}
export async function buildClubInvitation(login,password){
 const template=await image();
 const canvas=document.createElement('canvas');canvas.width=template.naturalWidth;canvas.height=template.naturalHeight;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Браузер не поддерживает формирование приглашения.');
 ctx.drawImage(template,0,0,canvas.width,canvas.height);
 const sx=canvas.width/1595,sy=canvas.height/886;
 ctx.save();ctx.scale(sx,sy);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f4d39e';
 function line(value,y){
  let size=52;do{ctx.font=`500 ${size}px Georgia, "Times New Roman", serif`;if(ctx.measureText(value).width<=434)break;size--;}while(size>20);
  ctx.fillText(value,1254,y,434);
 }
 line(login,504);line(password,693);ctx.restore();
 const [png,jpg]=await Promise.all([blobOf(canvas,'image/png'),blobOf(canvas,'image/jpeg',.98)]);
 const pdf=new Blob([invitationPdfBytes(new Uint8Array(await jpg.arrayBuffer()),canvas.width,canvas.height)],{type:'application/pdf'});
 return{png,pdf};
}
export function showClubInvitation(blobs,login){
 const dlg=document.createElement('dialog');dlg.className='client-dialog club-invitation-dialog';dlg.setAttribute('aria-label','Приглашение в клуб');
 const title=document.createElement('h2');title.textContent='Личное приглашение';
 const urls={png:URL.createObjectURL(blobs.png),pdf:URL.createObjectURL(blobs.pdf)};
 const img=document.createElement('img');img.alt='Персональное приглашение с логином и паролем';img.src=urls.png;
 const actions=document.createElement('div');actions.className='actions';
 for(const type of ['png','pdf']){const link=document.createElement('a');link.href=urls[type];link.download=`Alzhelisa-invitation-${login}.${type}`;link.className='club-download';link.textContent='Скачать '+type.toUpperCase();actions.append(link)}
 const close=document.createElement('button');close.type='button';close.className='ghost';close.textContent='Закрыть';close.onclick=()=>dlg.close();actions.append(close);
 dlg.append(title,img,actions);document.body.append(dlg);dlg.addEventListener('close',()=>{Object.values(urls).forEach(URL.revokeObjectURL);img.removeAttribute('src');dlg.remove()},{once:true});dlg.showModal();return dlg;
}
