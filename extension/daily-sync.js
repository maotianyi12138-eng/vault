'use strict';
const ALARM='vault.daily',NEXT='vault.daily.next';
let dailyBusy=false;
function listIdentity(u,p){try{let x=new URL(u);if(p==='Instagram'){let m=x.pathname.match(/^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)\/?$/);return m?p+':'+m[2]:''}if(p==='小红书'){let m=x.pathname.match(/(?:explore|discovery\/item)\/([^/]+)/);return m?p+':'+m[1]:''}if(p==='抖音'){let m=x.pathname.match(/(?:video|note)\/([^/]+)/);return m?p+':'+m[1]:''}}catch{}return ''}
async function setupDaily(){let {syncTime='09:00',syncTargets=[]}=await chrome.storage.local.get(['syncTime','syncTargets']);await chrome.alarms.clear(ALARM);if(!syncTargets.length)return;let [h,m]=syncTime.split(':').map(Number),next=new Date();next.setHours(h||0,m||0,0,0);if(next.getTime()<=Date.now())next.setDate(next.getDate()+1);await chrome.alarms.create(ALARM,{when:next.getTime(),periodInMinutes:1440})}
function scanList(target){
 return new Promise(async resolve=>{
  const out=new Map(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
  let started=Date.now(),last=0,stalls=0,reason='达到本轮扫描上限',complete=false,verified=false;
  function activeType(){
   let path=location.pathname.toLowerCase(),q=location.search.toLowerCase();
   if(target.platform==='Instagram')return target.kind==='saved'?/\/saved\/(all-posts|[^/]+)\/?$/.test(path):/your_activity.*(likes|interactions)/.test(path)&&/likes/.test(path);
   let labels=Array.from(document.querySelectorAll('[aria-selected="true"],[aria-current="page"],[role="tab"][data-state="active"],[class*="tab"][class*="active"]')).map(e=>(e.innerText||'').trim());
   let re=target.kind==='saved'?/^(收藏|我的收藏|收藏夹|saved|favorites?)$/i:/^(喜欢|点赞|我的喜欢|我喜欢|liked|likes)$/i;
   if(labels.some(x=>re.test(x)))return true;
   if(target.platform==='抖音')return target.kind==='saved'?/showtab=(collection|favorite|collect|saved)/.test(q):/showtab=(like|liked|favoritevideo)/.test(q);
   return false;
  }
  function read(){
   let nodes=[];let root=document.querySelector('main')||document;
   for(let a of root.querySelectorAll('a[href]')){if(!a.getClientRects().length)continue;try{let u=new URL(a.href),m,p=target.platform;
    if(p==='Instagram'&&(u.hostname==='instagram.com'||u.hostname.endsWith('.instagram.com'))){m=u.pathname.match(/^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)\/?$/);if(!m)continue;u=new URL('https://www.instagram.com/'+(m[1]==='reels'?'reel':m[1])+'/'+m[2]+'/')}
    else if(p==='小红书'&&(u.hostname==='xiaohongshu.com'||u.hostname.endsWith('.xiaohongshu.com'))){m=u.pathname.match(/(?:explore|discovery\/item)\/([^/]+)/);if(!m)continue}
    else if(p==='抖音'&&(u.hostname==='douyin.com'||u.hostname.endsWith('.douyin.com'))){m=u.pathname.match(/(?:video|note)\/([^/]+)/);if(!m)continue;u.search=''}
    else continue;
    u.hash='';let key=p+':'+m[m.length-1],img=a.querySelector('img'),video=a.querySelector('video'),title=(a.getAttribute('title')||a.getAttribute('aria-label')||a.innerText||img?.alt||'').trim().slice(0,200),media=[];
    if(img?.currentSrc?.startsWith('https:'))media.push({type:'image',url:img.currentSrc});
    if(video?.currentSrc?.startsWith('https:'))media.push({type:'video',url:video.currentSrc});
    if(!out.has(key)||media.length>(out.get(key).media||[]).length)out.set(key,{url:u.href,title:title||m[m.length-1],image:img?.currentSrc||'',media,kind:target.kind,platform:p});nodes.push(a);
   }catch{}}
   return nodes
  }
  function scroller(nodes){let candidates=new Map();for(let n of nodes.slice(0,80))for(let e=n.parentElement;e&&e!==document.body;e=e.parentElement)if(/auto|scroll/.test(getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight+80&&e.clientHeight>150)candidates.set(e,(candidates.get(e)||0)+1);return [...candidates.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||document.scrollingElement}
  await sleep(4500);
  for(let i=0;i<32&&Date.now()-started<115000;i++){
   if(/\/login|\/challenge|\/captcha|\/accounts\/login/.test(location.pathname)){reason='登录或验证要求，未完成';break}
   if(!activeType()){reason='无法确认收藏/点赞标签，未读取推荐内容';break}
   verified=true;let nodes=read(),el=scroller(nodes);if(!el){reason='找不到可滚动列表';break}
   let atBottom=el.scrollTop>=el.scrollHeight-el.clientHeight-15;
   if(out.size>last){last=out.size;stalls=0}else if(atBottom)stalls++;else stalls=0;
   if(stalls>=5){complete=out.size>0;reason=complete?'已到列表底部（候选完整）':'无可识别的作品，未完成';break}
   el.scrollTo({top:Math.min(el.scrollHeight-el.clientHeight,el.scrollTop+Math.max(400,el.clientHeight*.9)),behavior:'instant'});await sleep(3000)
  }
  resolve({verified,complete,reason,records:[...out.values()]})
 })
}
async function waitTab(tabId){for(let i=0;i<35;i++){let t=await chrome.tabs.get(tabId);if(t.status==='complete')return;await new Promise(r=>setTimeout(r,1000))}throw Error('页面加载超时')}
async function processList(target){
 if(!await chrome.permissions.contains({origins:[target.origin]}))return {verified:false,complete:false,reason:'未授权平台',records:[]};
 let t;try{t=await chrome.tabs.create({url:target.url,active:false});await waitTab(t.id);let [r]=await chrome.scripting.executeScript({target:{tabId:t.id},func:scanList,args:[target]});return r.result||{verified:false,complete:false,reason:'未获得页面数据',records:[]}}catch(e){return {verified:false,complete:false,reason:e.message,records:[]}}finally{if(t?.id)try{await chrome.tabs.remove(t.id)}catch{}}
}
async function enrichVisiblePost(record){
 let t;try{
  t=await chrome.tabs.create({url:record.url,active:false});await waitTab(t.id);await new Promise(r=>setTimeout(r,2500));
  await chrome.scripting.executeScript({target:{tabId:t.id},files:['collector.js']});
  const r=await chrome.tabs.sendMessage(t.id,{type:'vault-current'});let d=r?.records?.find(x=>listIdentity(x.url,record.platform)===listIdentity(record.url,record.platform)&&x.detail);
  return d?{...record,...d,kind:record.kind,platform:record.platform,detailChecked:Date.now()}:null;
 }catch{return null}finally{if(t?.id)try{await chrome.tabs.remove(t.id)}catch{}}
}
function reconcile(target,result,previous,all,now){
 let seen=new Set(),existing=new Map(all.map(r=>[(listIdentity(r.url,r.platform)||r.url)+'|'+r.kind,r])),added=0,missing=0;
 let entries={...(previous?.entries||{})};
 for(let r of result.records){let id=listIdentity(r.url,target.platform);if(!id||seen.has(id))continue;seen.add(id);let key=id+'|'+target.kind,old=existing.get(key);if(!old){old={...r};existing.set(key,old);added++}else{let m=new Map([...(old.media||[]),...(r.media||[])].map(x=>[x.url,x]));old={...old,image:old.image||r.image,title:old.title||r.title,media:[...m.values()].slice(0,30)};existing.set(key,old)}entries[id]={lastSeen:now,missingCount:0};}
 // Full-list verification is not guaranteed by a web page. Never delete local
 // data or source records; flag only consecutive candidate-complete misses.
 if(result.verified&&result.complete)for(let [id,e] of Object.entries(entries))if(!seen.has(id)){entries[id]={...e,missingCount:(e.missingCount||0)+1}}
 for(let [id,e] of Object.entries(entries)){if(e.missingCount>=2){missing++;let key=id+'|'+target.kind,old=existing.get(key);if(old){old={...old,syncNote:'在此列表连续 '+e.missingCount+' 次候选完整扫描中未见，待核验。'};existing.set(key,old)}}else if(seen.has(id)){let key=id+'|'+target.kind,old=existing.get(key);if(old?.syncNote){old.syncNote='';old.syncSeen=true;existing.set(key,old)}}}
 return {records:[...existing.values()],entries,added,missing,seen:seen.size}
}
async function beginDaily(){if(dailyBusy)return {message:'已有检查正在运行'};let {syncTargets=[],dailyState={}}=await chrome.storage.local.get(['syncTargets','dailyState']);if(!syncTargets.length)return {message:'请先配置收藏或点赞列表'};if(dailyState.running&&Date.now()-(dailyState.started||0)<180000)return {message:'已有检查正在运行'};let next={running:true,started:Date.now(),queue:syncTargets.map(x=>x.id),lists:dailyState.lists||{},message:'检查已启动'};await chrome.storage.local.set({dailyState:next});await chrome.alarms.create(NEXT,{when:Date.now()+1000});return {message:'检查已触发，将逐个打开已授权列表'}}
async function nextDaily(){if(dailyBusy)return;dailyBusy=true;try{let {syncTargets=[],dailyState={}}=await chrome.storage.local.get(['syncTargets','dailyState']);if(!dailyState.running)return;let id=dailyState.queue?.[0];if(!id){dailyState.running=false;dailyState.message='本轮检查结束 · '+new Date().toLocaleString();await chrome.storage.local.set({dailyState});return}let target=syncTargets.find(x=>x.id===id);if(target){dailyState.started=Date.now();await chrome.storage.local.set({dailyState});let result=await processList(target);let {records=[],dailySnapshots={}}=await chrome.storage.local.get(['records','dailySnapshots']);let a=reconcile(target,result,dailySnapshots[id],records,Date.now());if(result.verified){const seen=new Set(result.records.map(x=>listIdentity(x.url,target.platform)));let candidates=a.records.filter(x=>x.platform===target.platform&&x.kind===target.kind&&seen.has(listIdentity(x.url,x.platform))&&!x.detailChecked&&!x.detail).slice(0,3);for(const candidate of candidates){let detail=await enrichVisiblePost(candidate);if(!detail)continue;let i=a.records.indexOf(candidate);if(i>=0){let media=new Map([...(candidate.media||[]),...(detail.media||[])].map(x=>[x.url,x]));a.records[i]={...candidate,...detail,media:[...media.values()].slice(0,30),image:detail.image||candidate.image,caption:detail.caption||candidate.caption,cues:detail.cues||candidate.cues,tracks:detail.tracks||candidate.tracks}}}}dailySnapshots[id]={entries:a.entries};dailyState.lists[id]={status:result.reason,seen:a.seen,added:a.added,missing:a.missing,at:Date.now(),complete:result.complete};await chrome.storage.local.set({records:a.records,dailySnapshots})}dailyState.queue=dailyState.queue.slice(1);dailyState.started=Date.now();if(!dailyState.queue.length){dailyState.running=false;dailyState.message='本轮检查结束 · '+new Date().toLocaleString()}await chrome.storage.local.set({dailyState});if(dailyState.running)await chrome.alarms.create(NEXT,{when:Date.now()+1000})}finally{dailyBusy=false}}
chrome.runtime.onInstalled.addListener(setupDaily);chrome.runtime.onStartup.addListener(async()=>{await setupDaily();let {dailyState={}}=await chrome.storage.local.get('dailyState');if(Date.now()-(dailyState.started||0)>23*3600000)await beginDaily()});
chrome.alarms.onAlarm.addListener(a=>{if(a.name===ALARM)beginDaily();if(a.name===NEXT)nextDaily()});
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{if(msg.type==='vault-schedule-config'){setupDaily().then(()=>reply({ok:true}));return true}if(msg.type==='vault-run-daily'){beginDaily().then(reply);return true}});
