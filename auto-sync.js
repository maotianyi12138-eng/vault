'use strict';
let watches=[],watchBusy=false;
async function persistWatch(){await storedFile('watch','put','settings',watches)}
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
 await persistWatch();
}finally{watchBusy=false}}
(async()=>{try{watches=await storedFile('watch','get','settings')||[];if(watches.length)scanWatches()}catch{}if(localStorage.getItem('vault.collectorEnabled')==='1')connectCollector()})();
setInterval(()=>{if(watches.length)scanWatches()},300000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&watches.length)scanWatches()});
