"""空港データ（src/airports.json）を作り直す。ネット接続が必要。

uv run --no-project python tools/airports.py

出典: OurAirports（パブリックドメイン）、mwgg/Airports（MIT、タイムゾーン）
"""

import csv
import json
import re
import sys
import unicodedata
import urllib.request
from pathlib import Path

CACHE = Path("tools/.cache")
OVERRIDES = Path("tools/airport-overrides.json")
OUTPUT = Path("src/airports.json")

OURAIRPORTS = "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main"
SOURCES = {
    "airports.csv": f"{OURAIRPORTS}/airports.csv",
    "runways.csv": f"{OURAIRPORTS}/runways.csv",
    "tz.json": "https://raw.githubusercontent.com/mwgg/Airports/master/airports.json",
}

# 大きな空港のほかに、定期便のある空港をすべて入れる国・地域
FULL_COVERAGE_COUNTRIES = {"JP", "TW", "KR", "HK", "MO"}

# 出力する滑走路 [名前, 緯度, 経度, 反対側の名前, 緯度, 経度] の、名前の位置
RUNWAY_NAME_INDEXES = (0, 3)


def download_sources():
    CACHE.mkdir(parents=True, exist_ok=True)
    for name, url in SOURCES.items():
        if not (CACHE / name).exists():
            urllib.request.urlretrieve(url, CACHE / name)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def read_csv(name):
    with open(CACHE / name, encoding="utf-8") as file:
        yield from csv.DictReader(file)


def strip_accents(text):
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).lower()


def place_name(airport, city=None):
    """入力候補に出す地名。「都市(空港名)」の形で、空港名が都市名と同じなら都市だけ"""
    city = city or re.split(r"\s*[(,/]", airport["municipality"])[0].strip()
    name = airport["name"].split(" / ")[0]
    name = re.sub(r"\s*\([^)]*\)|\s*\b(International|Airport)\b", "", name).strip()
    if not city:
        return name
    if re.match(re.escape(strip_accents(city)) + r"\b", strip_accents(name)):
        name = name[len(city) :]
    name = name.strip(' -–/,"')
    return f"{city}({name})" if name else city


def runway_end(row, side):
    """滑走路の片側の [名前, 緯度, 経度]。side は le か he。位置がなければ ValueError"""
    position = [round(float(row[f"{side}_{axis}_deg"]), 5) for axis in ("latitude", "longitude")]
    return [row[f"{side}_ident"], *position]


def load_runways():
    """使われている滑走路。{ICAOコード: [滑走路, ...]}"""
    runways = {}
    for row in read_csv("runways.csv"):
        if row["closed"] == "1":
            continue
        try:
            runway = runway_end(row, "le") + runway_end(row, "he")
        except ValueError:
            continue
        runways.setdefault(row["airport_ident"], []).append(runway)
    return runways


def rename_runways(code, runways, renames):
    """滑走路名を補正する。元データが直って不要になった補正は知らせる"""
    names = {runway[i] for runway in runways for i in RUNWAY_NAME_INDEXES}
    for old, new in renames.items():
        if old not in names:
            print("補正が不要かもしれません", code, "滑走路", old, "が元データにない")
        for runway in runways:
            for i in RUNWAY_NAME_INDEXES:
                if runway[i] == old:
                    runway[i] = new


def is_included(airport):
    if not airport["iata_code"] or airport["scheduled_service"] != "yes":
        return False
    return airport["type"] == "large_airport" or airport["iso_country"] in FULL_COVERAGE_COUNTRIES


def build_rows(overrides):
    """airports.json の行 [IATA, ICAO, タイムゾーン, 緯度, 経度, 滑走路[], 地名]"""
    time_zones = read_json(CACHE / "tz.json")
    runways_by_airport = load_runways()
    rows = []
    unused_overrides = set(overrides)
    for airport in filter(is_included, read_csv("airports.csv")):
        iata, icao = airport["iata_code"], airport["ident"]
        override = overrides.get(iata, {})
        unused_overrides.discard(iata)

        runways = runways_by_airport.get(icao, [])
        rename_runways(iata, runways, override.get("rw", {}))

        time_zone = override.get("tz") or time_zones.get(icao, {}).get("tz")
        if not time_zone:
            print("タイムゾーンが分かりません", icao, iata, airport["name"])
            continue
        latitude = round(float(airport["latitude_deg"]), 4)
        longitude = round(float(airport["longitude_deg"]), 4)
        name = place_name(airport, override.get("city"))
        rows.append([iata, icao, time_zone, latitude, longitude, runways, name])

    for code in sorted(unused_overrides):
        print("補正の対象が見つかりません", code)
    return sorted(rows)


def write_rows(rows):
    """差分を読みやすいよう、1空港を1行にする"""
    lines = [json.dumps(row, separators=(",", ":"), ensure_ascii=False) for row in rows]
    OUTPUT.write_text("[\n" + ",\n".join(lines) + "\n]", encoding="utf-8", newline="\n")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    download_sources()
    rows = build_rows(read_json(OVERRIDES))
    write_rows(rows)
    print(len(rows), "空港を書き出しました")


if __name__ == "__main__":
    main()
