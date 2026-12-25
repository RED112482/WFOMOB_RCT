"""Fetch MOB NWPS GRIB2, sample nine provisional offshore sites, publish JSON.
No synthetic filling. Direction uses GRIB primary wave direction; nautical convention
is an experimental assumption to be checked against NWPS displays.
"""
import datetime as dt
import json, pathlib, re, tempfile, time, subprocess
from urllib.parse import urljoin
import requests
import numpy as np
from scipy.spatial import cKDTree
import eccodes as ec

ROOTS = ["https://nomads.ncep.noaa.gov/pub/data/nccf/com/nwps/prod/",
         "https://ftpprd.ncep.noaa.gov/pub/data/nccf/com/nwps/prod/"]
SITES = [
 ("Dauphin Island",30.225,-88.21),("Fort Morgan",30.213,-87.97),
 ("Gulf Shores",30.235,-87.69),("Orange Beach",30.25,-87.56),
 ("Perdido Key",30.27,-87.43),("Pensacola Beach",30.31,-87.14),
 ("Navarre",30.345,-86.86),("Okaloosa Island",30.369,-86.60),
 ("Destin",30.36,-86.45)]
FIELDS={(10,0,3):"hs",(10,0,10):"dir",(10,0,11):"period"}
session=requests.Session()
session.headers["User-Agent"]="RCT-MOB research / GitHub RED112482/WFOMOB_RCT"
def links(url):
    try:
        r=session.get(url,timeout=15); r.raise_for_status()
        return re.findall(r'href=["\']([^"\']+)["\']',r.text,re.I)
    except requests.RequestException as exc:
        print(url,exc); return []
def discover():
    found=[]
    today=dt.datetime.now(dt.timezone.utc).date()
    for root in ROOTS:
        # Official hierarchy: sr.YYYYMMDD/mob/HH/CGn/.
        for offset in range(3):
            date=(today-dt.timedelta(days=offset)).strftime("%Y%m%d")
            base=urljoin(root,f"sr.{date}/mob/")
            cycles=sorted({h.rstrip("/").split("/")[-1] for h in links(base)
                           if re.fullmatch(r"\d{2}",h.rstrip("/").split("/")[-1])},reverse=True)
            print("Discovery",base,"cycles:",cycles,flush=True)
            for cycle in cycles:
                for grid in range(1,6):
                    folder=urljoin(base,f"{cycle}/CG{grid}/")
                    for href in links(folder):
                        name=href.rstrip("/").split("/")[-1]
                        if re.fullmatch(r"nwps\.t\d{2}z\.cg[1-5]\.mob\.grib2",name,re.I):
                            found.append(urljoin(folder,href))
                    if not found and grid==1:
                        print("No CG1 file listed at",folder,flush=True)
                if found: return sorted(set(found))
    return found
