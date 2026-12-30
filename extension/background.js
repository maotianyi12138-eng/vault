'use strict';
let queue=Promise.resolve();
const allowed=(url,platform)=>{try{let u=new URL(url),h=u.hostname;let d=platform==='Instagram'?'instagram.com':platform==='小红书'?'xiaohongshu.com':platform==='抖音'?'douyin.com':'';return !!d&&(h===d||h.endsWith('.'+d))&&['https:','http:'].includes(u.protocol)}catch{return false}};
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg.type!=='vault-collect')return;
 if(sender.id!==chrome.runtime.id||!sender.tab||!allowed(sender.tab.url,msg.platform)||!['saved','liked'].includes(msg.kind)||!Array.isArray(msg.records)){reply({ok:false});return}
 queue=queue.catch(()=>{}).then(async()=>{
  let changed=false;let list=(await chrome.storage.local.get('records')).records||[],m=new Map(list.map(r=>[r.url+'|'+r.kind,r])),before=m.size;
  for(let r of msg.records){if(!allowed(r.url,msg.platform))continue;const key=r.url+'|'+msg.kind,old=m.get(key)||{},clean=v=>{try{let u=new URL(v);return u.protocol==='https:'?u.href:''}catch{return ''}},media=new Map((old.media||[]).map(x=>[x.url,x]));for(const x of Array.isArray(r.media)?r.media:[]){let url=clean(x.url);if(url&&['image','video'].includes(x.type))media.set(url,{type:x.type,url,poster:clean(x.poster)})}const cues=new Map([...(old.cues||[]),...(Array.isArray(r.cues)?r.cues:[])].filter(c=>Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.end>c.start&&typeof c.text==='string').map(c=>[c.start+'|'+c.end+'|'+c.text,{start:c.start,end:c.end,text:c.text.slice(0,2000),lang:String(c.lang||'')} ]));const tracks=new Map([...(old.tracks||[]),...(Array.isArray(r.tracks)?r.tracks:[])].filter(t=>clean(t.url)).map(t=>[t.url,{url:clean(t.url),lang:String(t.lang||''),label:String(t.label||'字幕')} ]));let item={url:r.url,title:String((r.detail||!old.title)?r.title||old.title||'':old.title).slice(0,200),caption:String(r.caption||old.caption||'').slice(0,3000),image:clean(r.image)||old.image||'',media:[...media.values()].slice(0,30),cues:[...cues.values()].slice(0,5000),tracks:[...tracks.values()].slice(0,20),detail:!!(r.detail||old.detail),kind:msg.kind,platform:msg.platform};if(JSON.stringify(old)!==JSON.stringify(item)){m.set(key,item);changed=true}}
  if(changed)await chrome.storage.local.set({records:[...m.values()]});
  reply({ok:true,added:m.size-before,total:m.size});
 }).catch(e=>reply({ok:false,error:String(e.message)}));return true;
});

importScripts('daily-sync.js');
