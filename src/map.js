// 便ごとの地図（MapLibre）。本体は地図を出すときだけ読み込む。still は概要用の動かない地図
// 外部との通信は背景地図（OpenFreeMap）の取得だけ。届かないときは背景なしで航跡とイベントを出す
const FMap=(()=>{
const BASE='https://tiles.openfreemap.org/styles/';
// 概要の小さな地図では出典がアイコンを隠すので、地図の下に文字で出す（表示はライセンス上必要）
const CREDIT='背景地図：OpenFreeMap © OpenMapTiles、Data from OpenStreetMap';
const PAD={top:44,right:72,bottom:64,left:44};
let lib=null,map=null,host=null,cfg=null,pins=[],gen=0;
const load=()=>lib||=Promise.all([['link',{rel:'stylesheet',href:'maplibre-gl.css'}],['script',{src:'maplibre-gl.js'}]].map(([t,o])=>new Promise((ok,ng)=>{const e=Object.assign(document.createElement(t),o);e.onload=ok;e.onerror=()=>{e.remove();ng(Error(t))};document.head.append(e)}))).catch(e=>{lib=null;throw e});
const isDark=()=>{const c=getComputedStyle(document.documentElement).colorScheme;return c=='dark'||c!='light'&&matchMedia('(prefers-color-scheme:dark)').matches};
const ln=(c,p={})=>({type:'Feature',properties:p,geometry:{type:'LineString',coordinates:c}}),fc=features=>({type:'geojson',tolerance:.1,data:{type:'FeatureCollection',features}}),xy=p=>[p.lon,p.lat];
// 点の間隔が空いた区間は g=1 として破線にする
function segs(pts){const o=[];let run=[xy(pts[0])];for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];if(b.t-a.t>Core.GAP){if(run.length>1)o.push(ln(run));const g=[];for(let k=0;k<=48;k++){const q=xy(Core.locate([a,b],a.t+(b.t-a.t)*k/48));if(k)q[0]=Core.near180(q[0],g[k-1][0]);g.push(q)}o.push(ln(g,{g:1}));run=[xy(b)]}else run.push(xy(b))}if(run.length>1)o.push(ln(run));return o}
const trks=()=>fc(cfg.tracks.flatMap(segs));
// 空港からの距離の目安（空港ごとの地図だけ）
const ringAt=([x,y],km,d)=>[x+km/111.2*Math.sin(d*Math.PI/180)/Math.cos(y*Math.PI/180),y+km/111.2*Math.cos(d*Math.PI/180)],RING=[50,100,200];
const rings=()=>fc(cfg.hub?RING.map(r=>ln(Array.from({length:73},(_,i)=>ringAt(cfg.hub,r,i*5)))):[]);
const spans=()=>fc(cfg.marks.filter(m=>m.seg).map(m=>ln(m.seg.map(xy))));
function style(base){const d=isDark(),s=base||{version:8,sources:{},layers:[{id:'bg',type:'background',paint:{'background-color':d?'#161615':'#f3f3ee'}}]},ink=d?'#e6e6e0':'#111';
 for(const l of s.layers){const t=l.layout?.['text-field'];if(t&&/name[:_](latin|en)/.test(JSON.stringify(t)))l.layout['text-field']=['coalesce',['get','name:ja'],['get','name:latin'],['get','name']]}
 const L=(id,source,paint,x={})=>({id,source,type:'line',layout:{'line-cap':'round','line-join':'round'},paint,...x});
 return{...s,sources:{...s.sources,rw:fc(cfg.rw.map(r=>ln(r))),ring:rings(),trk:trks(),span:spans()},layers:[...s.layers,
  L('rw','rw',{'line-color':ink,'line-width':['interpolate',['linear'],['zoom'],8,1,14,8]}),
  L('ring','ring',{'line-color':ink,'line-width':1,'line-opacity':.35}),
  L('trk0','trk',{'line-color':'#111','line-width':cfg.hub?0:5},{filter:['!',['has','g']]}),
  L('trk1','trk',cfg.hub?{'line-color':ink,'line-width':1.5,'line-opacity':.45}:{'line-color':'#ffd200','line-width':2.5},{filter:['!',['has','g']]}),
  L('trkg','trk',{'line-color':ink,'line-width':2,'line-dasharray':[1,3]},{filter:['has','g']}),
  L('span','span',{'line-color':d?'#ff7a75':'#c4161c','line-width':cfg.hub?5:7})]}}
