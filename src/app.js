{
const{M,EV,ap,tz,iso,hm,utc,ofs,sched,eff,mn,dur,stats,gc}=Core,$=i=>document.getElementById(i),KEY='flightlog.v1';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';');
let F={},view='list',cur=null,form={},imp=null,db=null,dl=null,undo=null,tm,memOnly=false,pend=new Set(),busy=false;
try{F=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
const keep=()=>{try{localStorage.setItem(KEY,JSON.stringify(F));memOnly=false}catch{memOnly=true}};
const clone=o=>JSON.parse(JSON.stringify(o)),live=()=>Object.values(F).filter(f=>!f.del).sort((a,b)=>(b.std??Date.parse(b.date))-(a.std??Date.parse(a.date)));
async function push(){if(!db||busy)return;busy=true;try{while(pend.size){const id=[...pend][0],u=F[id].u;await db.doc('flights/'+id).set(clone(F[id]));if(F[id].u===u)pend.delete(id)}}catch{setTimeout(push,15000)}finally{busy=false}}
function save(f){f.u=Date.now();F[f.id]=f;keep();pend.add(f.id);push();if(memOnly)toast('端末に保存できません。バックアップを取ってください')}
function change(f,fn,msg){const old=clone(f);fn(f);save(f);draw();if(msg)toast(msg,()=>{F[f.id]=old;save(old);draw()})}
function toast(m,u){undo=u;$('toast').innerHTML=`<span>${esc(m)}</span>${u?'<button class="lk" data-a="undo">元に戻す</button>':''}`;$('toast').className='on';clearTimeout(tm);tm=setTimeout(()=>$('toast').className='',u?9000:4000)}
const go=(v,id)=>{view=v;cur=id??null;draw();scrollTo(0,0)};
const plane='<svg viewBox="0 0 150 22" aria-hidden="true"><path d="M0 11h52M98 11h52" stroke="currentColor" stroke-width="3"/><path d="M58 9h12l-7-9h5l12 9h9c6 0 6 4 0 4h-9l-12 9h-5l7-9H58l-4 4h-3l2-6-2-6h3z" fill="currentColor"/></svg>';
const dt=d=>d.replace(/-/g,'/');
const next=f=>{let l=-1;EV.forEach((e,i)=>{if(f.man?.[e[0]]?.t!=null||f.skip?.includes(e[0]))l=i});return EV[l+1]};
const active=f=>{const n=Date.now(),a=f.std??Date.parse(f.date+'T00:00Z');return next(f)&&n>a-8*36e5&&n<a+30*36e5};
const zone=(f,e)=>tz(e[3]?f.arr:f.dep);

const V={
list(){const L=live();$('hd').innerHTML=`<h1>フライトログ</h1><div class="row" style="margin-top:14px"><button data-a="new">フライトを追加</button><button data-a="pick">CSV / KMLを取り込む</button></div>`;
 return(L.length?L.map(f=>{const s=stats(f);return`<button class="fl" data-a="open" data-id="${esc(f.id)}"><span class="row"><b>${esc(f.dep)} – ${esc(f.arr)}</b><span>${esc(f.no)}</span></span><span class="row mut"><span>${dt(f.date)}${f.reg?' · '+esc(f.reg):''}</span><span>${active(f)?'<strong class="red">記録中</strong>':s.bl!=null?'Block '+dur(s.bl):''}</span></span></button>`}).join(''):`<div class="empty"><b>まだ記録がありません</b><p class="mut">搭乗前にフライトを追加しておくと、機内ではボタンを押すだけで時刻を記録できます。</p></div>`)
 +`<h2>バックアップ</h2><p class="mut">${db?'記録はこの端末と、このページのデータ領域に保存されます。':'記録はこのブラウザだけに保存されます。定期的に書き出してください。'}</p><div class="row" style="margin-top:8px"><button data-a="backup" ${L.length?'':'disabled'}>書き出す</button><button data-a="restore">読み込む</button></div>${L.some(f=>f.trk)?'<button class="lk dan" data-a="purge" style="margin-top:10px">FR24の取り込みデータをすべて削除</button>':''}`},
edit(){const f=form,i=(k,l,p,x='')=>`<label>${l}<input id="f-${k}" data-f="${k}" value="${esc(f[k])}" placeholder="${p}" autocomplete="off" ${x}></label>`;
 $('hd').innerHTML=`<button class="lk" data-a="back">戻る</button><h1>${cur?'フライトを編集':'フライトを追加'}</h1>`;
 const c='autocapitalize="characters" autocorrect="off" spellcheck="false"';
 return`<form id="ff" style="padding-top:20px;display:grid;gap:14px"><div class="g2">${i('date','出発日（現地）','','type="date" required')}${i('no','便名','XX5678',c+' required')}${i('dep','出発地（IATA）','HND',c+' maxlength="3" required')}${i('arr','到着地（IATA）','CTS',c+' maxlength="3" required')}${i('std','STD（出発地の時刻）','','type="time"')}${i('sta','STA（到着地の時刻）','','type="time"')}${i('reg','機体記号','JA000J',c)}${i('type','機種','B767-300ER',c)}${i('seat','座席','12A',c)}</div><p id="fe" class="red" role="alert"></p><button class="pri">保存</button></form>`},
show(){const f=F[cur],s=stats(f),z=tz(f.dep),y=tz(f.arr),n=active(f)&&next(f);
 $('hd').innerHTML=`<button class="lk" data-a="back">一覧</button><div class="rt"><span>${esc(f.dep)}</span>${plane}<span>${esc(f.arr)}</span></div><p><b>${esc(f.no)}</b>　${dt(f.date)}${f.reg?'　'+esc(f.reg):''}${f.type?'　'+esc(f.type):''}${f.seat?'　'+esc(f.seat):''}</p><p>${f.std!=null?`STD ${hm(f.std,z)}`:''}${f.sta!=null?`　STA ${hm(f.sta,y)}（${ofs(f.sta,y)}）`:''}</p>`;
 const un=[f.dep,f.arr].filter(c=>!ap(c));
 const any=EV.some(e=>eff(f,e[0]));
 return(un.length?`<p class="red" style="padding-top:14px">${esc(un.join('、'))}は空港データにないため、時刻をUTCで表示しています。</p>`:'')
 +(n?`<div id="rec"><button id="tap" data-a="tap" data-k="${n[0]}"><i id="clk"></i><b>${n[1]}</b><span>${n[2]}</span></button><div class="row"><button class="lk" data-a="skip" data-k="${n[0]}">記録せず次へ</button></div></div>`:'')
 +(any?`<div class="kp">${[['出発遅延',s.dd],['到着遅延',s.ad],['Block Time',s.bl],['Flight Time',s.ft],['Taxi Out',s.xo],['Taxi In',s.xi]].map(([l,v],i)=>`<div><span>${l}</span><b class="${i<2&&v>=15?'red':''}">${i<2&&v<0?dur(-v)+'早い':dur(v)}</b></div>`).join('')}</div>`:'')
 +`<h2>時刻</h2>`+EV.map(e=>{const v=eff(f,e[0]),m=f.man?.[e[0]],q=f.imp?.[e[0]],df=m?.t!=null&&q?mn(m.t,q.t):null,t=v?hm(v.t,zone(f,e)):'—';
  return`<div class="ev"><div>${e[1]}<small>${e[2]}</small></div><button class="t ${v?.s=='f'?'fr':''}" data-a="time" data-k="${e[0]}" aria-label="${e[1]} ${t} 編集">${t}</button>${(e[4]&&v)||q?`<div class="x">${e[4]&&v?`<label class="row" style="gap:6px">${e[4]}<input id="x-${e[0]}" data-x="${e[0]}" value="${esc(v.x)}" autocapitalize="characters" autocomplete="off" style="margin:0"></label>`:''}${q?`<span class="fr">${v.s=='f'?'FR24'+(q.e?'（推定）':''):`FR24 ${hm(q.t,zone(f,e))}${q.e?'（推定）':''} ${df?(df>0?'+':'')+df+'分':'一致'}`}</span>`:''}</div>`:''}</div>`}).join('')
 +(f.trk?`<h2>航跡</h2>${chart(f)}<p class="mut" style="margin-top:6px">Flightradar24 ${f.trk.n}点、約${f.trk.km.toLocaleString()} km</p>`:'')
 +`<h2>メモ</h2><div style="display:grid;gap:12px"><label>遅延理由<input id="why" data-n="why" value="${esc(f.why)}" placeholder="貨物室の確認など"></label><label>メモ<textarea id="note" data-n="note" rows="3">${esc(f.note)}</textarea></label></div>
 <div class="row" style="margin-top:20px"><button class="pri" data-a="copy">テキストをコピー</button><button data-a="pick">CSV / KMLを取り込む</button></div><div class="row" style="margin-top:8px"><button class="lk" data-a="edit">便の情報を編集</button>${f.trk?'<button class="lk" data-a="unimp">FR24データを削除</button>':''}<button class="lk dan" data-a="del">フライトを削除</button></div>`},
review(){const r=imp,f=F[r.to];$('hd').innerHTML=`<button class="lk" data-a="back">キャンセル</button><h1>取り込みの確認</h1>`;
 const d=r.dep||f?.dep,a=r.arr||f?.arr;
 const rows=EV.filter(e=>r.imp[e[0]]).map(e=>{const q=r.imp[e[0]],m=f?.man?.[e[0]],c=f?(e[3]?f.arr:f.dep):(e[3]?a:d),dd=m?.t!=null?mn(m.t,q.t):null;return`<tr><td>${e[1]}${q.x?` <span class="mut">${e[4]} ${esc(q.x)}</span>`:''}</td><td>${m?.t!=null?hm(m.t,tz(c)):'—'}</td><td class="fr">${hm(q.t,tz(c))}${q.e?'*':''}</td><td>${dd==null?'補完':dd?(dd>0?'+':'')+dd+'分':'一致'}</td></tr>`}).join('');
 return`<p style="padding-top:20px"><b>${esc(r.no||'便名不明')}　${esc(r.dep||'?')} – ${esc(r.arr||'?')}</b><br><span class="mut">${r.n}点、約${r.trk.km.toLocaleString()} km</span></p><label style="margin-top:14px">取り込み先<select id="to">${live().map(x=>`<option value="${esc(x.id)}" ${x.id==r.to?'selected':''}>${dt(x.date)} ${esc(x.no)} ${esc(x.dep)}-${esc(x.arr)}</option>`).join('')}<option value="" ${r.to?'':'selected'}>新しいフライトとして追加</option></select></label>
 ${f&&Math.abs(r.t0-(f.std??Date.parse(f.date)))>36*36e5?'<p class="red" style="margin-top:8px">取り込み先と日付が離れています。</p>':''}
 ${rows?`<table class="cmp"><thead><tr><th>項目</th><th>手入力</th><th>FR24</th><th>差</th></tr></thead><tbody>${rows}</tbody></table>`:'<p class="red">離着陸の時刻を読み取れませんでした。航跡だけを取り込みます。</p>'}<p class="mut">手入力の時刻は変更しません。*は地上の動きからの推定です。</p><button class="pri" data-a="apply" style="width:100%;margin-top:16px">取り込む</button>`}};

function chart(f){const p=f.trk.p,P=[];for(let i=0;i<p.length;i+=4)P.push(p.slice(i,i+4));
 let c=Math.cos(P.reduce((s,q)=>s+q[0],0)/P.length*Math.PI/180),l0=P[0][1],lo=P.map(q=>{let d=q[1]-l0;return(d>180?d-360:d<-180?d+360:d)*c}),la=P.map(q=>q[0]),x0=Math.min(...lo),x1=Math.max(...lo),y0=Math.min(...la),y1=Math.max(...la);
 const W=640,H=300,k=Math.min((W-130)/(x1-x0||1),(H-80)/(y1-y0||1)),X=x=>W/2+(x-(x0+x1)/2)*k,Y=y=>H/2-(y-(y0+y1)/2)*k,n=P.length-1;
 const T=P[n][3]||1,A=Math.max(...P.map(q=>q[2]),100),ax=t=>46+t/T*(W-62),ay=a=>H+160-a/A*115,lb=(i,s)=>{const up=la[i]>=la[i?0:n];return`<circle cx="${X(lo[i])}" cy="${Y(la[i])}" r="8" fill="#ffd200" stroke="#111" stroke-width="3"/><text x="${X(lo[i])}" y="${Y(la[i])+(up?-18:34)}" text-anchor="middle" font-size="24" font-weight="700" fill="var(--ink)">${esc(s)}</text>`};
 return`<svg class="pl" viewBox="0 0 ${W} ${H+200}" role="img" aria-label="${esc(f.dep)}から${esc(f.arr)}の航跡と高度、最高${(A*100).toLocaleString()}フィート"><polyline points="${P.map((q,i)=>X(lo[i]).toFixed(1)+','+Y(la[i]).toFixed(1)).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/>${lb(0,f.dep)}${lb(n,f.arr)}<polygon points="${ax(0)},${ay(0)} ${P.map(q=>ax(q[3]).toFixed(1)+','+ay(q[2]).toFixed(1)).join(' ')} ${ax(T)},${ay(0)}" fill="#ffd200"/><path d="M46 ${ay(0)}H${W-16}" stroke="var(--ink)" stroke-width="2"/><text x="46" y="${ay(A)-12}" font-size="22" fill="var(--ink)">最高 ${(A*100).toLocaleString()} ft</text><text x="46" y="${H+188}" font-size="22" fill="var(--mut)">${hm(f.trk.t0,tz(f.dep))}</text><text x="${W-16}" y="${H+188}" text-anchor="end" font-size="22" fill="var(--mut)">${hm(f.trk.t0+T*1000,tz(f.arr))}</text></svg>`}

function draw(){if(cur&&(!F[cur]||F[cur].del)){view='list';cur=null}$('app').innerHTML=V[view]();tick();snap()}
function tick(){const c=$('clk'),f=F[cur];if(c&&f){const e=EV.find(e=>e[0]==$('tap').dataset.k),t=Date.now(),z=zone(f,e),s=hm(t,z);c.textContent=`${s.slice(0,2)}:${s.slice(2)}:${Core.p2(new Date(t).getUTCSeconds())}（${e[3]?f.arr:f.dep}）`}}setInterval(tick,1000);
const snap=()=>{try{window.claude?.hot?.snapshot(()=>({view:view=='review'?'list':view,cur,form}))}catch{}};
const ask=(t,b,ok,fn)=>{$('dlg').innerHTML=`<h3>${esc(t)}</h3><p>${esc(b)}</p><div class="row"><button class="dan" id="ok">${ok}</button><button data-a="close">キャンセル</button></div>`;$('ok').onclick=()=>{$('dlg').close();fn()};$('dlg').showModal()};
function timeDlg(k){const f=F[cur],e=EV.find(x=>x[0]==k),z=zone(f,e),m=f.man?.[k],q=f.imp?.[k],base=(eff(f,k)?.t)??(active(f)?Date.now():(e[3]?f.sta:f.std)??Date.parse(f.date+'T03:00Z')),v0=iso(base,z);
 $('dlg').innerHTML=`<h3>${e[1]}</h3><label>${esc(e[3]?f.arr:f.dep)}の現地時刻（${ofs(base,z)}）<input type="datetime-local" id="dt" value="${v0}"></label><div class="row"><button class="pri" id="ok">保存</button>${m?.t!=null?'<button id="clr">時刻を消す</button>':''}<button data-a="close">キャンセル</button></div>${q&&m?.t!=null?`<p class="mut" style="margin-top:14px">時刻を消すと、FR24の ${hm(q.t,z)} を表示します。</p>`:''}`;
 $('ok').onclick=()=>{const v=$('dt').value;if(!v)return;$('dlg').close();if(m?.t!=null&&v==v0)return;change(f,f=>{f.man||={};f.man[k]={...f.man[k],t:utc(v,z)};f.skip=(f.skip||[]).filter(x=>x!=k)},e[1]+'を保存しました')};
 if($('clr'))$('clr').onclick=()=>{$('dlg').close();change(f,f=>{delete f.man[k]},e[1]+'の時刻を消しました')};$('dlg').showModal()}
const today=()=>{const d=new Date();return`${d.getFullYear()}-${Core.p2(d.getMonth()+1)}-${Core.p2(d.getDate())}`},uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
async function out(name,data){if(dl){try{await dl.save({filename:name,data});toast('書き出しました')}catch{toast('書き出しは完了しませんでした')}return}
 if(window.claude){toast('この画面では書き出せません');return}const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9000)}
