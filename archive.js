'use strict';
let archiveGroups=[],archiveBusy=false,archiveScan=0;
const mediaExt=/\.(mp4|mov|webm|m4v|mkv|avi|jpg|jpeg|png|webp|gif|avif|heic|heif)$/i;
const videoExt=/\.(mp4|mov|webm|m4v|mkv|avi)$/i;
function isVideoFile(f){return !!f&&(String(f.type||'').startsWith('video/')||videoExt.test(f.name||''))}
function isMediaFile(f){return /^(video|image)\//.test(f.type||'')||mediaExt.test(f.name||'')}
function filePath(f){return f.webkitRelativePath||f.name}
function fileDir(f){return filePath(f).split('/').slice(0,-1).join('/')}
function stem(f){return f.name.replace(/\.[^.]+$/,'')}
function natural(a,b){return a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'})}
function basenameGroup(name){return name.replace(/(?:[_ -](?:image|video|photo|slide|picture|cover)[_ -]?\d+)$/i,'')}
function sourceFromText(text,p){let matches=parseText(text).map(x=>normalized(x.url.replace(/[\])}.,;]+$/,''))).filter(u=>u&&identify(u)===p);return [...new Set(matches)][0]||''}
function sourceFromJSON(text,p){try{let j=JSON.parse(text);if(p==='Instagram'){let code=j?.node?.shortcode||j?.shortcode||j?.media?.code;if(typeof code==='string'&&/^[a-zA-Z0-9_-]{5,30}$/.test(code))return 'https://www.instagram.com/p/'+code+'/'}return sourceFromText(JSON.stringify(j),p)}catch{return ''}}
function matchingRecord(g,p){let name=(g.dir+' '+g.title+' '+g.files.map(f=>f.name).join(' '));let choices=records.filter(r=>r.platform===p&&r.url).filter(r=>{let id=r.id.split(':').slice(1).join(':');return id.length>=6&&name.includes(id)});return choices.length===1?choices[0].url:''}
async function groupArchive(files,p){
 let dirs=new Map();
 for(let f of files){let d=fileDir(f);if(!dirs.has(d))dirs.set(d,[]);dirs.get(d).push(f)}
 let groups=[];
 for(let [dir,list] of dirs){
  let media=list.filter(isMediaFile).sort(natural);if(!media.length)continue;
  let others=list.filter(f=>!isMediaFile(f)&&/\.(txt|md|json|srt|vtt)$/i.test(f.name));
  let canonical=others.filter(f=>/^(source|url|link|caption|description|title|metadata|post)\.(txt|md|json)$/i.test(f.name));
  let generic=media.every(f=>/^(?:image|video|photo|picture|slide|cover|img)?[_ -]?\d+\./i.test(f.name));
  // A dedicated post directory or known source sidecar is a single post. A
  // flat downloads directory remains one group per related filename stem.
  let buckets=new Map();
  if(dir&&(canonical.length||generic||media.length===1)){buckets.set(dir.split('/').pop(),media)}
  else for(let f of media){let k=basenameGroup(stem(f));if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(f)}
  for(let [name,items] of buckets){
   let related=others.filter(f=>canonical.includes(f)&&buckets.size===1||items.some(m=>stem(m)===stem(f)||basenameGroup(stem(m))===basenameGroup(stem(f))));
   let url='',caption='',cues=[];let sourceRank=0;
   for(let f of related){if(f.size>2_000_000)continue;let t;try{t=await f.text()}catch{continue}if(/\.(srt|vtt)$/i.test(f.name)){cues=mergeCues(cues,parseCaptions(t));continue}let rank=/^(source|url|link)\./i.test(f.name)?3:/\.json$/i.test(f.name)?2:1;let found=/\.json$/i.test(f.name)?sourceFromJSON(t,p):sourceFromText(t,p);if(found&&rank>sourceRank){url=found;sourceRank=rank}if(/\.(txt|md)$/i.test(f.name)&&! /^(source|url|link)\./i.test(f.name)&&t.trim())caption=caption||t.trim().slice(0,4000)}
   let title=caption?caption.split('\n').find(x=>x.trim()&&!/^---$/.test(x.trim()))?.replace(/^#+\s*/,'').slice(0,160)||name:name;
   let g={dir,title,files:items,caption,cues,url,checked:true};
   if(!g.url)g.url=matchingRecord(g,p);groups.push(g);
  }
 }
 return groups;
}
function archiveRender(){
 let panel=$('archivePreview');panel.replaceChildren();let matched=archiveGroups.filter(g=>g.url).length;
 $('archiveStatus').textContent=archiveGroups.length+' 组作品 · '+matched+' 组有来源链接 · '+(archiveGroups.length-matched)+' 组将作为本地媒体保存';
 $('archiveCommit').disabled=!archiveGroups.length||archiveBusy;
 for(let [i,g] of archiveGroups.entries()){
  let row=document.createElement('div');row.className='archiveRow';let check=document.createElement('input');check.type='checkbox';check.checked=g.checked;check.onchange=()=>g.checked=check.checked;
  let content=document.createElement('div'),h=document.createElement('h3');h.textContent=g.title||'未命名作品';let meta=document.createElement('p');let videos=g.files.filter(isVideoFile).length;meta.textContent=videos+' 个视频 · '+(g.files.length-videos)+' 张图片 · '+(g.files.reduce((a,f)=>a+f.size,0)/1048576).toFixed(1)+' MB';
  let input=document.createElement('input');input.type='url';input.placeholder='可选：粘贴原帖地址以关联已有收藏';input.value=g.url;input.oninput=()=>g.url=input.value;
  content.append(h,meta,input);row.append(check,content);panel.append(row)
 }
}
async function scanArchive(files){let token=++archiveScan;if(!files?.length)return;$('archiveStatus').textContent='正在整理目录、链接和字幕…';$('archiveCommit').disabled=true;let next=await groupArchive([...files],$('archivePlatform').value);if(token!==archiveScan)return;archiveGroups=next;archiveRender()}
async function localID(p,g){let key=p+'|'+g.dir+'|'+g.files.map(f=>f.name+':'+f.size).join('|'),digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));return 'local:'+Array.from(new Uint8Array(digest)).slice(0,12).map(b=>b.toString(16).padStart(2,'0')).join('')}
async function makeThumb(files){let f=files.find(x=>!isVideoFile(x))||files.find(isVideoFile);if(!f)return '';let u=URL.createObjectURL(f);try{let el=isVideoFile(f)?document.createElement('video'):new Image();let isV=isVideoFile(f);if(isV){el.muted=true;el.preload='metadata';el.playsInline=true}await new Promise((resolve,reject)=>{let tm=setTimeout(()=>reject(Error('timeout')),3500);el.onerror=()=>{clearTimeout(tm);reject(Error('decode'))};if(isV)el.onloadeddata=()=>{clearTimeout(tm);resolve()};else el.onload=()=>{clearTimeout(tm);resolve()};el.src=u;if(isV)el.preload='auto'});let w=isV?el.videoWidth:el.naturalWidth,h=isV?el.videoHeight:el.naturalHeight;if(!w||!h)return '';let c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*Math.min(1,240/w)));c.height=Math.max(1,Math.round(h*Math.min(1,240/w)));c.getContext('2d').drawImage(el,0,0,c.width,c.height);return c.toDataURL('image/jpeg',0.48)}catch{return ''}finally{URL.revokeObjectURL(u)}}
$('openArchive').onclick=()=>{$('archiveDialog').showModal()};
$('closeArchive').onclick=()=>{if(!archiveBusy)$('archiveDialog').close()};
$('archiveFolder').onchange=()=>{ $('archiveFiles').value='';scanArchive($('archiveFolder').files)};
$('archiveFiles').onchange=()=>{$('archiveFolder').value='';scanArchive($('archiveFiles').files)};
$('archivePlatform').onchange=()=>scanArchive($('archiveFolder').files.length?$('archiveFolder').files:$('archiveFiles').files);
async function importArchiveGroups(groups,p,k){
 if(archiveBusy)return {done:0,failed:groups.length};if(!groups.length){$('archiveStatus').textContent='请先选择要导入的作品。';return}
 for(let g of groups){if(g.url.trim()&&(!normalized(g.url.trim())||identify(g.url.trim())!==p)){$('archiveStatus').textContent='请检查「'+g.title+'」的原帖地址是否与所选平台一致。';return}}
 archiveBusy=true;$('archiveCommit').disabled=true;let done=0,failed=0,successful=[];
 try{for(let g of groups){try{
   let url=normalized(g.url.trim()),id=url?identity(url):await localID(p,g);
   let existing=records.find(r=>r.id===id),previous=await archiveFile('get',id)||[],all=[...new Map([...previous,...g.files].map(f=>[f.name+'|'+f.size,f])).values()];
   await archiveFile('put',id,all);
   if(!existing){existing={id,url:url||'',platform:p,kinds:[k],title:g.title||'本地作品',caption:g.caption||'',media:[],folder:'未分类',tags:[],note:'',image:'',added:Date.now(),cues:[],tracks:[]};records.push(existing)}
   existing.kinds=[...new Set([...(existing.kinds||[]),k])];
   if(g.caption){existing.caption=g.caption;if(!existing.titleEdited&&(!existing.title||existing.title===existing.url?.split('/').filter(Boolean).pop()))existing.title=g.title}
   existing.cues=mergeCues(existing.cues,g.cues);existing.localMediaCount=all.length;existing.hasLocalVideo=all.some(isVideoFile);
   // Thumbnail is a small local preview; the original file itself stays intact in IndexedDB.
   if(!existing.localThumb&&groups.length<=100)existing.localThumb=await makeThumb(all);
   if(!save()){$('archiveStatus').textContent='本地元数据容量不足；剩余文件未处理。';failed++;break}
   done++;successful.push(g);$('archiveStatus').textContent='已保存 '+done+' / '+groups.length+' 组作品…';
  }catch(e){failed++;$('archiveStatus').textContent='部分文件保存失败：'+e.message}}
 }finally{archiveBusy=false;$('archiveCommit').disabled=false;render();$('archiveStatus').textContent='完成：'+done+' 组已保存，'+failed+' 组失败/未完成。';$('status').textContent='本地媒体导入：'+done+' 组；视频从本机文件直接播放。'}return {done,failed,successful};
}
$('archiveCommit').onclick=()=>importArchiveGroups(archiveGroups.filter(g=>g.checked),$('archivePlatform').value,$('archiveKind').value);
