// 全点の航跡の保存（IndexedDB）。キーは f.trk.id
// 取り込みのたびに新しいIDで書き、あとから中身を変えない。at は保存時刻、s=1 はデータ領域へ送信済み
const Tracks=(()=>{
const OS='tracks';let con=null;
const open=()=>con||=new Promise((ok,ng)=>{const r=indexedDB.open('dooid',1);r.onupgradeneeded=()=>r.result.createObjectStore(OS);r.onerror=()=>ng(r.error);
 r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{d.close();con=null};d.onclose=()=>{con=null};ok(d)}});
// 書き込みの完了（oncomplete）まで待つ。応答がないまま画面を止めないよう時間を区切る
async function run(mode,fn){let tm;try{return await Promise.race([open().then(d=>new Promise((ok,ng)=>{const t=d.transaction(OS,mode),r=fn(t.objectStore(OS));t.oncomplete=()=>ok(r?.result);t.onerror=t.onabort=()=>ng(t.error||Error('abort'))})),
 new Promise((_,ng)=>{tm=setTimeout(()=>ng(Error('timeout')),8000)})])}catch(e){con=null;throw e}finally{clearTimeout(tm)}}
const get=id=>run('readonly',s=>s.get(id)),put=(id,d,s=0)=>run('readwrite',o=>o.put({d,at:Date.now(),s},id));
const del=ids=>run('readwrite',o=>{for(const id of ids)o.delete(id)}),sent=(id,r)=>run('readwrite',o=>o.put({...r,s:1},id));
async function list(){const o=[];await run('readonly',s=>{s.openCursor().onsuccess=e=>{const c=e.target.result;if(c){o.push({id:c.key,at:c.value.at,s:c.value.s});c.continue()}}});return o}
return{get,put,del,sent,list}})();