const A={undo(){const u=undo;undo=null;$('toast').className='';u?.()},close(){$('dlg').close()},back(){view=='edit'&&cur?go('show',cur):view=='review'&&imp?.from?go('show',imp.from):go('list')},open:d=>go('show',d.id),
new(){form={date:today()};go('edit')},edit(){const f=F[cur];form={...f,std:f.std!=null?iso(f.std,tz(f.dep)).slice(11):'',sta:f.sta!=null?iso(f.sta,tz(f.arr)).slice(11):''};for(const k of['man','imp','trk'])delete form[k];go('edit',cur)},
tap(d){const t=Date.now(),e=EV.find(e=>e[0]==d.k);navigator.vibrate?.(30);change(F[cur],f=>{f.man||={};f.man[d.k]={...f.man[d.k],t}},`${e[1]} ${hm(t,zone(F[cur],e))}`)},
skip(d){change(F[cur],f=>{f.skip=[...(f.skip||[]),d.k]},EV.find(e=>e[0]==d.k)[1]+'を飛ばしました')},time:d=>timeDlg(d.k),
async copy(){const t=Core.text(F[cur]);try{await navigator.clipboard.writeText(t);toast('コピーしました')}catch{$('dlg').innerHTML=`<h3>テキスト</h3><textarea rows="14" readonly id="ct">${esc(t)}</textarea><div class="row"><button data-a="close">閉じる</button></div>`;$('dlg').showModal();$('ct').select()}},
pick(){$('file').value='';$('file').click()},restore(){$('rest').value='';$('rest').click()},
backup(){out(`flightlog_${today()}.json`,JSON.stringify({app:'flightlog',v:1,flights:live()},null,1))},
del(){change(F[cur],f=>{f.del=1},'フライトを削除しました')},
unimp(){change(F[cur],f=>{delete f.imp;delete f.trk},'FR24データを削除しました')},
purge(){ask('FR24データをすべて削除','全フライトから、取り込んだ時刻と航跡を消します。手入力の記録は残ります。','削除',()=>{for(const f of live())if(f.trk){delete f.imp;delete f.trk;save(f)}draw();toast('削除しました')})},
apply(){const r=imp;let f=F[r.to];const set=f=>{f.imp=r.imp;f.trk=r.trk};
 if(!f){if(!r.dep||!r.arr){toast('空港を判別できません。先にフライトを追加してください');return}f={id:uid(),date:iso(r.t0,tz(r.dep)).slice(0,10),no:r.no,dep:r.dep,arr:r.arr,std:null,sta:null,man:{}};set(f);save(f);go('show',f.id);toast('フライトを追加しました')}else{cur=f.id;view='show';change(f,set,'取り込みました');scrollTo(0,0)}}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b)A[b.dataset.a]?.(b.dataset)});
