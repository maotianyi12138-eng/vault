'use strict';
(()=>{
 const origin=location.origin;
 if(origin!=='https://maotianyi12138-eng.github.io'||!location.pathname.startsWith('/vault/'))return;
 let enabled=false;
 async function send(){if(!enabled)return;try{let {records=[]}=await chrome.storage.local.get('records');window.postMessage({type:'VAULT_COLLECTOR_UPDATE_V2',records},origin)}catch{}}
 window.addEventListener('message',e=>{if(e.source!==window||e.origin!==origin)return;if(e.data?.type==='VAULT_COLLECTOR_CONNECT_V2'){enabled=true;send()}if(e.data?.type==='VAULT_COLLECTOR_DISCONNECT_V2')enabled=false});
 chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.records)send()});
 window.postMessage({type:'VAULT_COLLECTOR_READY_V2'},origin);
})();
