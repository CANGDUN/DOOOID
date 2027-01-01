# 空港データ（src/airports.json）を作り直す。ネット接続が必要。
#   uv run --no-project python tools/airports.py
# 出典: OurAirports（パブリックドメイン）、mwgg/Airports（MIT、タイムゾーン）
import csv,json,os,re,sys,urllib.request
sys.stdout.reconfigure(encoding='utf-8')
os.makedirs('tools/.cache',exist_ok=True)
for n,u in(('airports.csv','https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv'),('runways.csv','https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/runways.csv'),('tz.json','https://raw.githubusercontent.com/mwgg/Airports/master/airports.json')):
    if not os.path.exists('tools/.cache/'+n):urllib.request.urlretrieve(u,'tools/.cache/'+n)
tz=json.load(open('tools/.cache/tz.json',encoding='utf-8'))
# 元データの誤りや抜けは airport-overrides.json で空港ごとに補正する（書き方は README）
fix=json.load(open('tools/airport-overrides.json',encoding='utf-8'))
# 入力候補に出す名前。日本語名（airport-names.json）と、元データの英語名を短くしたもの
ja=json.load(open('tools/airport-names.json',encoding='utf-8'))
def english(a):
    n=re.sub(r'\s*\b(International|Airport)\b','',a['name'].split(' / ')[0]).strip();m=re.split(r'\s*[(,/]',a['municipality'])[0].strip()
    return n if not m or m.lower() in n.lower() else n+' ('+m+')'
rw={}
for r in csv.DictReader(open('tools/.cache/runways.csv',encoding='utf-8')):
    if r['closed']=='1': continue
    try: e=[r['le_ident'],*(round(float(r[k]),5) for k in('le_latitude_deg','le_longitude_deg')),r['he_ident'],*(round(float(r[k]),5) for k in('he_latitude_deg','he_longitude_deg'))]
    except ValueError: continue
    rw.setdefault(r['airport_ident'],[]).append(e)
out=[];done=set()
for a in csv.DictReader(open('tools/.cache/airports.csv',encoding='utf-8')):
    if not a['iata_code'] or a['scheduled_service']!='yes': continue
    if not(a['type']=='large_airport' or a['iso_country'] in('JP','TW','KR','HK','MO')): continue
    o=fix.get(a['iata_code'],{});done.add(a['iata_code'])
    t=o.get('tz') or tz.get(a['ident'],{}).get('tz')
    runways=rw.get(a['ident'],[]);names={n for e in runways for n in(e[0],e[3])}
    for old,new in o.get('rw',{}).items():
        if old not in names: print('補正が不要かもしれません',a['iata_code'],'滑走路',old,'が元データにない')
        for e in runways:
            for i in(0,3):
                if e[i]==old: e[i]=new
    if not t: print('no tz',a['ident'],a['iata_code'],a['name']); continue
    out.append([a['iata_code'],a['ident'],t,round(float(a['latitude_deg']),4),round(float(a['longitude_deg']),4),runways,ja.get(a['iata_code'],''),english(a)])
out.sort()
open('src/airports.json','w',encoding='utf-8',newline='\n').write('[\n'+',\n'.join(json.dumps(o,separators=(',',':'),ensure_ascii=False) for o in out)+'\n]')
for c in sorted(set(fix)-done): print('補正の対象が見つかりません',c)
for c in sorted(set(ja)-{o[0] for o in out}): print('名前の対象が見つかりません',c)
for a in out:
    if a[2]=='Asia/Tokyo' and not a[6]: print('日本語名がありません',a[0],a[7])
print(len(out),'airports')
