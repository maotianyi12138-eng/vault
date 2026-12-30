'use strict';
let watches=[],watchBusy=false;
function updateDailyStatus(dailyState,listCount){
 if(!dailyState)return;
 $('dailyStatus').textContent=(listCount||0)+' 个已配置列表 · '+(dailyState.running?'检查进行中':dailyState.message||'等待首次检查');
 let box=$('dailyLists');box.replaceChildren();for(let [id,v] of Object.entries(dailyState.lists||{})){let line=document.createElement('p');line.textContent=id.split('|').slice(0,2).join(' · ')+'：'+v.status+'／读取 '+v.seen+'／新增 '+v.added+'／多次未见 '+v.missing;box.append(line)}
}
async function persistWatch(){await storedFile('watch','put','settings',watches)}
function renderWatches(){let box=$('watchList');box.replaceChildren();for(let w of watches){let div=document.createElement('div');div.className='watchItem';let label=document.createElement('div');label.textContent=w.platform+' · '+(w.kind==='liked'?'点赞':'收藏')+' · '+w.handle.name+' · '+(w.lastMessage||'等待检查');let resume=document.createElement('button');resume.className='secondary';resume.textContent='重新授权';resume.onclick=async()=>{try{let p=await w.handle.requestPermission({mode:'read'});label.textContent=p==='granted'?'已授权，请立即检查':'未授权';if(p==='granted')scanWatches()}catch(e){label.textContent=e.message}};let remove=document.createElement('button');remove.className='secondary';remove.textContent='停止监控';remove.onclick=async()=>{if(!confirm('停止此目录的自动导入？已导入的作品与源文件不会删除。'))return;watches=watches.filter(x=>x.id!==w.id);await persistWatch();renderWatches()};div.append(label,resume,remove);box.append(div)}}
async function collectFolder(handle,path='',files=[]){for await(let [name,entry] of handle.entries()){if(files.length>=20000)throw Error('目录超过 20000 个文件，请分为较小的专用导出目录');if(entry.kind==='directory'){if(!name.startsWith('.'))await collectFolder(entry,path+name+'/',files)}else if(entry.kind==='file'&&!name.startsWith('.')&&!/\.(crdownload|part|tmp)$/i.test(name)){let f=await entry.getFile();try{Object.defineProperty(f,'webkitRelativePath',{value:'watch/'+path+name})}catch{}files.push(f)}}return files}
function groupSignature(g){return g.files.map(f=>filePath(f)+'|'+f.size+'|'+f.lastModified).sort().join('\n')+'|'+g.url+'|'+g.caption+'|'+JSON.stringify(g.cues)}
async function scanWatches(){if(watchBusy||archiveBusy)return;watchBusy=true;try{for(let w of watches){try{
 let perm=await w.handle.queryPermission({mode:'read'});if(perm!=='granted'){w.lastMessage='需重新授权目录';continue}
 let fileList=await collectFolder(w.handle),groups=await groupArchive(fileList,w.platform);let signatures=new Set(w.signatures||[]);
 // Only import a group after two observations of the same files to avoid
 // archiving a file still being written by an independent downloader.
 let pending=new Set(w.pending||[]),fresh=groups.filter(g=>!signatures.has(groupSignature(g))),stable=fresh.filter(g=>pending.has(groupSignature(g)));w.pending=fresh.map(groupSignature);
 if(stable.length){let r=await importArchiveGroups(stable,w.platform,w.kind);for(let g of r?.successful||[])signatures.add(groupSignature(g));w.signatures=[...signatures];w.lastMessage='新增归档 '+(r?.done||0)+' 组，失败 '+(r?.failed||0)+' 组'}else w.lastMessage=fresh.length?'发现 '+fresh.length+' 组，等待文件写入稳定':'没有新增文件';
 w.lastCheck=Date.now();
}catch(e){w.lastMessage='检查失败：'+e.message}}
 await persistWatch();renderWatches();$('watchStatus').textContent='目录检查：'+new Date().toLocaleTimeString();
}finally{watchBusy=false}}
$('openAutoSync').onclick=()=>{$('autoSyncDialog').showModal();renderWatches()};
$('closeAutoSync').onclick=()=>$('autoSyncDialog').close();
$('chooseWatch').onclick=async()=>{if(typeof window.showDirectoryPicker!=='function'){$('watchStatus').textContent='请使用桌面版 Chrome 打开 VAULT；此浏览器不支持目录授权。';return}try{let h=await window.showDirectoryPicker({mode:'read'});let w={id:crypto.randomUUID(),handle:h,platform:$('autoPlatform').value,kind:$('autoKind').value,signatures:[],pending:[]};watches.push(w);await persistWatch();renderWatches();scanWatches();setTimeout(scanWatches,12000)}catch(e){if(e.name!=='AbortError')$('watchStatus').textContent='授权失败：'+e.message}};
$('scanWatch').onclick=scanWatches;
(async()=>{try{watches=await storedFile('watch','get','settings')||[];renderWatches();if(watches.length)scanWatches()}catch{}if(localStorage.getItem('vault.collectorEnabled')==='1')connectCollector()})();
setInterval(()=>{if(watches.length)scanWatches()},300000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&watches.length)scanWatches()});
