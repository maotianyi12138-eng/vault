'use strict';
(()=> {
 const endpoint='http://127.0.0.1:8765', tokenKey='vault.engine.session';
 let running=false;
 const status=$('engineStatus');
 async function request(path,token){
   const r=await fetch(endpoint+path,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(120000)});
   if(!r.ok)throw Error('HTTP '+r.status);
   return r;
 }
 async function sync(){
   const token=sessionStorage.getItem(tokenKey);if(!token||running||archiveBusy)return;
   running=true;status.textContent='连接后台…';
   try{
     const snapshot=await (await request('/status',token)).json();
     const sources=$('engineSources');sources.replaceChildren();
     for(const [name,s] of Object.entries(snapshot.sources||{})){
       const line=document.createElement('div');line.className='watchItem';
       line.textContent=name+' · '+({ok:'已检查',error:'需要处理','not configured':'未配置',checking:'检查中'}[s.status]||'等待')+(s.status==='ok'?' · '+s.seen+' 条': '');
       if(s.status==='error')line.title=s.error||'';sources.append(line)
     }
     const incoming=Array.isArray(snapshot.records)?snapshot.records:[];let imported=0,failed=0,remaining=0;
     for(const item of incoming){
       const url=normalized(item.url);if(!url||!['saved','liked'].includes(item.kind))continue;
       let id=identity(url),r=records.find(x=>x.id===id);
       if(!r||!r.kinds?.includes(item.kind))add([{url,title:item.title,caption:item.caption,kind:item.kind}],identify(url),item.kind);
       r=records.find(x=>x.id===id);if(!r)continue;
       const known=new Set(r.engineAssets||[]),fresh=(item.assets||[]).filter(a=>!known.has(a.id)&&/^[a-f0-9]{64}\.[a-z0-9]+$/.test(a.id));
       if(!fresh.length)continue;
       if(imported>=20){remaining++;continue}
       try{
         let album=await archiveFile('get',id)||[],files=[];
         for(const a of fresh){
           if(a.size>1_000_000_000)throw Error('File exceeds browser import limit');
           const blob=await (await request('/asset/'+a.id,token)).blob();
           if(blob.size!==a.size)throw Error('Incomplete local file');
           const file=new File([blob],a.name,{type:blob.type});
           if(/\.(srt|vtt)$/i.test(a.name))r.cues=mergeCues(r.cues,parseCaptions(await file.text()));
           else if(isMediaFile(file))files.push(file);
           known.add(a.id);
         }
         album=[...new Map([...album,...files].map(f=>[f.name+'|'+f.size,f])).values()];
         await archiveFile('put',id,album);
         r.engineAssets=[...known]; r.localMediaCount=album.length;r.hasLocalVideo=album.some(isVideoFile);
         if(!r.localThumb&&album.length)r.localThumb=await makeThumb(album);
         imported++;
       }catch(err){failed++;}
     }
     save();render();status.textContent='后台已连接 · '+incoming.length+' 条 · 新归档 '+imported+' 组'+(failed?' · '+failed+' 组待重试':'')+(remaining?' · '+remaining+' 组排队':'');
   }catch(e){status.textContent='后台未连接 · 检查本地服务、连接码和浏览器本地网络权限'}
   finally{running=false}
 }
 $('engineConnect').onclick=()=>{const token=$('engineToken').value.trim();if(!token)return;sessionStorage.setItem(tokenKey,token);$('engineToken').value='';sync()};
 $('engineRefresh').onclick=sync;
 $('engineDisconnect').onclick=()=>{sessionStorage.removeItem(tokenKey);status.textContent='未连接';$('engineSources').replaceChildren()};
 if(sessionStorage.getItem(tokenKey))sync();setInterval(sync,300000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
})();
