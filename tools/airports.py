# 空港データ（src/airports.json）を作り直す。ネット接続が必要。
#   uv run --no-project python tools/airports.py
# 出典: OurAirports（パブリックドメイン）、mwgg/Airports（MIT、タイムゾーン）
import csv,json,os,urllib.request
os.makedirs('tools/.cache',exist_ok=True)
for n,u in(('airports.csv','https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv'),('runways.csv','https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/runways.csv'),('tz.json','https://raw.githubusercontent.com/mwgg/Airports/master/airports.json')):
    if not os.path.exists('tools/.cache/'+n):urllib.request.urlretrieve(u,'tools/.cache/'+n)
tz=json.load(open('tools/.cache/tz.json',encoding='utf-8'))
fix=dict(WSI='Australia/Sydney',HET='Asia/Shanghai',BCU='Africa/Lagos',LUN='Africa/Lusaka',NKC='Africa/Nouakchott',HMB='Africa/Cairo',JUB='Africa/Juba',KRT='Africa/Khartoum',NMI='Asia/Kolkata',DXN='Asia/Kolkata',DSY='Asia/Phnom_Penh',KTI='Asia/Phnom_Penh',DJT='America/New_York',XPL='America/Tegucigalpa',PHH='Asia/Kathmandu',DQM='Asia/Muscat',RSI='Asia/Riyadh',ZCO='America/Santiago',LIM='America/Lima',BSZ='Asia/Bishkek',OSS='Asia/Bishkek',NCU='Asia/Samarkand',UGC='Asia/Samarkand',BHK='Asia/Samarkand',SKD='Asia/Samarkand',TAS='Asia/Tashkent',VTZ='Asia/Kolkata',PDG='Asia/Jakarta',MCY='Australia/Brisbane')
rw={}
for r in csv.DictReader(open('tools/.cache/runways.csv',encoding='utf-8')):
    if r['closed']=='1': continue
    try: e=[r['le_ident'],*(round(float(r[k]),5) for k in('le_latitude_deg','le_longitude_deg')),r['he_ident'],*(round(float(r[k]),5) for k in('he_latitude_deg','he_longitude_deg'))]
    except ValueError: continue
    rw.setdefault(r['airport_ident'],[]).append(e)
out=[]
for a in csv.DictReader(open('tools/.cache/airports.csv',encoding='utf-8')):
    if not a['iata_code'] or a['scheduled_service']!='yes': continue
    if not(a['type']=='large_airport' or a['iso_country'] in('JP','TW','KR','HK','MO')): continue
    t=tz.get(a['ident'],{}).get('tz') or fix.get(a['iata_code'])
    if not t: print('no tz',a['ident'],a['iata_code'],a['name']); continue
    out.append([a['iata_code'],a['ident'],t,round(float(a['latitude_deg']),4),round(float(a['longitude_deg']),4),rw.get(a['ident'],[])])
out.sort()
open('src/airports.json','w',encoding='utf-8',newline='\n').write('[\n'+',\n'.join(json.dumps(o,separators=(',',':')) for o in out)+'\n]')
print(len(out),'airports')
