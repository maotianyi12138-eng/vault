'use strict';
(()=>{
 if(globalThis.__vaultCollector)return;
 const exact=(h,d)=>h===d||h.endsWith('.'+d);
 function linkInfo(raw){
  if(!raw)return null;try{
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
 function httpsURL(raw){if(!raw)return '';try{let u=new URL(raw,location.href);return u.protocol==='https:'?u.href:''}catch{return ''}}
 function mediaFrom(root,detail=false){
  const out=new Map();
  for(let v of root.querySelectorAll('video')){
   if(!v.getClientRects().length)continue;
   let url=httpsURL(v.currentSrc||v.getAttribute('src')||v.querySelector('source[src]')?.src||'');
   // Blob/object URLs belong to the source page and cannot be replayed in VAULT.
   if(url)out.set(url,{type:'video',url,poster:httpsURL(v.poster||'')});
  }
  for(let img of root.querySelectorAll('img')){
   if(!img.getClientRects().length)continue;
   if(detail&&((img.naturalWidth||img.width)<240||(img.naturalHeight||img.height)<150))continue;
   let url=httpsURL(img.currentSrc||img.src||'');if(url&&!out.has(url))out.set(url,{type:'image',url});
  }
  return [...out.values()].slice(0,20);
 }
 function subtitlesFrom(root){
  const cues=[],tracks=[];
  for(const v of root.querySelectorAll('video')){
   for(const t of Array.from(v.textTracks||[])){
    if(!['captions','subtitles'].includes(t.kind))continue;
    for(const c of Array.from(t.cues||[]).slice(0,5000)){
     if(Number.isFinite(c.startTime)&&Number.isFinite(c.endTime)&&c.text)cues.push({start:c.startTime,end:c.endTime,text:String(c.text).slice(0,2000),lang:t.language||''});
    }
   }
   for(const t of v.querySelectorAll('track[kind="subtitles"],track[kind="captions"]')){
    const url=httpsURL(t.src);if(url)tracks.push({url,lang:t.srclang||'',label:t.label||'字幕'});
   }
  }
  return {cues,tracks};
 }
 function collect(){
  const host=location.hostname,ig=exact(host,'instagram.com'),xhs=exact(host,'xiaohongshu.com'),dy=exact(host,'douyin.com');
  if(!ig&&!xhs&&!dy)return {error:'请打开 Instagram、小红书或抖音网页。'};
  const out=new Map(), nodes=[];
  const root=document.querySelector('main')||document;
  const detail=linkInfo(location.href);
  if(detail){
   // Capture only the currently opened post, not recommendations or comments.
   const article=root.querySelector('article')||root.querySelector('[role="dialog"]')||root;
   let media=mediaFrom(article,true);
   let image=media.find(m=>m.type==='image')?.url||media.find(m=>m.poster)?.poster||'';
   let captionNode=article.querySelector('h1,[data-e2e="video-desc"],[data-e2e="video-detail-desc"],[class*="note-content"]');
   let caption=(captionNode?.innerText||'').trim().slice(0,3000);
   let metaURL=linkInfo(document.querySelector('meta[property="og:url"]')?.content||document.querySelector('link[rel="canonical"]')?.href||'');
   if(metaURL?.url===detail.url){let meta=document.querySelector('meta[property="og:description"]')?.content||'';if(!caption)caption=meta.slice(0,3000)}
   let title=(caption||media.find(m=>m.type==='image')&&article.querySelector('img[alt]')?.alt||'').trim().slice(0,200);
   const {cues,tracks}=subtitlesFrom(article);out.set(detail.url,{url:detail.url,title:title||detail.url.split('/').filter(Boolean).pop(),caption,image,media,cues,tracks,detail:true});
   return {records:[...out.values()],nodes,detail:true,platform:detail.platform,page:location.href};
  }
  for(let a of root.querySelectorAll('a[href]')){
   if(!a.getClientRects().length)continue;
   const info=linkInfo(a.href);if(!info)continue;
   const image=a.querySelector('img');
   const text=(a.getAttribute('title')||a.getAttribute('aria-label')||a.innerText||image?.alt||'').trim().slice(0,200);
   const media=mediaFrom(a,false),key=info.url;
   let item={url:key,title:text||key.split('/').filter(Boolean).pop(),image:httpsURL(image?.currentSrc||image?.src||''),media,detail:false};
   if(!out.has(key)||(!out.get(key).image&&item.image))out.set(key,item);
   nodes.push(a);
  }
  return {records:[...out.values()],nodes,platform:ig?'Instagram':xhs?'小红书':'抖音',page:location.href};
 }
 function publicResult(){const {nodes,...r}=collect();return r}
 let observer=null,timer=null,interval=null,scrollTimer=null,page='',kind='saved',seen=new Map(),running=false,inFlight=false,auto=false,ticks=0,stalled=0,lastSeen=0,lastVisible=0,reason='尚未启动',lastScan=0,generation=0;
 function stop(why='手动停止'){generation++;running=false;auto=false;observer?.disconnect();clearTimeout(timer);clearInterval(interval);clearInterval(scrollTimer);observer=null;reason=why}
 async function scan(){
  if(!running||inFlight)return;
  if(location.href!==page){stop('页面已切换，请在新列表重新启动');return;}
  const run=generation;
  let r=collect();if(r.error){stop(r.error);return;}
  lastVisible=r.records.length;lastScan=Date.now();
  let signature=x=>JSON.stringify([x.title,x.caption,x.image,x.media,x.cues,x.tracks]);let fresh=r.records.filter(x=>seen.get(x.url)!==signature(x));if(!fresh.length)return;
  inFlight=true;
  try{
   let result=await chrome.runtime.sendMessage({type:'vault-collect',records:fresh,kind,platform:r.platform});
   if(run!==generation)return;
   if(result?.ok){fresh.forEach(x=>seen.set(x.url,signature(x)));reason='正在读取已加载帖子'}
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
  stop('重新启动');page=location.href;kind=k;seen=new Map();running=true;auto=!!a&&!linkInfo(location.href);ticks=0;stalled=0;lastSeen=0;lastVisible=0;reason='正在识别列表';lastScan=0;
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
