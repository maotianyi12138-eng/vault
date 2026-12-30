'use strict';
const $=id=>document.getElementById(id);
let records=[],folders=['设计','服装','摄影','艺术','运动','学习','未分类'];
try{records=JSON.parse(localStorage.getItem('vault.records')||'[]');folders=JSON.parse(localStorage.getItem('vault.folders')||JSON.stringify(folders))}catch{}
let platform='all',kind='all',folder='all',editing=null,viewing=null,mediaIndex=0;
const platforms=['Instagram','小红书','抖音'];
function identify(s){try{let h=new URL(s).hostname.toLowerCase();if(h==='instagram.com'||h.endsWith('.instagram.com'))return 'Instagram';if(h==='xiaohongshu.com'||h.endsWith('.xiaohongshu.com')||h==='xhslink.com'||h.endsWith('.xhslink.com'))return '小红书';if(h==='douyin.com'||h.endsWith('.douyin.com')||h==='iesdouyin.com'||h.endsWith('.iesdouyin.com'))return '抖音'}catch{}return null}
function normalized(raw){try{let u=new URL(raw);if(!['https:','http:'].includes(u.protocol)||!identify(raw))return null;let p=identify(raw);if(p==='Instagram'&&!/^\/(p|reel|reels|tv)\//i.test(u.pathname))return null;if(p==='小红书'&&!/xhslink\.com$/.test(u.hostname)&&!/^\/(explore|discovery\/item|user\/profile\/[^/]+\/[^/]+)/.test(u.pathname))return null;if(p==='抖音'&&!/^v\./.test(u.hostname)&&!/(\/video\/|\/note\/|\/share\/video\/|\/share\/note\/)/.test(u.pathname))return null;u.hash='';if(p!=='小红书')u.search='';else {for(const key of [...u.searchParams.keys()])if(!['xsec_token','xsec_source'].includes(key))u.searchParams.delete(key)}return u.href}catch{return null}}
function identity(url){let u=new URL(url),p=identify(url);if(p==='Instagram')return p+':'+u.pathname.split('/')[2];if(p==='小红书'){let id=u.pathname.match(/(?:explore|discovery\/item)\/([^/]+)/);if(id)return p+':'+id[1]}if(p==='抖音'){let id=u.pathname.match(/(?:video|note)\/([^/]+)/);if(id)return p+':'+id[1]}return p+':'+u.hostname+u.pathname.replace(/\/$/,'')}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function safeImage(v){try{let u=new URL(v);return u.protocol==='https:'?u.href:''}catch{return ''}}
function safeMedia(r){let all=[];for(let m of Array.isArray(r.media)?r.media:[]){let url=safeImage(m?.url);if(url&&['image','video'].includes(m.type))all.push({type:m.type,url,poster:safeImage(m.poster)})}if(!all.length&&safeImage(r.image||r.thumbnail))all.push({type:'image',url:safeImage(r.image||r.thumbnail),poster:''});return [...new Map(all.map(m=>[m.url,m])).values()].slice(0,30)}
function isVideo(r){return r.hasLocalVideo||safeMedia(r).some(m=>m.type==='video')||r.platform==='Instagram'&&/instagram\.com\/(reel|reels|tv)\//.test(r.url||'')||r.platform==='抖音'&&(r.url||'').includes('/video/')}
function mediaKind(r){let m=safeMedia(r);return isVideo(r)?'视频':(r.localMediaCount||m.length)>1?'图片合集':(r.localMediaCount||m.length)?'图片':'待加载'}
function poster(r){return (typeof r.localThumb==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.localThumb)?r.localThumb:'')||safeImage(r.image)||safeMedia(r).find(m=>m.type==='image')?.url||safeMedia(r).find(m=>m.poster)?.poster||''}
function embedURL(r){try{let u=new URL(r.url);if(identify(r.url)==='Instagram'&&/^\/(p|reel|tv)\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname))return 'https://www.instagram.com'+u.pathname.replace(/\/$/,'')+'/embed/captioned/'}catch{}return ''}
function openViewer(r){viewing=r;mediaIndex=Math.max(0,safeMedia(r).findIndex(m=>m.type==='video'));$('viewerTitle').textContent=r.title;$('viewerCaption').textContent=r.caption||'';$('viewerMeta').textContent=r.platform+' · '+mediaKind(r);$('viewerOriginal').hidden=!r.url;$('viewerOriginal').href=r.url||'#';$('embedPost').hidden=!embedURL(r);$('viewer').showModal();renderMedia();studyOpen(r)}
function renderMedia(){if(!viewing)return;studyDetach();let m=safeMedia(viewing),a=m[mediaIndex],stage=$('viewerStage');stage.innerHTML='';$('galleryControls').hidden=m.length<2;$('galleryCounter').textContent=m.length?(mediaIndex+1)+' / '+m.length:'';
  if(!a){stage.textContent='暂时无法预览，请打开原帖。';return}
  let el=document.createElement(a.type==='video'?'video':'img');if(a.type==='video'){el.controls=true;el.playsInline=true;el.preload='none';if(a.poster)el.poster=a.poster}else{el.alt=viewing.title;el.referrerPolicy='no-referrer'}el.src=a.url;el.addEventListener('error',()=>{stage.replaceChildren();let p=document.createElement('p');p.textContent='此媒体地址已失效或原平台禁止跨站播放，请打开原帖。';stage.append(p)});stage.append(el);if(a.type==='video')studyBind(el)
}
function closeViewer(){studyDetach();$('viewerStage').replaceChildren();viewing=null;if($('viewer').open)$('viewer').close()}

function save(){try{localStorage.setItem('vault.records',JSON.stringify(records));localStorage.setItem('vault.folders',JSON.stringify(folders));return true}catch{$('status').textContent='存储空间不足，请先导出备份。';return false}}
function render(){classify();
let visible=records.filter(r=>(platform==='all'||r.platform===platform)&&(kind==='all'||(r.kinds||[]).includes(kind))&&(folder==='all'||r.folder===folder)&&[r.title,r.caption,r.url,r.note,(r.cues||[]).map(c=>c.text).join(' '),...(r.tags||[])].join(' ').toLowerCase().includes($('search').value.toLowerCase())&&($('mediaFilter').value==='all'||($('mediaFilter').value==='video'?isVideo(r):$('mediaFilter').value==='image'?(r.localMediaCount||safeMedia(r).some(m=>m.type==='image'))&&!isVideo(r):!r.localMediaCount&&safeMedia(r).length===0)));
visible.sort((a,b)=>$('sort').value==='title'?a.title.localeCompare(b.title):$('sort').value==='old'?a.added-b.added:b.added-a.added);$('allCount').textContent=records.length;['igCount','xhsCount','dyCount'].forEach((id,i)=>$(id).textContent=records.filter(r=>r.platform===platforms[i]).length);$('heading').textContent=folder!=='all'?folder:platform==='all'?'全部内容':platform;$('subtitle').textContent=visible.length+' 条内容';$('empty').hidden=visible.length>0;$('empty').querySelector('h2').textContent=records.length?'没有匹配的内容':'暂无内容';
$('cards').innerHTML=visible.map(r=>{let cl=r.platform==='Instagram'?'ig':r.platform==='小红书'?'red':'dy';let icon=r.platform==='Instagram'?'IG':r.platform==='小红书'?'小红书':'抖音';let image=poster(r),media=safeMedia(r),video=isVideo(r),count=r.localMediaCount||media.length;
return '<article class="item"><button type="button" data-view="'+esc(r.id)+'" class="cover '+cl+'" aria-label="打开 '+esc(r.title)+'">'+(image?'<img loading="lazy" referrerpolicy="no-referrer" src="'+esc(image)+'" alt="" onerror="this.remove()">':'<span>'+icon+'</span>')+'<span class="mediaBadge">'+(video?'▶ 视频':count>1?'▧ '+count+' 张':count?'图片':'查看内容')+'</span></button><div class="body"><div class="meta"><i class="'+cl+'"></i>'+esc(r.platform)+' · '+(r.kinds||[]).map(k=>k==='liked'?'点赞':'收藏').join(' / ')+'</div><h3><button class="titleButton" data-view="'+esc(r.id)+'">'+esc(r.title)+'</button></h3>'+(r.caption&&r.caption!==r.title?'<div class="previewCaption">'+esc(r.caption)+'</div>':'')+'<div class="chips"><span class="chip">'+esc(r.folder||'未分类')+'</span>'+ (r.tags||[]).map(t=>'<span class="chip">'+esc(t)+'</span>').join('')+'</div>'+(r.syncNote?'<div class="note syncWarning">'+esc(r.syncNote)+'</div>':'')+(r.note?'<div class="note">'+esc(r.note)+'</div>':'')+'<div class="itemfooter">'+(r.url?'<a target="_blank" rel="noopener noreferrer" href="'+esc(r.url)+'">原帖</a>':'<span class="muted">本地媒体</span>')+'<button data-edit="'+esc(r.id)+'">编辑</button></div></div></article>'}).join('')||(records.length?'<p class="empty-result">没有符合条件的记录。</p>':'');
$('folders').innerHTML=folders.map(f=>'<button data-folder="'+esc(f)+'" class="'+(folder===f?'active':'')+'">'+esc(f)+'</button>').join('');document.querySelectorAll('[data-platform]').forEach(b=>b.classList.toggle('active',b.dataset.platform===platform&&folder==='all'));document.querySelectorAll('[data-kind]').forEach(b=>b.classList.toggle('active',b.dataset.kind===kind))}
function parseText(s){return [...s.matchAll(/https?:\/\/[^\s<>"'，。；！、\]）)]+/g)].map(m=>({url:m[0]}))}
function add(entries,requested,defaultKind){let added=0,merged=0,skipped=0;for(let x of entries){let url=normalized(x.url);if(!url){skipped++;continue}let p=identify(url);if(requested!=='auto'&&p!==requested){skipped++;continue}let id=identity(url),ks=Array.isArray(x.kinds)?x.kinds.filter(k=>['saved','liked'].includes(k)):[x.kind==='liked'||x.kind==='saved'?x.kind:defaultKind];if(!ks.length)ks=[defaultKind];let title=String(x.title||x.caption||x.text||x.author||url.split('/').filter(Boolean).pop()||'未命名').slice(0,200),caption=String(x.caption||'').slice(0,3000),media=safeMedia(x),image=safeImage(x.image||x.thumbnail||'');let prev=records.find(r=>r.id===id);if(prev){prev.kinds=[...new Set([...prev.kinds,...ks])];prev.media=[...new Map([...safeMedia(prev),...media].map(m=>[m.url,m])).values()].slice(0,30);if(Object.prototype.hasOwnProperty.call(x,'syncNote'))prev.syncNote=String(x.syncNote||'');else if(x.syncSeen)prev.syncNote='';prev.cues=mergeCues(prev.cues,x.cues);prev.tracks=mergeTracks(prev.tracks,x.tracks);if(image&&!prev.image)prev.image=image;if(caption)prev.caption=caption;if(!prev.titleEdited&&(x.detail||!prev.title||prev.title===prev.url.split('/').filter(Boolean).pop())&&title!==url.split('/').filter(Boolean).pop())prev.title=title;merged++;continue}let f=String(x.folder||'未分类');if(!folders.includes(f))folders.push(f);records.push({id,url,platform:p,kinds:ks,title,caption,media,cues:mergeCues([],x.cues),tracks:mergeTracks([],x.tracks),folder:f,tags:Array.isArray(x.tags)?x.tags.map(String):[],note:String(x.note||''),image,added:Date.now(),timestamp:x.timestamp||null,titleEdited:!!x.titleEdited,syncNote:String(x.syncNote||'')});added++}return {added,merged,skipped}}
$('nav').onclick=e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.platform){platform=b.dataset.platform;folder='all'}if(b.dataset.folder){folder=b.dataset.folder;platform='all'}render()};document.querySelector('.tabs').onclick=e=>{if(e.target.dataset.kind){kind=e.target.dataset.kind;render()}};$('search').oninput=render;$('sort').onchange=render;$('mediaFilter').onchange=render;$('newFolder').onclick=()=>{let f=prompt('分类名称');if(f?.trim()&&!folders.includes(f.trim())){folders.push(f.trim());save();render()}};
$('cards').onclick=e=>{let v=e.target.closest('[data-view]');if(v){let r=records.find(r=>r.id===v.dataset.view);if(r)openViewer(r);return}let b=e.target.closest('[data-edit]');if(!b)return;editing=records.find(r=>r.id===b.dataset.edit);if(!editing)return;$('editTitle').value=editing.title;$('editFolder').innerHTML=folders.map(f=>'<option>'+esc(f)+'</option>').join('');$('editFolder').value=editing.folder;$('editTags').value=editing.tags.join(', ');$('editNote').value=editing.note;$('editDialog').showModal()};$('closeEdit').onclick=()=>$('editDialog').close();$('editForm').onsubmit=e=>{e.preventDefault();if(!editing)return;Object.assign(editing,{folderChosen:true,titleEdited:true,title:$('editTitle').value.trim()||editing.title,folder:$('editFolder').value,tags:$('editTags').value.split(/[,，]/).map(x=>x.trim()).filter(Boolean),note:$('editNote').value});save();render();$('editDialog').close()};$('deleteItem').onclick=()=>{if(editing&&confirm('移除这条本地记录？不会改变原平台。')){removeVideoFile(editing.id).catch(()=>{});archiveFile('delete',editing.id).catch(()=>{});records=records.filter(r=>r.id!==editing.id);save();render();$('editDialog').close()}};


$('closeViewer').onclick=closeViewer;$('viewer').addEventListener('close',()=>{studyDetach();$('viewerStage').replaceChildren();viewing=null});$('prevMedia').onclick=()=>{if(studyMoveLocal(-1))return;if(!viewing)return;let n=safeMedia(viewing).length;if(n){mediaIndex=(mediaIndex+n-1)%n;renderMedia()}};$('nextMedia').onclick=()=>{if(studyMoveLocal(1))return;if(!viewing)return;let n=safeMedia(viewing).length;if(n){mediaIndex=(mediaIndex+1)%n;renderMedia()}};$('embedPost').onclick=()=>{if(!viewing)return;let u=embedURL(viewing);if(!u)return;studyDetach();let frame=document.createElement('iframe');frame.src=u;frame.title='Instagram 原帖';frame.allow='autoplay; clipboard-write; encrypted-media; picture-in-picture; fullscreen';frame.referrerPolicy='no-referrer';frame.setAttribute('allowfullscreen','');$('viewerStage').replaceChildren(frame);$('galleryControls').hidden=true;};$('showMedia').onclick=renderMedia;
function classify(){
 const rules=[
 ['服装',/服装|穿搭|面料|版型|时装|球鞋|fashion|outfit|textile|garment|apparel/i],
 ['摄影',/摄影|拍摄|镜头|调色|剪辑|布光|photograph|cinematograph|filmmaking/i],
 ['运动',/网球|羽毛球|跑步|训练|健身|力量举|篮球|马拉松|hyrox|tennis|badminton|workout|running|fitness/i],
 ['设计',/设计|字体|排版|品牌视觉|建筑|平面|design|typography|branding|architecture/i],
 ['艺术',/美术馆|博物馆|展览|绘画|雕塑|油画|gallery|museum|painting|sculpture/i],
 ['学习',/教程|教学|课程|英语|论文|讲座|tutorial|lecture|research/i]];
 for(const r of records){
   if(r.folderChosen||r.folder!=='未分类')continue;
   const text=[r.title,r.caption,...(r.tags||[]),...(r.cues||[]).slice(0,20).map(c=>c.text)].join(' ');
   const match=rules.find(([name,re])=>folders.includes(name)&&re.test(text));
   if(match)r.folder=match[0];
 }
}
function connectCollector(){window.postMessage({type:'VAULT_COLLECTOR_CONNECT_V2'},location.origin)}
if(location.origin==='https://maotianyi12138-eng.github.io'&&location.pathname.startsWith('/vault/')){
 window.addEventListener('message',event=>{
 if(event.source!==window||event.origin!==location.origin)return;
 if(event.data?.type==='VAULT_COLLECTOR_READY_V2')connectCollector();
 if(event.data?.type==='VAULT_COLLECTOR_UPDATE_V2'&&Array.isArray(event.data.records)){add(event.data.records,'auto','saved');queueOffline(event.data.records);render();save()}
 });
 connectCollector();
}
render();
var offlineQueue,receiving;
function queueOffline(incoming){
 offlineQueue??=new Map();
 for(const item of incoming){
  if(!Array.isArray(item.offline)||!normalized(item.url))continue;
  const key=identity(normalized(item.url)),r=records.find(x=>x.id===key);
  if(!r)continue;
  for(const a of item.offline){
   if(!a.id?.startsWith(encodeURIComponent(key)+'-')||r.offlineIDs?.includes(a.id)||!Number.isSafeInteger(a.size)||a.size<1||a.size>134217728)continue;
   if(!/^(image\/(jpeg|webp|png|avif|gif)|video\/(mp4|webm))$/.test(a.type))continue;
   offlineQueue.set(a.id,{a,key,url:item.url})
  }
 }
 drainOffline()
}
function readOffline(a,url){
 return new Promise(resolve=>{
  const finish=value=>{clearTimeout(timer);window.removeEventListener('message',receive);resolve(value)};
  function receive(e){
   if(e.source!==window||e.origin!==location.origin||e.data?.type!=='VAULT_OFFLINE_FILE'||e.data.id!==a.id||e.data.url!==url)return;
   const b=e.data.blob;finish(b instanceof Blob&&b.type===a.type&&b.size===a.size?b:null)
  }
  const timer=setTimeout(()=>finish(null),90000);
  window.addEventListener('message',receive);window.postMessage({type:'VAULT_READ_OFFLINE',id:a.id,url},location.origin)
 })
}
async function drainOffline(){
 if(receiving)return;
 receiving=true;
 try{
  for(const [id,{a,key,url}] of offlineQueue){
   offlineQueue.delete(id);
   try{
    const r=records.find(x=>x.id===key);if(!r||r.offlineIDs?.includes(id))continue;
    const blob=await readOffline(a,url);if(!blob||!records.includes(r))continue;
    const file=new File([blob],id+'.'+a.type.split('/')[1],{type:a.type});
    const album=await archiveFile('get',key)||[];
    if(!album.some(f=>f.name===file.name))album.push(file);
    await archiveFile('put',key,album);r.offlineIDs=[...(r.offlineIDs||[]),id];
    r.localMediaCount=album.length;r.hasLocalVideo=album.some(isVideoFile);
    if(!r.localThumb&&records.length<180)r.localThumb=await makeThumb(album);
    if(!save()){delete r.localThumb;if(!save())break}
    render()
   }catch{ /* Keep the original link available if local storage is full. */ }
  }
 }finally{receiving=false}
}