def read_file(url,rows):
    print("Decoding",url,flush=True)
    with tempfile.TemporaryFile() as fp:
        with session.get(url,stream=True,timeout=(20,120)) as response:
            response.raise_for_status()
            for chunk in response.iter_content(1024*1024):
                fp.write(chunk)
        fp.seek(0)
        if fp.read(4)!=b"GRIB": raise ValueError("Not GRIB")
        fp.seek(0)
        grid_cache={}
        while True:
            gid=ec.codes_grib_new_from_file(fp)
            if gid is None: break
            try:
                code=tuple(ec.codes_get(gid,k) for k in ("discipline","parameterCategory","parameterNumber"))
                name=str(ec.codes_get(gid,"name")).lower()
                field=FIELDS.get(code)
                if "rip current" in name and "probab" in name: field="native"
                if field is None: continue
                units=str(ec.codes_get(gid,"units")).lower()
                if field=="native" and units not in ("%","percent","proportion","1","(0 - 1)"): continue
                if field=="hs" and units!="m": continue
                if field=="period" and units!="s": continue
                if field=="dir" and "degree" not in units: continue
                date=str(ec.codes_get(gid,"validityDate"))
                hour=int(ec.codes_get(gid,"validityTime"))
                valid=dt.datetime.strptime(date+f"{hour:04d}","%Y%m%d%H%M").replace(tzinfo=dt.timezone.utc).isoformat()
                run=str(ec.codes_get(gid,"dataDate"))+f"{int(ec.codes_get(gid,'dataTime')):04d}"
                vals=ec.codes_get_values(gid)
                key=ec.codes_get(gid,"md5Section3")
                if key not in grid_cache:
                    lat=ec.codes_get_array(gid,"latitudes"); lon=(ec.codes_get_array(gid,"longitudes")+180)%360-180
                    xy=np.column_stack([lat,lon*np.cos(np.deg2rad(30.3))])
                    grid_cache[key]=cKDTree(xy)
                tree=grid_cache[key]
                for i,(_,lat,lon) in enumerate(SITES):
                    distances,ids=tree.query([lat,lon*np.cos(np.deg2rad(30.3))],k=min(24,len(vals)))
                    for d,idx in zip(np.atleast_1d(distances),np.atleast_1d(ids)):
                        value=float(vals[idx]); km=float(d)*111.195
                        if km>5 or not np.isfinite(value) or abs(value)>1e8: continue
                        if field=="hs" and not 0<=value<=30: continue
                        if field=="dir" and not 0<=value<=360: continue
                        if field=="period" and not 0<value<=40: continue
                        if field=="native":
                            if units in ("proportion","1","(0 - 1)"): value*=100
                            if not 0<=value<=100: continue
                        entry=rows[i].setdefault(valid,{})
                        old=entry.get(field)
                        if old is None or km<old["km"]:
                            entry[field]={"v":round(value,4),"km":round(km,3),"run":run,"file":url.split("/")[-1]}
                        break
            finally:
                ec.codes_release(gid)
def main():
    urls=discover()
    if not urls: raise RuntimeError("No MOB NWPS files discovered")
    # All files from the newest discovered cycle; avoid mixing cycles.
    tag=lambda u:(re.search(r'\.(\d{8})/',u).group(1),re.search(r'\.t(\d{2})z',u).group(1))
    cycle=tag(urls[0]); urls=[u for u in urls if tag(u)==cycle]
    rows=[{} for _ in SITES]
    for url in urls:
        try: read_file(url,rows)
        except Exception as exc: print("Decode failure:",url,repr(exc))
        time.sleep(2)
    count=sum("dir" in v for row in rows for v in row.values())
    if not count: raise RuntimeError("No valid NWPS direction samples; preserving previous snapshot")
    out={"schema":1,"generated":dt.datetime.now(dt.timezone.utc).isoformat(),"cycle":cycle,
         "directionConvention":"from_assumed_pending_QC","sampling":"nearest valid provisional offshore grid point within 5 km; not verified 5 m contour",
         "sites":[{"name":s[0],"lat":s[1],"lon":s[2],"values":row} for s,row in zip(SITES,rows)]}
    p=pathlib.Path("data/nwps-mob.json"); p.parent.mkdir(exist_ok=True)
    tmp=p.with_suffix(".tmp"); tmp.write_text(json.dumps(out,separators=(",",":"),allow_nan=False)); tmp.replace(p)
    print("Published direction samples:",count)
if __name__=="__main__": main()
,x)]
        for directory in sorted(set(dirs),reverse=True)[:3]:
            if not directory.endswith("/"): directory+="/"
            queue=[(directory,0)]
            while queue:
                url,depth=queue.pop(0)
                for href in links(url):
                    name=href.rstrip("/").split("/")[-1]
                    if re.fullmatch(r'nwps\.t\d{2}z\.cg[1-5]\.mob\.grib2',name):
                        found.append(urljoin(url,href))
                    elif depth<2 and re.fullmatch(r'(?:\d{2}|mob|grib2|grib|sr)',name):
                        nxt=urljoin(url,href.rstrip("/")+"/")
                        if nxt.startswith(directory): queue.append((nxt,depth+1))
        if found: break
    def key(url):
        date=re.search(r'\.(\d{8})/',url)
        cycle=re.search(r'\.t(\d{2})z',url)
        return (date.group(1) if date else "",cycle.group(1) if cycle else "")
    return sorted(set(found),key=key,reverse=True)
