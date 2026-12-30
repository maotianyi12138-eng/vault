'use strict';
let queue=Promise.resolve();
const allowed=(url,platform)=>{try{let u=new URL(url),h=u.hostname;let d=platform==='Instagram'?'instagram.com':platform==='小红书'?'xiaohongshu.com':platform==='抖音'?'douyin.com':'';return !!d&&(h===d||h.endsWith('.'+d))&&['https:','http:'].includes(u.protocol)}catch{return false}};
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg.type!=='vault-collect')return;
 if(sender.id!==chrome.runtime.id||!sender.tab||!allowed(sender.tab.url,msg.platform)||!['saved','liked'].includes(msg.kind)||!Array.isArray(msg.records)){reply({ok:false});return}
 queue=queue.catch(()=>{}).then(async()=>{
  let list=(await chrome.storage.local.get('records')).records||[],m=new Map(list.map(r=>[r.url+'|'+r.kind,r])),before=m.size;
  for(let r of msg.records){if(!allowed(r.url,msg.platform))continue;const item={url:r.url,title:String(r.title||'').slice(0,200),image:String(r.image||''),kind:msg.kind,platform:msg.platform};m.set(item.url+'|'+item.kind,item)}
  if(m.size!==before)await chrome.storage.local.set({records:[...m.values()]});
  reply({ok:true,added:m.size-before,total:m.size});
 }).catch(e=>reply({ok:false,error:String(e.message)}));return true;
});
