'use strict';
(()=>{
 if(globalThis.__vaultCollector)return;
 const exact=(h,d)=>h===d||h.endsWith('.'+d);
 function linkInfo(raw){
  try{
   const u=new URL(raw,location.href),h=u.hostname,host=location.hostname;
   if(!['https:','http:'].includes(u.protocol))return null;
   if(exact(host,'instagram.com')&&exact(h,'instagram.com')){
    // Instagram also serves post links prefixed with the creator's username.
    const match=u.pathname.match(/^\/(?:[a-zA-Z0-9._]+\/)?(p|reel|reels|tv)\/([a-zA-Z0-9_-]+)\/?$/i);
    if(!match)return null;
    return {url:'https://www.instagram.com/'+(match[1].toLowerCase()==='reels'?'reel':match[1].toLowerCase())+'/'+match[2]+'/',platform:'Instagram'};
   }
   if(exact(host,'xiaohongshu.com')&&exact(h,'xiaohongshu.com')&&/^\/(explore|discovery\/item)\//.test(u.pathname)){u.hash='';return {url:u.href,platform:'小红书'}}
   if(exact(host,'douyin.com')&&exact(h,'douyin.com')&&/^\/(video|note)\//.test(u.pathname)){u.search='';u.hash='';return {url:u.href,platform:'抖音'}}
  }catch{}
  return null;
 }
 function collect(){
  const host=location.hostname,ig=exact(host,'instagram.com'),xhs=exact(host,'xiaohongshu.com'),dy=exact(host,'douyin.com');
  if(!ig&&!xhs&&!dy)return {error:'请打开 Instagram、小红书或抖音网页。'};
  const out=new Map(), nodes=[];
  const root=document.querySelector('main')||document;
  for(let a of root.querySelectorAll('a[href]')){
   if(!a.getClientRects().length)continue;
   const info=linkInfo(a.href);if(!info)continue;
   let card=a.closest('article,section,[class*="note-item"],[class*="video-card"],li')||a;
   let image=a.querySelector('img')||card.querySelector('img');
   let title=(a.getAttribute('title')||a.getAttribute('aria-label')||a.innerText||image?.alt||card.querySelector('h2,h3,[class*="title"],[class*="desc"]')?.innerText||'').trim().slice(0,200);
   const key=info.url;let item={url:key,title:title||key.split('/').filter(Boolean).pop(),image:image?.currentSrc||image?.src||''};
   if(!out.has(key)||(!out.get(key).image&&item.image))out.set(key,item);
   nodes.push(a);
  }
  return {records:[...out.values()],nodes,platform:ig?'Instagram':xhs?'小红书':'抖音',page:location.href};
 }
 function publicResult(){const {nodes,...r}=collect();return r}
 let observer=null,timer=null,interval=null,scrollTimer=null,page='',kind='saved',seen=new Set(),running=false,inFlight=false,auto=false,ticks=0,stalled=0,lastSeen=0,lastVisible=0,reason='尚未启动',lastScan=0,generation=0;
 function stop(why='手动停止'){generation++;running=false;auto=false;observer?.disconnect();clearTimeout(timer);clearInterval(interval);clearInterval(scrollTimer);observer=null;reason=why}
 async function scan(){
  if(!running||inFlight)return;
  if(location.href!==page){stop('页面已切换，请在新列表重新启动');return;}
  const run=generation;
  let r=collect();if(r.error){stop(r.error);return;}
  lastVisible=r.records.length;lastScan=Date.now();
  let fresh=r.records.filter(x=>!seen.has(x.url));if(!fresh.length)return;
  inFlight=true;
  try{
   let result=await chrome.runtime.sendMessage({type:'vault-collect',records:fresh,kind,platform:r.platform});
   if(run!==generation)return;
   if(result?.ok){fresh.forEach(x=>seen.add(x.url));reason='正在读取已加载帖子'}
   else stop('保存失败：'+(result?.error||'请重新加载插件'));
  }catch{if(run===generation)stop('采集器连接中断，请刷新原平台页面后重试')}
  finally{inFlight=false}
 }
 function scrollTarget(nodes){
  // Prefer the actual scrollable container that contains the most post anchors.
  const candidates=new Map();
  for(const n of nodes.slice(0,80)){
   for(let e=n.parentElement;e&&e!==document.body;e=e.parentElement){
    const st=getComputedStyle(e);
    if(/auto|scroll/.test(st.overflowY)&&e.clientHeight>150&&e.scrollHeight>e.clientHeight+80)candidates.set(e,(candidates.get(e)||0)+1);
   }
  }
  if(candidates.size)return [...candidates.entries()].sort((a,b)=>b[1]-a[1]||b[0].clientHeight-a[0].clientHeight)[0][0];
  return document.scrollingElement||document.documentElement;
 }
 async function scrollStep(){
  if(!running||!auto||inFlight)return;
  if(location.href!==page){stop('页面已切换，请在新列表重新启动');return}
  if(document.hidden){reason='请保持原平台标签页在前台，自动滚动已暂停';return}
  await scan();if(!running||!auto)return;
  let {nodes}=collect(),target=scrollTarget(nodes||[]);
  if(!target){stop('没有找到可滚动列表');return;}
  const top=target.scrollTop,max=Math.max(0,target.scrollHeight-target.clientHeight),step=Math.max(350,Math.round(target.clientHeight*0.8));
  const atBottom=top>=max-12;
  if(seen.size>lastSeen){lastSeen=seen.size;stalled=0}else if(atBottom)stalled++;else stalled=0;
  ticks++;
  if(stalled>=5){auto=false;clearInterval(scrollTimer);reason=seen.size<2?'只识别到少量帖子：请进入全部收藏或点赞的帖子网格，而非收藏夹目录或单帖。':'已滚动到底，连续等待约 15 秒未发现新帖；增量监听仍在运行。';return}
  if(ticks>=240){auto=false;clearInterval(scrollTimer);reason='本轮自动滚动已结束，增量监听仍在运行；可再次启动继续。';return}
  reason=atBottom?'等待平台加载下一批帖子':'自动滚动加载更多帖子';
  target.scrollTo({top:Math.min(top+step,max),behavior:'smooth'});
 }
 function start(k,a){
  stop('重新启动');page=location.href;kind=k;seen=new Set();running=true;auto=!!a;ticks=0;stalled=0;lastSeen=0;lastVisible=0;reason='正在识别列表';lastScan=0;
  observer=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(scan,850)});observer.observe(document.documentElement,{childList:true,subtree:true});
  interval=setInterval(scan,3000);if(auto)scrollTimer=setInterval(scrollStep,3000);scan();return state();
 }
 function state(){return {running,page,kind,seen:seen.size,lastVisible,lastScan,auto,ticks,reason}}
 chrome.runtime.onMessage.addListener((msg,_sender,sendResponse)=>{
  if(msg.type==='vault-current')sendResponse(publicResult());
  if(msg.type==='vault-start')sendResponse(start(msg.kind,msg.auto));
  if(msg.type==='vault-stop'){stop();sendResponse(state())}
  if(msg.type==='vault-state')sendResponse(state());
 });
 globalThis.__vaultCollector=true;
})();
