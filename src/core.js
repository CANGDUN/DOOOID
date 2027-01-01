// 純粋な計算部分（時刻変換・CSV/KML解析・推定）
const Core=(()=>{
const M=60000,EV=[['brd','Boarding','自分が搭乗した',0],['door','Door Closed','ドアクローズ',0],['off','Off-block','駐機位置を離れ、動き始めた',0,'Spot'],['taxi','Taxi Start','自走開始',0],['to','Takeoff','車輪が滑走路を離れた',0,'RWY'],['sOff','Seat Belt Sign Off','ベルトサイン消灯',0],['sOn','Seat Belt Sign On','着陸まで続く点灯（揺れで先に点いた場合も）',1],['ann','Landing Announcement','10,000 ft付近の着陸準備アナウンス',1],['ldg','Landing','接地',1,'RWY'],['on','On-block','駐機位置に停止',1,'Spot'],['open','Door Open','ドアオープン',1]];
let AP={};const setAP=a=>{AP=Object.fromEntries(a.map(x=>[x[0],{iata:x[0],icao:x[1],tz:x[2],lat:x[3],lon:x[4],rw:x[5],name:x[6]||''}]))};
// 機種の候補と、その省略表記（IATA・ICAOの機種コード）。同じコードの機種が複数あるときは、先に書いたほうに直す
const TYPES=`A220-100 221 BCS1|A220-300 223 BCS3|A319 319 32D|A320 320 32A|A320neo 32N A20N|A321 321 32B|A321neo 32Q A21N|A321XLR 32Q A21N|A330-200 332 A332|A330-300 333 A333|A330-900 339 A339|A350-900 359 A359|A350-1000 351 A35K 35K|A380-800 388 A388|B737-700 73G 73W|B737-800 738 73H B738|B737-900ER 739 73J B739|B737-8 7M8 B38M|B737-9 7M9 B39M|B747-8 74H 748 B748|B757-200 752 75W B752|B767-300ER 763 76W B763|B777-200 772 B772|B777-200ER 772 B772|B777-300 773 B773|B777-300ER 77W B77W|B787-8 788 B788|B787-9 789 B789|B787-10 781 78X B78X|E170 E70|E175 E75 E7W E75L E75S|E190 E90|E190-E2 290 E290|E195-E2 295 E295|CRJ700 CR7 CRJ7|CRJ900 CR9 CRJ9|DHC-8-Q400 DH4 DH8D Q400|ATR42-600 AT46|ATR72-600 AT76|C909 C27 AJ27 ARJ21|C919 919`.split('|').map(x=>x.split(' '));
// 省略表記か、区切りやA・Bを省いた機種名を、正式な機種名にする。分からないものは空
const plane=s=>{const n=x=>x.normalize('NFKC').toUpperCase().replace(/[\s-]/g,''),q=n(s||'');if(!q)return'';return(TYPES.find(t=>n(t[0])==q)||TYPES.find(t=>t.slice(1).includes(q))||TYPES.find(t=>/^[AB]\d/.test(t[0])&&n(t[0]).slice(1)==q)||[''])[0]};
// 空港の入力をIATAコードにする。ICAOコードと地名も、1つに決まれば受け付ける
const lookup=s=>{const n=x=>x.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''),q=n(s||'');if(!q)return'';if(AP[q.toUpperCase()])return q.toUpperCase();const A=Object.values(AP),one=f=>{const r=A.filter(f);return r.length==1?r[0].iata:''};return one(a=>a.icao.toLowerCase()==q)||one(a=>n(a.name)==q||a.name.split(/[()]/).some(x=>n(x)==q))||(q.length>2?one(a=>n(a.name).includes(q)):'')};
const ap=c=>AP[c],tz=c=>AP[c]?.tz||'UTC',p2=n=>String(n).padStart(2,'0');
const fm={};function parts(t,z){fm[z]||=new Intl.DateTimeFormat('en-US',{timeZone:z,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});const o={};for(const p of fm[z].formatToParts(t))o[p.type]=p.value;return o}
const offs=(t,z)=>{const o=parts(t,z);return Date.UTC(o.year,o.month-1,o.day,o.hour,o.minute,o.second)-Math.floor(t/1000)*1000};
const iso=(t,z)=>{const o=parts(t,z);return`${o.year}-${o.month}-${o.day}T${o.hour}:${o.minute}`},hm=(t,z)=>iso(t,z).slice(11).replace(':','');
const utc=(s,z)=>{const n=Date.parse(s.slice(0,16)+':00Z');let t=n-offs(n,z);return n-offs(t,z)};
const ofs=(t,z)=>{const m=Math.round(offs(t,z)/M),a=Math.abs(m);return'UTC'+(m<0?'-':'+')+Math.floor(a/60)+(a%60?':'+p2(a%60):'')};
const shift=(d,n)=>new Date(Date.parse(d+'T00:00Z')+n*864e5).toISOString().slice(0,10);
const sched=(d,std,sta,a,b)=>{const s=std?utc(d+'T'+std,tz(a)):null;let e=null;if(sta&&s!=null)for(const n of[-1,0,1,2]){const t=utc(shift(d,n)+'T'+sta,tz(b));if(t>s){e=t;break}}else if(sta)e=utc(d+'T'+sta,tz(b));return[s,e]};
const eff=(f,k)=>f.man?.[k]?.t!=null?{...f.man[k],s:'m'}:f.imp?.[k]?.t!=null?{...f.imp[k],s:'f',x:f.man?.[k]?.x||f.imp[k].x}:null;
const ST={div:'ダイバート',rtn:'引き返し',cnl:'欠航'},arrOf=f=>f.st=='rtn'?f.dep:f.st=='div'&&f.act||f.arr;
const arrT=f=>{const t=['sOn','ann','ldg','on','open'].map(k=>eff(f,k)?.t).filter(x=>x!=null);return t.length?Math.min(...t):Infinity},logTz=(f,t)=>tz(t>=arrT(f)?arrOf(f):f.dep);
const sim=f=>{const a=f.man?.sOn?.t;return a!=null&&a===f.man?.ann?.t};
const line=f=>{const L=[...(f.log||[])].sort((a,b)=>a.t-b.t),o=[];for(const e of EV){const t=eff(f,e[0])?.t;while(t!=null&&L.length&&L[0].t<t)o.push({l:L.shift()});o.push({e})}const last=o.findLastIndex(x=>x.l||eff(f,x.e[0]));o.splice(last+1,0,...L.map(l=>({l})));return o};
const mn=(a,b)=>a==null||b==null?null:Math.floor(b/M)-Math.floor(a/M),dur=m=>m==null?'—':(m<0?'-':'')+(Math.abs(m)>=60?Math.floor(Math.abs(m)/60)+':'+p2(Math.abs(m)%60):Math.abs(m)+'分');
// Block Time と Flight Time は、1時間未満でも h:mm で書く
const clock=m=>m==null?'—':(m<0?'-':'')+Math.floor(Math.abs(m)/60)+':'+p2(Math.abs(m)%60);
const stats=f=>{const e=k=>eff(f,k)?.t;return{dd:mn(f.std,e('off')),ad:f.st?null:mn(f.sta,e('on')),bl:mn(e('off'),e('on')),ft:mn(e('to'),e('ldg')),xo:mn(e('off'),e('to')),xi:mn(e('ldg'),e('on'))}};
// 過去の自分の記録からの見込み（同じ路線・同じ方向、通常運航だけ）
const at=f=>f.std??eff(f,'off')?.t??eff(f,'to')?.t??Date.parse(f.date+'T12:00Z'),same=(f,all)=>all.filter(x=>!x.del&&x.dep==f.dep&&x.arr==f.arr);
const mid=L=>{const v=L.filter(x=>x!=null).sort((a,b)=>a-b),n=v.length;return n?{n,lo:v[0],hi:v[n-1],mid:Math.round((v[(n-1)>>1]+v[n>>1])/2)}:null};
const agg=(L,k)=>mid(L.filter(x=>!x.st).map(x=>stats(x)[k]).filter(x=>x>=0&&x<1440));
const past=(f,all)=>same(f,all).filter(x=>x.id!=f.id&&at(x)<at(f));
const est=(f,all)=>{const e=k=>eff(f,k)?.t;if(f.st||e('on')!=null||e('open')!=null)return null;const P=past(f,all);for(const[a,k,m,l]of[['ldg','on','xi','Taxi In'],['to','ldg','ft','Flight Time'],['off','on','bl','Block Time']]){if(e(a)==null||e(k)!=null)continue;const g=agg(P,m);if(g)return{k,l,...g,t:Math.floor(e(a)/M)*M}}return null};
const R=Math.PI/180,km=(a,b,c,d)=>{const x=(d-b)*R*Math.cos((a+c)/2*R),y=(c-a)*R;return 6371*Math.hypot(x,y)},gc=(a,b,c,d)=>12742*Math.asin(Math.sqrt(Math.sin((c-a)*R/2)**2+Math.cos(a*R)*Math.cos(c*R)*Math.sin((d-b)*R/2)**2));
const brg=(p,q)=>(Math.atan2((q.lon-p.lon)*Math.cos(p.lat*R),q.lat-p.lat)/R+360)%360,ad=(a,b)=>Math.abs(((a-b+540)%360)-180);
const near=p=>{let b=null,m=9;for(const k in AP){const a=AP[k];if(Math.abs(a.lat-p.lat)>.2)continue;const d=km(p.lat,p.lon,a.lat,a.lon);if(d<m){m=d;b=k}}return b};
function runway(c,pts){const A=AP[c];if(!A||!pts.length)return'';let best='',m=.12;for(const[n1,a,b,n2,x,y]of A.rw)for(const[n,p,q]of[[n1,{lat:a,lon:b},{lat:x,lon:y}],[n2,{lat:x,lon:y},{lat:a,lon:b}]]){const h=brg(p,q);if(pts.some(z=>ad(z.dir,h)>20))continue;let s=0;for(const z of pts)s+=Math.abs(km(p.lat,p.lon,z.lat,z.lon)*Math.sin((brg(p,z)-h)*R));s/=pts.length;if(s<m){m=s;best=n}}return best}
function csv(t){const L=t.replace(/^\uFEFF/,'').trim().split(/\r?\n/),cells=l=>(l.match(/("([^"]|"")*"|[^,]*)(,|$)/g)||[]).map(c=>c.replace(/,$/,'').replace(/^"|"$/g,'')),h=cells(L[0]).map(x=>x.trim().toLowerCase()),i=n=>h.indexOf(n);
 if(i('timestamp')<0||i('position')<0)throw Error('Flightradar24のCSVではないようです。');
 let cs='';const pts=L.slice(1).map(l=>{const c=cells(l),[a,b]=(c[i('position')]||'').split(',').map(Number);cs||=c[i('callsign')]||'';return{t:+c[i('timestamp')]*1000,lat:a,lon:b,alt:+c[i('altitude')],spd:+c[i('speed')],dir:+c[i('direction')]}});return{pts,cs}}
function kml(t){const d=new DOMParser().parseFromString(t,'text/xml');if(d.querySelector('parsererror'))throw Error('KMLを読み取れませんでした。');
 const g=(e,n)=>e.getElementsByTagNameNS('*',n)[0]?.textContent.trim()||'',pts=[];
 for(const e of d.getElementsByTagNameNS('*','Placemark')){const w=g(e,'when'),pt=e.getElementsByTagNameNS('*','Point')[0];if(!w||!pt)continue;const[lon,lat,m]=g(pt,'coordinates').split(',').map(Number),s=g(e,'description').replace(/<[^>]*>/g,' '),n=k=>{const r=s.match(new RegExp(k+'\\s*:?\\s*([\\d,.]+)','i'));return r?+r[1].replace(/,/g,''):null};pts.push({t:Date.parse(w),lat,lon,alt:n('Altitude')??Math.round((m||0)/.3048),spd:n('Speed'),dir:n('Heading')})}
 const w=[...d.getElementsByTagNameNS('*','Track')].flatMap(e=>{const a=[...e.getElementsByTagNameNS('*','when')],c=[...e.getElementsByTagNameNS('*','coord')];return a.map((x,i)=>{const[lon,lat,m]=(c[i]?.textContent||'').trim().split(/\s+/).map(Number);return{t:Date.parse(x.textContent),lat,lon,alt:Math.round((m||0)/.3048),spd:null,dir:null}})});
 const o=pts.length?pts:w;if(!o.length)throw Error('KMLに時刻つきの航跡がありません。CSVをお使いください。');return{pts:o,cs:(g(d,'name').match(/[A-Z0-9]{2,3}\d{1,4}/)||[''])[0]}}
// 航跡上の位置。点の間は大圏に沿って補間し、GAPより空いた区間なら g=1。航跡の範囲外は null
const GAP=2*M,near180=(x,r)=>x+360*Math.round((r-x)/360);
function locate(pts,t){const n=pts.length;if(!n||t<pts[0].t||t>pts[n-1].t)return null;let a=0,b=n-1;while(b-a>1){const m=(a+b)>>1;if(pts[m].t<=t)a=m;else b=m}
 const p=pts[a],q=pts[b],d=q.t-p.t,k=d?(t-p.t)/d:0,v=z=>{const c=Math.cos(z.lat*R);return[c*Math.cos(z.lon*R),c*Math.sin(z.lon*R),Math.sin(z.lat*R)]},u=v(p),w=v(q),o=2*Math.asin(Math.min(1,Math.hypot(u[0]-w[0],u[1]-w[1],u[2]-w[2])/2)),s=Math.sin(o),f=o<1e-9?[1-k,k]:[Math.sin((1-k)*o)/s,Math.sin(k*o)/s],[x,y,z]=u.map((c,i)=>c*f[0]+w[i]*f[1]);
 return{t,lat:Math.atan2(z,Math.hypot(x,y))/R,lon:near180(Math.atan2(y,x)/R,p.lon),alt:p.alt+(q.alt-p.alt)*k,...(d>GAP&&k>0&&k<1?{g:1}:{})}}
// 地図に使う点の並び。日付変更線をまたいでも経度が飛ばないようにつなぐ。full がなければ間引いた航跡を使う
function points(trk,full){const o=full?unpack(full):[];if(!full)for(let i=0;i<trk.p.length;i+=4)o.push({t:trk.t0+trk.p[i+3]*1000,lat:trk.p[i],lon:trk.p[i+1],alt:trk.p[i+2]*100,spd:null,dir:null});o.forEach((p,i)=>{if(i)p.lon=near180(p.lon,o[i-1].lon)});return o}
// 飛行中のイベントと時刻つきメモの位置。保存はせず、そのつど求める
// 手入力で秒が0なら分単位の時刻とみなし、その1分間に通った区間を seg に入れて、真ん中を位置とする
function mark(f,pts,k,n,t,s,a){const w=s=='m'&&t%M==0&&locate(pts,t)&&locate(pts,t+M),p=locate(pts,w?t+M/2:t);return{k,n,t,s,a,p,seg:w?[locate(pts,t),...pts.filter(q=>q.t>t&&q.t<t+M),locate(pts,t+M)]:null,af:mn(eff(f,'to')?.t,t),be:mn(t,eff(f,'ldg')?.t)}}
// 時刻つきメモの種別。k がない以前のメモは、一時点灯の定型文から判別する。k:'' は普通のメモ
const logK=l=>l.k??(/^Seat Belt Sign On/.test(l.s||'')?'sOn':/^Seat Belt Sign Off/.test(l.s||'')?'sOff':'');
function marks(f,pts){const T=eff(f,'to')?.t,L=eff(f,'ldg')?.t,o=[],add=(...a)=>o.push(mark(f,pts,...a));
 for(const[k,n,,a]of EV){if(!['to','sOff','sOn','ann','ldg'].includes(k)||k=='ann'&&sim(f))continue;const e=eff(f,k);if(e)add(k,k=='sOn'&&sim(f)?'Seat Belt Sign On / Landing Announcement':n,e.t,e.s,a)}
 const t0=T??pts[0]?.t,t1=L??pts.at(-1)?.t;for(const l of f.log||[])if(l.t>=t0&&l.t<=t1)o.push({...mark(f,pts,'log',l.s||'メモ',l.t,'m',l.t-t0>t1-l.t?1:0),b:logK(l)});
 return o.sort((a,b)=>a.t-b.t)}
// 航跡がない便の略線。入力した滑走路と空港の位置を大圏で結ぶ（実際に飛んだ経路ではない）
// pts は滑走路の端と端だけで、間はGAPより空けて破線にする。line は略図と表示範囲に使う
function route(f){const A=AP[f.dep],B=AP[arrOf(f)];if(!A||!B||f.st=='cnl')return null;const e=[eff(f,'to'),eff(f,'ldg')];if(!e[0]&&!e[1])return null;
 const ends=(a,x)=>{for(const r of a.rw){const p={lat:r[1],lon:r[2]},q={lat:r[4],lon:r[5]};if(r[0]==x)return[p,q];if(r[3]==x)return[q,p]}return null},x=k=>eff(f,k)?.x||f.man?.[k]?.x,a=ends(A,x('to'))||[A],b=ends(B,x('ldg'))||[B],P=[];
 const add=(p,t)=>{const l=P.at(-1);P.push({t,lat:p.lat,lon:l?near180(p.lon,l.lon):p.lon,alt:0})};
 a.forEach((p,i)=>add(p,i*1000));const line=[...P],same=f.dep==arrOf(f);if(same)return{same,line:[...P,...b],tracks:[a,b].map(r=>r.map((p,i)=>({t:i*1000,lat:p.lat,lon:p.lon,alt:0}))),marks:ms()};
 const s=P.at(-1);for(let i=1;i<=48;i++){const p=locate([s,{...b[0],t:s.t+48e5,alt:0}],s.t+i*1e5);line.push({...p,lon:near180(p.lon,line.at(-1).lon)})}
 const d=line.at(-1).lon-b[0].lon,tr=[...P,...b.map((p,i)=>({t:s.t+48e5+i*1000,lat:p.lat,lon:p.lon+d,alt:0}))];if(b[1])line.push(tr.at(-1));
 function ms(d=0){const c=r=>r[1]?{lat:(r[0].lat+r[1].lat)/2,lon:(r[0].lon+r[1].lon)/2}:r[0];return[['to',a,0,0],['ldg',b,d,1]].flatMap(([k,r,o,i])=>{const v=e[i],p=i?r[0]:c(r);return v?[{k,n:EV.find(z=>z[0]==k)[1],t:v.t,s:v.s,a:i,p:{lat:p.lat,lon:p.lon+o},seg:null}]:[]})}
 return{same,line,tracks:[tr],marks:ms(d)}}
// 空港ごとの集計。side は 0=出発 1=到着（ダイバート時は実際の到着地）、ev は sOff / sOn / ann / tmp（一時点灯）/ xo（Taxi Out）/ xi（Taxi In）
// v は離陸後または着陸前の分数。xo / xi は地上走行の分数で、a・b に始まりと終わりの記録を入れる。一時点灯は離着陸から60分以内だけを空港に結びつける
const NEAR=60;
function airport(c,side,ev,all,ptsOf){const o=[];for(const f of all){if(f.st=='cnl'||(side?arrOf(f):f.dep)!=c)continue;const P=ptsOf(f)||[],rw=eff(f,side?'ldg':'to')?.x||'',add=m=>{const v=side?m.be:m.af;if(v<0||ev=='tmp'&&!(v!=null&&v<=NEAR))return;o.push({...m,f,rw,v})};
  if(ev=='xo'||ev=='xi'){const v=stats(f)[ev],[a,b]=(side?['ldg','on']:['off','to']).map(k=>eff(f,k));if(v!=null&&v>=0&&v<1440)o.push({k:side?'ldg':'to',t:a.t,a,b,f,rw,v})}
  else if(ev=='tmp'){for(const l of f.log||[])if(logK(l)=='sOn'){const m=mark(f,P,'log',l.s,l.t,'m',side);if((m.af??Infinity)<=(m.be??Infinity)==!side)add({...m,b:'sOn'})}}
  else{const e=eff(f,ev);if(e)add(mark(f,P,ev,EV.find(x=>x[0]==ev)[1],e.t,e.s,side))}}
 return o.sort((a,b)=>b.t-a.t)}
const AL={JAL:'JL',ANA:'NH',APJ:'MM',JJP:'GK',SKY:'BC',ADO:'HD',SNJ:'6J',SFJ:'7G',TZP:'ZG',IBX:'FW',JTA:'NU',CAL:'CI',EVA:'BR',SJX:'JX',KAL:'KE',AAR:'OZ',CPA:'CX',SIA:'SQ',THA:'TG',HVN:'VN',UAL:'UA',DAL:'DL',AAL:'AA',ACA:'AC',BAW:'BA',AFR:'AF',DLH:'LH',KLM:'KL',FIN:'AY',UAE:'EK',QTR:'QR',QFA:'QF',CCA:'CA',CES:'MU',CSN:'CZ'};
// 全点の航跡。p は [t0からの秒, 緯度, 経度, 高度ft, 速度kt, 方位] の繰り返し。元データにない速度・方位は null
const okn=x=>Number.isFinite(x)?x:null,pack=(pts,cs)=>({v:1,t0:pts[0].t,cs:cs.slice(0,20),p:pts.flatMap(p=>[(p.t-pts[0].t)/1000,+p.lat.toFixed(5),+p.lon.toFixed(5),p.alt,okn(p.spd),okn(p.dir)])});
const unpack=k=>{const o=[];for(let i=0;i<k.p.length;i+=6){const[s,lat,lon,alt,spd,dir]=k.p.slice(i,i+6);o.push({t:k.t0+s*1000,lat,lon,alt,spd,dir})}return o};
const okTrack=k=>!!k&&k.v===1&&Number.isFinite(k.t0)&&typeof k.cs=='string'&&k.cs.length<=20&&Array.isArray(k.p)&&k.p.length>0&&k.p.length%6==0&&k.p.every((x,i)=>{const c=i%6;return Number.isFinite(x)?c==1?Math.abs(x)<=90:c==2?Math.abs(x)<=180:true:c>3&&x===null});
function analyze({pts,cs},name=''){
 pts=pts.filter(p=>[p.t,p.lat,p.lon,p.alt].every(Number.isFinite)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180).sort((a,b)=>a.t-b.t);
 if(pts.length<10)throw Error('航跡の点が少なすぎます。');
 const full=pack(pts,cs);
 pts.forEach((p,i)=>{const a=pts[i-1]||p,b=pts[i+1]||p;if(p.spd==null){const q=pts[i-1]||pts[i+1];p.spd=Math.round(km(p.lat,p.lon,q.lat,q.lon)/Math.max(1,Math.abs(p.t-q.t)/1000)*1943.8)}if(p.dir==null)p.dir=brg(a,b)});
 const imp={},n=pts.length,dep=near(pts[0]),arr=near(pts[n-1]),i=pts.findIndex(p=>p.alt>0&&p.spd>60);
 let j=-1;for(let k=n-1;k>=0;k--)if(pts[k].alt>0&&pts[k].spd>60){j=k;break}
 if(i>0){imp.to={t:pts[i].t,x:runway(dep,pts.slice(Math.max(0,i-3),i+2).filter(p=>p.spd>25))};
  const g=pts.slice(0,i),o=g.findIndex((p,k)=>p.spd>0&&p.spd<40&&(k||g.length>5));if(o>=0&&g[o].spd<10)imp.off={t:g[o].t,e:1};
  for(let k=Math.max(1,o+1);k<g.length;k++)if(g[k].spd>=4&&km(g[k-1].lat,g[k-1].lon,g[k].lat,g[k].lon)>.005&&ad(brg(g[k-1],g[k]),g[k].dir)<60){imp.taxi={t:g[k].t,e:1};break}}
 if(j>=0&&j<n-1){imp.ldg={t:pts[j+1].t,x:runway(arr,pts.slice(Math.max(0,j-3),j+2))};if(n-j>6&&pts[n-1].spd<8)imp.on={t:pts[n-1].t,e:1}}
 for(const k in imp)if(!imp[k].x)delete imp[k].x;
 let dist=0;const st=Math.ceil(n/320),tr=[];pts.forEach((p,k)=>{if(k)dist+=km(pts[k-1].lat,pts[k-1].lon,p.lat,p.lon);if(k%st===0||k===n-1)tr.push(+p.lat.toFixed(3),+p.lon.toFixed(3),Math.round(p.alt/100),Math.round((p.t-pts[0].t)/1000))});
 const fn=(name.match(/(?:^|[^A-Z0-9])([A-Z0-9]{2}\d{1,4})_[0-9a-f]{6,}/)||[])[1],al=cs.slice(0,3),no=fn||(AL[al]?AL[al]+cs.slice(3):cs);
 return{imp,dep,arr,no,cs,n,t0:pts[0].t,t1:pts[n-1].t,trk:{t0:pts[0].t,n,km:Math.round(dist),p:tr},full}}
const parse=(t,name)=>analyze(/^\s*(<\?xml|<kml)/i.test(t.replace(/^\uFEFF/,''))?kml(t):csv(t),name);
const text=f=>{const z=tz(f.dep),w=tz(f.arr),y=tz(arrOf(f)),L=[`${f.date.slice(2).replace(/-/g,'')} ${f.no}${f.op?` (op. ${f.op})`:''} ${f.dep}-${f.arr}`];if(f.st)L.push({div:'Diverted to '+arrOf(f),rtn:'Returned to '+f.dep,cnl:'Cancelled'}[f.st]);const r=[f.reg&&'REG '+f.reg,f.type&&'TYPE '+f.type,f.seat&&'SEAT '+f.seat].filter(Boolean);if(r.length)L.push(r.join(' / '));
 if(f.std!=null)L.push(`STD ${hm(f.std,z)} (${ofs(f.std,z)})`);if(f.sta!=null)L.push(`STA ${hm(f.sta,w)} (${ofs(f.sta,w)})`);let fr=0;
 for(const r of line(f)){if(r.l){const q=logTz(f,r.l.t);L.push(`  ${hm(r.l.t,q)}${q==z?'':` (${ofs(r.l.t,q)})`} ${r.l.s||'メモ'}`);continue}const[k,nn,,a,x]=r.e,e=eff(f,k),n=k=='sOn'&&sim(f)?'Seat Belt Sign On / Landing Announcement':nn;if(k=='ann'&&sim(f))continue;if(!e){if(k!='brd'&&f.st!='cnl')L.push(n+' —');continue}if(e.s=='f')fr=1;L.push(n+' '+hm(e.t,a?y:z)+(a?` (${ofs(e.t,y)})`:'')+(e.x?` ${x}${x=='RWY'?' ':''}${e.x}`:'')+(e.s=='f'?' *':''))}
 if(f.why)L.push('Delay: '+f.why);if(f.note)L.push(f.note);if(fr)L.push('* Flightradar24');return L.join('\n')};
// 離陸前にメモ帳へ写しておくひな形
const tmpl=f=>{const z=tz(f.dep),y=tz(arrOf(f));return[`${f.date.slice(2).replace(/-/g,'')} ${f.no} ${f.dep}-${f.arr}`,'REG '+(f.reg||''),f.std!=null?'STD '+hm(f.std,z):'STD ',f.sta!=null?'STA '+hm(f.sta,tz(f.arr)):'STA ',...EV.map(([k,n,,a,x])=>{const e=f.man?.[k];return n+' '+(e?.t!=null?hm(e.t,a?y:z):'')+(x?` ${x}${e?.x?' '+e.x:''}`:'')}),'Delay: '+(f.why||'')].join('\n')};
// メモ帳のテキストを読む。昔の書き方（Pushback、DEP、Signs Off など）も受け付ける
const PAT=[['brd',/^boarding/i],['door',/^doors? close/i],['off',/^(off-?\s?block|push\s?back)/i],['taxi',/^taxi(?!\s*(out|in))/i],['to',/^(take\s?-?off|dep\b)/i],['sOff',/^(seat\s?belt )?signs? off/i],['sOn',/^(seat\s?belt )?signs? on/i],['ann',/(landing announcement|prepare for landing|remain seated)/i],['ldg',/^(landing(?!\s*ann)|ldg\b)/i],['on',/^(on-?\s?block|spot in)/i],['open',/^doors? open/i]];
function memo(txt,f0){const h={},raw={},x={},skip=[],lg=[],un=[];let why='',arr=false;const TM=/(?:^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?!\d)|(?:^|[^\d:])([01]\d|2[0-3])([0-5]\d)(?!\d)/;
 for(let l of txt.normalize('NFKC').split(/\r?\n/)){l=l.trim();if(!l)continue;let m;
  if(m=l.match(/^(\d\d)(\d\d)(\d\d)\s+([A-Z0-9]{2}\s?\d{1,4}[A-Z]?)(?:\s*\(op\.\s*(\w+)\))?\s+([A-Z]{3})\s*[-–→]\s*([A-Z]{3})$/i)){Object.assign(h,{date:`20${m[1]}-${m[2]}-${m[3]}`,no:m[4].replace(/\s/g,'').toUpperCase(),dep:m[6].toUpperCase(),arr:m[7].toUpperCase()});if(m[5])h.op=m[5].toUpperCase();continue}
  if(m=l.match(/^(STD|STA)\b(.*)$/i)){const t=m[2].match(TM);if(t)h[m[1].toLowerCase()]=p2(t[1]||t[3])+':'+(t[2]||t[4]);continue}
  if(/^(REG|TYPE|SEAT(?!\s*belt))\b/i.test(l)){for(const q of l.split(/\s+\/\s+/))if(m=q.match(/^(REG|TYPE|SEAT)\s+(.+)$/i))h[m[1].toLowerCase()]=m[2].trim();continue}
  if(/^[A-Z]{1,2}-?[A-Z0-9]{3,5}$/.test(l)&&/\d|-/.test(l)){h.reg=l;continue}
  if(m=l.match(/^delay\s*:?\s*(.*)$/i)){why=m[1]||why;continue}
  if(m=l.match(/^((?:[01]?\d|2[0-3]):[0-5]\d|(?:[01]\d|2[0-3])[0-5]\d)(?!\d)\s*(\((?:UTC)?[+-][\d:]+\))?\s*(.+)$/)){lg.push({c:m[1].replace(':','').padStart(4,'0'),s:m[3],a:arr||!!m[2]});continue}
  if(/^\* Flightradar24$/.test(l))continue;
  const ks=PAT.filter(p=>l.split(/\s+\/\s+/).some(q=>p[1].test(q))).map(p=>p[0]);if(!ks.length){un.push(l);continue}
  if(/\*\s*$/.test(l))continue;
  const t=l.match(TM);if(!t){if(/[—–-]\s*$/.test(l))skip.push(...ks);else if(l.replace(/spot|rwy/ig,'').length>34)un.push(l);continue}
  const c=p2(t[1]||t[3])+(t[2]||t[4]),rest=l.slice(t.index+t[0].length);for(const k of ks){raw[k]=c;if(EV.find(e=>e[0]==k)[3])arr=true}
  if(m=rest.match(/\b(?:RWY|spot|stand)\s*([A-Z0-9]+)/i))x[ks[0]]=m[1].toUpperCase();if(m=rest.match(/due to ([^)]+)/i))why=m[1].trim()}
 const b={...f0};for(const k in h)if(!['std','sta'].includes(k)&&(b[k]==null||b[k]===''))b[k]=h[k];
 if(!b.date||!b.dep||!b.arr)throw Error('1行目に「260401 XX5678 HND-CTS」の形で、日付・便名・区間を入れてください。');
 const iso0=f0?.date||b.date;if(Number.isNaN(Date.parse(iso0)))throw Error('日付を読み取れませんでした。');
 const[s1,s2]=sched(iso0,h.std,h.sta,b.dep,b.arr),std=f0?.std??s1;let sta=f0?.sta??s2;if(f0?.std!=null&&!h.std&&h.sta)sta=f0.sta??sched(iso0,iso(std,tz(b.dep)).slice(11),h.sta,b.dep,b.arr)[1];
 const za=tz(b.dep),zb=tz(arrOf(b)),res=(c,z,r)=>{for(let n=-1;n<4;n++){const t=utc(shift(iso0,n)+'T'+c.slice(0,2)+':'+c.slice(2),z);if(t>=r)return t}};
 const ev={};let ref=std!=null?std-3*36e5:utc(iso0+'T00:00',za);const r0=ref;for(const[k,,,a]of EV)if(raw[k]){const t=res(raw[k],a?zb:za,ref);if(t==null)continue;ev[k]={t};if(x[k])ev[k].x=x[k];ref=t-5*M}
 const log=lg.map(q=>({t:res(q.c,q.a?zb:za,r0),s:q.s})).filter(q=>q.t!=null);
 return{h:{...h,std:s1,sta},base:b,ev,log,skip:skip.filter(k=>!raw[k]),why,un}}
return{M,EV,setAP,ap,tz,iso,hm,utc,ofs,sched,eff,mn,dur,clock,stats,gc,ST,arrOf,logTz,sim,line,tmpl,memo,at,same,agg,past,est,parse,unpack,okTrack,GAP,near180,locate,points,marks,logK,TYPES,plane,lookup,route,mid,airport,NEAR,airports:()=>Object.values(AP),text,p2}})();
if(typeof module!='undefined')module.exports=Core;