def read_file(url,rows):
    print("Decoding",url,flush=True)
    with tempfile.TemporaryFile() as fp:
        with session.get(url,stream=True,timeout=(20,120)) as response:
            response.raise_for_status()
            for chunk in response.iter_content(1024*1024):
                fp.write(chunk)
        fp.seek(0)
        if fp.read(4)!=b"GRIB": raise ValueError("Not GRIB")
        fp.seek(0)
        grid_cache={}
        while True:
            gid=ec.codes_grib_new_from_file(fp)
            if gid is None: break
            try:
                code=tuple(ec.codes_get(gid,k) for k in ("discipline","parameterCategory","parameterNumber"))
                name=str(ec.codes_get(gid,"name")).lower()
                field=FIELDS.get(code)
                if "rip current" in name and "probab" in name: field="native"
                if field is None: continue
                units=str(ec.codes_get(gid,"units")).lower()
                if field=="native" and units not in ("%","percent","proportion","1","(0 - 1)"): continue
                if field=="hs" and units!="m": continue
                if field=="period" and units!="s": continue
                if field=="dir" and "degree" not in units: continue
                date=str(ec.codes_get(gid,"validityDate"))
                hour=int(ec.codes_get(gid,"validityTime"))
                valid=dt.datetime.strptime(date+f"{hour:04d}","%Y%m%d%H%M").replace(tzinfo=dt.timezone.utc).isoformat()
                run=str(ec.codes_get(gid,"dataDate"))+f"{int(ec.codes_get(gid,'dataTime')):04d}"
                vals=ec.codes_get_values(gid)
                key=ec.codes_get(gid,"md5Section3")
                if key not in grid_cache:
                    lat=ec.codes_get_array(gid,"latitudes"); lon=(ec.codes_get_array(gid,"longitudes")+180)%360-180
                    xy=np.column_stack([lat,lon*np.cos(np.deg2rad(30.3))])
                    grid_cache[key]=cKDTree(xy)
                tree=grid_cache[key]
                for i,(_,lat,lon) in enumerate(SITES):
                    distances,ids=tree.query([lat,lon*np.cos(np.deg2rad(30.3))],k=min(24,len(vals)))
                    for d,idx in zip(np.atleast_1d(distances),np.atleast_1d(ids)):
                        value=float(vals[idx]); km=float(d)*111.195
                        if km>5 or not np.isfinite(value) or abs(value)>1e8: continue
                        if field=="hs" and not 0<=value<=30: continue
                        if field=="dir" and not 0<=value<=360: continue
                        if field=="period" and not 0<value<=40: continue
                        if field=="native":
                            if units in ("proportion","1","(0 - 1)"): value*=100
                            if not 0<=value<=100: continue
                        entry=rows[i].setdefault(valid,{})
                        old=entry.get(field)
                        if old is None or km<old["km"]:
                            entry[field]={"v":round(value,4),"km":round(km,3),"run":run,"file":url.split("/")[-1]}
                        break
            finally:
                ec.codes_release(gid)
def main():
    urls=discover()
    if not urls: raise RuntimeError("No MOB NWPS files discovered")
    # All files from the newest discovered cycle; avoid mixing cycles.
    tag=lambda u:(re.search(r'\.(\d{8})/',u).group(1),re.search(r'\.t(\d{2})z',u).group(1))
    cycle=tag(urls[0]); urls=[u for u in urls if tag(u)==cycle]
    rows=[{} for _ in SITES]
    for url in urls:
        try: read_file(url,rows)
        except Exception as exc: print("Decode failure:",url,repr(exc))
        time.sleep(2)
    count=sum("dir" in v for row in rows for v in row.values())
    if not count: raise RuntimeError("No valid NWPS direction samples; preserving previous snapshot")
    out={"schema":1,"generated":dt.datetime.now(dt.timezone.utc).isoformat(),"cycle":cycle,
         "directionConvention":"from_assumed_pending_QC","sampling":"nearest valid provisional offshore grid point within 5 km; not verified 5 m contour",
         "sites":[{"name":s[0],"lat":s[1],"lon":s[2],"values":row} for s,row in zip(SITES,rows)]}
    p=pathlib.Path("data/nwps-mob.json"); p.parent.mkdir(exist_ok=True)
    tmp=p.with_suffix(".tmp"); tmp.write_text(json.dumps(out,separators=(",",":"),allow_nan=False)); tmp.replace(p)
    print("Published direction samples:",count)
if __name__=="__main__": main()