async function base(){const g=++gen,d=isDark();let s=null;
 if(!window.claude)try{const r=await fetch(BASE+(d?'dark':'positron'),{signal:AbortSignal.timeout(8000)});if(r.ok)s=await r.json()}catch{}
 if(g!=gen||!map)return;map.setStyle(style(s),{diff:false});cfg.note(s?cfg.still?CREDIT:'':window.claude?'この画面では背景地図を表示できません。航跡とイベントだけを表示しています。':'背景地図を読み込めません。航跡とイベントだけを表示しています。')}
function pin(){for(const p of pins)p.remove();pins=cfg.marks.flatMap((m,i)=>{if(!m.p)return[];const b=document.createElement('button');b.type='button';b.className=cfg.hub?'mk dot':'mk';b.dataset.a='mk';b.dataset.i=i;b.setAttribute('aria-label',m.n);b.title=m.n;const s=document.createElement('span');if(!cfg.hub)s.innerHTML=cfg.icon(m);b.append(s);return[new maplibregl.Marker({element:b}).setLngLat(xy(m.p)).addTo(map)]});
 if(cfg.hub)for(const r of RING){const e=document.createElement('span');e.className='rl';e.textContent=r+' km';pins.push(new maplibregl.Marker({element:e}).setLngLat(ringAt(cfg.hub,r,cfg.lab)).addTo(map))}}
// el に地図を出す。同じ便（key）なら作り直さず、つなぎ直すだけ
async function on(el,c){if(map&&cfg.key==c.key){const b=JSON.stringify(cfg.box);cfg=c;el.replaceChildren(host);map.resize();map.getSource('trk')?.setData(trks().data);map.getSource('span')?.setData(spans().data);pin();if(c.box&&b!=JSON.stringify(c.box))map.fitBounds(c.box,{padding:PAD,animate:false});return}
 off();const g=gen;cfg=c;await load();if(g!=gen||cfg!==c||!el.isConnected)return;
 const A=c.tracks.flat(),lo=A.map(p=>p.lon),la=A.map(p=>p.lat),box=c.box||[[Math.min(...lo),Math.min(...la)],[Math.max(...lo),Math.max(...la)]];host=document.createElement('div');host.className='mh';el.replaceChildren(host);
 map=new maplibregl.Map({container:host,style:style(null),bounds:box,interactive:!c.still,fitBoundsOptions:{padding:c.still?34:PAD,maxZoom:11},attributionControl:c.still?false:{compact:true},dragRotate:false,pitchWithRotate:false,touchPitch:false,maxPitch:0,
  locale:{'NavigationControl.ZoomIn':'拡大','NavigationControl.ZoomOut':'縮小','AttributionControl.ToggleAttribution':'地図の出典','Map.Title':'地図'}});
 if(!c.still){map.touchZoomRotate.disableRotation();map.addControl(new maplibregl.NavigationControl({showCompass:false}))}
 map.on('error',e=>{if(e.sourceId=='openmaptiles')cfg?.note('背景地図の一部を読み込めません。')});pin();base()}
function off(){gen++;if(map)map.remove();map=host=cfg=null;pins=[]}
const focus=i=>{const p=cfg?.marks[i]?.p;if(map&&p)map.easeTo({center:xy(p),zoom:Math.max(map.getZoom(),cfg.zoom||8)})};
const theme=()=>{if(map){map.setStyle(style(null),{diff:false});base()}};
new MutationObserver(theme).observe(document.documentElement,{attributes:true,attributeFilter:['data-mode','data-theme']});matchMedia('(prefers-color-scheme:dark)').addEventListener?.('change',theme);
return{on,off,focus}})();
