// Public fallback content preserves the current website before first admin save.
export const DEFAULT_ABOUT={
 title:'О студии',
 description:'Alzhelisa — тихое место в вашем городе, где можно выдохнуть. Мы создали студию только для женщин, чтобы здесь было спокойно, уютно и по-настоящему безопасно.',
 benefits:['Приглушённый свет, тёплые тона и аромасвечи в каждом кабинете','Индивидуальная программа под ваш запрос и самочувствие','Натуральные масла и косметика, чистое бельё и тёплые полотенца','Всегда только женщины — и мастера, и гости'],
 facts:[{title:'5',caption:'лет заботы'},{title:'Большой выбор программ',caption:''},{title:'Уютное пространство',caption:''},{title:'100',caption:'% только для женщин'}]
};
export const DEFAULT_CONTACTS={phone:'',address:'',map:'',telegram:'',whatsapp:'',vk:''};
export function safeLink(value){
 if(!value)return '';
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
