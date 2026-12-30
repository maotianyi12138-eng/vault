'use strict';
(()=>{
 if(globalThis.__vaultCollector)return;
 const exact=(h,d)=>h===d||h.endsWith('.'+d);
 function collect(){
  const host=location.hostname,ig=exact(host,'instagram.com'),xhs=exact(host,'xiaohongshu.com'),dy=exact(host,'douyin.com');
  if(!ig&&!xhs&&!dy)return {error:'请打开 Instagram、小红书或抖音网页。'};
  const out=new Map();
  for(let a of document.querySelectorAll('a[href]')){
   if(!a.getClientRects().length)continue;
   try{
    let u=new URL(a.href),h=u.hostname;
    if(ig&&(!exact(h,'instagram.com')||!/^\/(p|reel|reels|tv)\//i.test(u.pathname)))continue;
    if(xhs&&(!exact(h,'xiaohongshu.com')||!/^\/(explore|discovery\/item)\//.test(u.pathname)))continue;
    if(dy&&(!exact(h,'douyin.com')||!/^\/(video|note)\//.test(u.pathname)))continue;
    if(!['https:','http:'].includes(u.protocol))continue;
    let card=a.closest('article,section,[class*="note-item"],[class*="video-card"],li')||a;
    let image=a.querySelector('img')||card.querySelector('img');
    let title=(a.getAttribute('title')||a.getAttribute('aria-label')||a.innerText||image?.alt||card.querySelector('h2,h3,[class*="title"],[class*="desc"]')?.innerText||'').trim().slice(0,200);
    if(!xhs)u.search='';u.hash='';
    let key=u.hostname+u.pathname.replace(/\/$/,'');
    out.set(key,{url:u.href,title:title||u.pathname.split('/').filter(Boolean).pop(),image:image?.currentSrc||image?.src||''})
   }catch{}
  }
  return {records:[...out.values()],platform:ig?'Instagram':xhs?'小红书':'抖音',page:location.href};
 }
 let observer=null,timer=null,interval=null,page='',kind='saved',seen=new Set(),running=false,inFlight=false;
 async function scan(){
  if(!running||inFlight)return;
  if(location.href!==page){stop();return;}
  let r=collect();if(r.error){stop();return;}
  let fresh=r.records.filter(x=>!seen.has(x.url));if(!fresh.length)return;
  inFlight=true;
  try{let result=await chrome.runtime.sendMessage({type:'vault-collect',records:fresh,kind,platform:r.platform});if(result?.ok)fresh.forEach(x=>seen.add(x.url))}catch{stop()}finally{inFlight=false}
 }
 function stop(){running=false;observer?.disconnect();clearTimeout(timer);clearInterval(interval);observer=null;}
 function start(k){stop();page=location.href;kind=k;seen=new Set();running=true;observer=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(scan,900)});observer.observe(document.documentElement,{childList:true,subtree:true});interval=setInterval(scan,4000);scan();return {running:true,page,kind};}
 chrome.runtime.onMessage.addListener((msg,_sender,sendResponse)=>{if(msg.type==='vault-current')sendResponse(collect());if(msg.type==='vault-start')sendResponse(start(msg.kind));if(msg.type==='vault-stop'){stop();sendResponse({running:false})}if(msg.type==='vault-state')sendResponse({running,page,kind,seen:seen.size})});
 globalThis.__vaultCollector=true;
})();