document.addEventListener('input',e=>{const k=e.target.dataset.f;if(k)form[k]=e.target.value});
document.addEventListener('change',e=>{const t=e.target,f=F[cur];if(t.id=='to'){imp.to=t.value;draw()}else if(t.dataset.n&&f){f[t.dataset.n]=t.value;save(f)}else if(t.dataset.x&&f){const k=t.dataset.x;f.man||={};f.man[k]={...f.man[k],x:t.value.trim().toUpperCase()};save(f)}});
document.addEventListener('submit',e=>{e.preventDefault();const v={};for(const k of['date','no','dep','arr','std','sta','reg','type','seat'])v[k]=($('f-'+k).value||'').trim();for(const k of['no','dep','arr','reg'])v[k]=v[k].toUpperCase();v.no=v.no.replace(/\s/g,'');
 const bad=[v.dep,v.arr].filter(c=>!/^[A-Z]{3}$/.test(c));if(bad.length){$('fe').textContent='空港は3文字のIATAコードで入力してください。';return}
 [v.std,v.sta]=sched(v.date,v.std,v.sta,v.dep,v.arr);const old=F[cur]||{id:uid(),man:{}};const f={...old,...v};save(f);form={};go('show',f.id)});
$('file').addEventListener('change',async e=>{const x=e.target.files[0];if(!x)return;try{const r=Core.parse(await x.text(),x.name);const L=live().map(f=>({f,d:Math.abs(r.t0-(f.std??Date.parse(f.date))),s:(f.no==r.no?2:0)+(f.dep==r.dep&&f.arr==r.arr?1:0)})).filter(o=>o.s&&o.d<24*36e5).sort((a,b)=>b.s-a.s||a.d-b.d);r.from=cur;r.to=cur||L[0]?.f.id||'';imp=r;view='review';draw();scrollTo(0,0)}catch(q){toast(q.message||'読み取れませんでした')}});
$('rest').addEventListener('change',async e=>{const x=e.target.files[0];if(!x)return;try{const j=JSON.parse(await x.text());if(j.app!='flightlog'||!Array.isArray(j.flights))throw 0;let n=0;for(const f of j.flights){if(!/^[\w-]{1,40}$/.test(f.id)||!/^\d{4}-\d\d-\d\d$/.test(f.date))continue;if(!F[f.id]||F[f.id].del||(f.u||0)>F[f.id].u){save(f);n++}}draw();toast(n+'件を読み込みました')}catch{toast('このアプリのバックアップではないようです')}});
addEventListener('online',push);
async function link(){if(!window.claude?.use)return;claude.use('downloads').then(d=>dl=d).catch(()=>{});try{db=await claude.use('db')}catch{}if(!db)return;
 db.collection('flights').onSnapshot(s=>{let ch=0;const seen={};for(const d of s.docs){const r=clone(d.data()),l=F[d.id];seen[d.id]=r.u||0;if(!l||(r.u||0)>(l.u||0)){F[d.id]=r;ch=1}}
  if(!s.metadata?.fromCache){for(const id in F)if(!(id in seen)||F[id].u>seen[id])pend.add(id);push()}
  if(ch){keep();const a=document.activeElement;if(view!='edit'&&view!='review'&&!$('dlg').open&&!(a&&/INPUT|TEXTAREA/.test(a.tagName)))draw()}},()=>{});if(view=='list')draw()}
const boot=async d=>{if(d?.view){view=d.view;cur=d.cur;form=d.form||{}}try{Core.setAP(await(await fetch('airports.json')).json())}catch{toast('空港データを読み込めません。通信のある場所で開き直してください')}draw();link()};
window.claude?.hot?.ready?window.claude.hot.ready(boot):boot(window.claude?.hot?.data);
}
