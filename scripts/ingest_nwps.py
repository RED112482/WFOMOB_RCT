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
FIELDS={(10,3,1):"seaLevelRaw",(10,0,3):"hs",(10,0,10):"dir",(10,0,11):"period",(10,0,4):"windWaveDir",(10,0,5):"windWaveHs",(10,0,6):"windWavePeriod",(10,0,14):"meanDir",(10,0,15):"meanPeriod"}
for partition in range(1,4):
    for offset,suffix in [(47,"Hs"),(50,"Period"),(53,"Dir")]:
        FIELDS[(10,0,offset+partition-1)]=f"swell{partition}{suffix}"
INVENTORY=set()
BATHY_FIELDS=("hs","dir","period","totalSwellHs","native","seaLevelRaw")
def bathy_targets():
    p=pathlib.Path("data/bathy-candidate.geojson")
    if not p.exists(): return None,None
    g=json.loads(p.read_text())
    if g.get("datum")!="NAVD88" or g.get("status")!="candidate_only_not_MSL_not_for_forecasting": raise ValueError("Unexpected contour metadata")
    points=[]
    # Sample every contour edge at no more than 100 m spacing, retaining all contour branches.
    for f in g["features"]:
        coords=f["geometry"]["coordinates"]
        for a,b in zip(coords,coords[1:]):
            dx=(b[0]-a[0])*np.cos(np.deg2rad(30.3))*111195
            dy=(b[1]-a[1])*111195
            n=max(1,int(np.ceil(np.hypot(dx,dy)/100)))
            points.extend((a[1]+(b[1]-a[1])*i/n,a[0]+(b[0]-a[0])*i/n) for i in range(n))
        if coords: points.append((coords[-1][1],coords[-1][0]))
    return np.unique(np.round(np.asarray(points),6),axis=0),g.get("source_sha256")
BATHY_TARGETS=None
BATHY_NODES={}
BATHY_INDEX={}
def bathy_nodes(key,tree,lat,lon,filename):
    k=(key,filename)
    if k in BATHY_INDEX: return BATHY_INDEX[k]
    # Select candidate grid nodes within 750 m of any published contour point.
    # Include several neighbors so missing/land values need not be filled.
    if BATHY_TARGETS is None: return np.array([],dtype=int)
    d,ids=tree.query(np.column_stack([BATHY_TARGETS[:,0],BATHY_TARGETS[:,1]*np.cos(np.deg2rad(30.3))]),k=min(8,len(lat)),distance_upper_bound=.75/111.195)
    idx=np.unique(ids[np.isfinite(d)]).astype(int)
    BATHY_INDEX[k]=idx
    for i in idx:
        BATHY_NODES[(key,filename,int(i))]={"lat":round(float(lat[i]),6),"lon":round(float(lon[i]),6),"grid":key,"file":filename,"index":int(i),"values":{}}
    print("Bathy grid",filename,"candidate nodes",len(idx),flush=True)
    return idx
def collect_bathy(key,filename,field,valid,run,vals,units,missing):
    if field not in BATHY_FIELDS: return
    idx=BATHY_INDEX.get((key,filename),[])
    if not len(idx): return
    v=np.asarray(vals)[idx].astype(float)
    good=np.isfinite(v)&(np.abs(v)<1e8)&(v!=missing)
    if field in ("hs","totalSwellHs"): good&=(v>=0)&(v<=30)
    elif field=="dir": good&=(v>=0)&(v<=360)
    elif field=="period": good&=(v>0)&(v<=40)
    elif field=="seaLevelRaw": good&=(np.abs(v)<=20)
    elif field=="native":
        if units in ("proportion","1","(0 - 1)"): v*=100
        good&=(v>=0)&(v<=100)
    for i,value in zip(idx[good],v[good]):
        row=BATHY_NODES[(key,filename,int(i))]["values"].setdefault(valid,{"run":run})
        if row["run"]==run: row[field]=round(float(value),4)
def publish_bathy(cycle,checksum):
    # Store time axis once; preserve missing values explicitly as null.
    nodes=[v for v in BATHY_NODES.values() if any("hs" in w and "dir" in w for w in v["values"].values())]
    if not nodes: return
    times=sorted({t for n in nodes for t in n["values"]})
    expected="".join(cycle)+"00"
    out={"schema":1,"cycle":cycle,"generated":dt.datetime.now(dt.timezone.utc).isoformat(),"datum":"NAVD88","status":"candidate_only_not_for_forecasting","contour_sha256":checksum,"seaLevelReference":"unverified_do_not_compare_to_MSL","directionConvention":"from_assumed_pending_QC","max_node_distance_m":750,"times":times,"fields":list(BATHY_FIELDS),"nodes":[]}
    for n in nodes:
        rows=n.pop("values")
        n["series"]={f:[rows[t].get(f) if t in rows and rows[t]["run"]==expected else None for t in times] for f in BATHY_FIELDS}
        if any(a is not None and b is not None for a,b in zip(n["series"]["hs"],n["series"]["dir"])): out["nodes"].append(n)
    if not out["nodes"]: return
    p=pathlib.Path("data/nwps-bathy.json");tmp=p.with_suffix(".tmp")
    tmp.write_text(json.dumps(out,separators=(",",":"),allow_nan=False));tmp.replace(p)
    print("Published bathy nodes",len(out["nodes"]),"hours",len(times),"bytes",p.stat().st_size,flush=True)

def getkey(gid,key,default=None):
    try: return ec.codes_get(gid,key)
    except Exception: return default
def identify(gid,code):
    if code in [(10,0,7),(10,0,8),(10,0,9)]:
        # Only accept an explicitly identified ordered partition.
        if getkey(gid,"typeOfLevel")=="surface" and code[2]==8: return "totalSwellHs"
        if getkey(gid,"typeOfFirstFixedSurface")!=241: return None
        part=getkey(gid,"level")
        if part not in (1,2,3): return None
        return f"swell{int(part)}"+{7:"Dir",8:"Hs",9:"Period"}[code[2]]
    if code==(10,1,4) and getkey(gid,"centre") in ("kwbc",7): return "native"
    return FIELDS.get(code)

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
                INVENTORY.add((str(code),name,str(getkey(gid,"typeOfLevel")),str(getkey(gid,"level"))))
                field=identify(gid,code)
                if "rip current" in name and "probab" in name: field="native"
                if field is None: continue
                units=str(ec.codes_get(gid,"units")).lower()
                # ecCodes can lack a definition for the NCEP RIPCOP field.
                if field=="native" and code==(10,1,4) and getkey(gid,"centre") in ("kwbc",7) and units in ("unknown","~"): units="%"
                if field=="native" and units not in ("%","percent","proportion","1","(0 - 1)"): continue
                if (field=="hs" or field.endswith("Hs") or field=="seaLevelRaw") and units!="m": continue
                if (field=="period" or field.endswith("Period")) and units!="s": continue
                if (field=="dir" or field.endswith("Dir")) and "degree" not in units: continue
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
                    bathy_nodes(key,grid_cache[key],lat,lon,url.split('/')[-1])
                tree=grid_cache[key]
                collect_bathy(key,url.split('/')[-1],field,valid,run,vals,units,getkey(gid,'missingValue',9999))
                for i,(_,lat,lon) in enumerate(SITES):
                    distances,ids=tree.query([lat,lon*np.cos(np.deg2rad(30.3))],k=min(24,len(vals)))
                    for d,idx in zip(np.atleast_1d(distances),np.atleast_1d(ids)):
                        value=float(vals[idx]); km=float(d)*111.195
                        if km>5 or not np.isfinite(value) or abs(value)>1e8: continue
                        if (field=="hs" or field.endswith("Hs")) and not 0<=value<=30: continue
                        if (field=="dir" or field.endswith("Dir")) and not 0<=value<=360: continue
                        if (field=="period" or field.endswith("Period")) and not 0<value<=40: continue
                        if field=="seaLevelRaw" and abs(value)>20: continue
                        if field=="native":
                            if units in ("proportion","1","(0 - 1)"): value*=100
                            if not 0<=value<=100: continue
                        entry=rows[i].setdefault(valid,{})
                        old=entry.get(field)
                        if old is None or km<old["km"]:
                            entry[field]={"v":round(value,4),"km":round(km,3),"run":run,"file":url.split("/")[-1],"grid":key,"index":int(idx)}
                        break
            finally:
                ec.codes_release(gid)
def main():
    global BATHY_TARGETS
    try: BATHY_TARGETS,checksum=bathy_targets()
    except Exception as exc:
        print('Bathy setup failed; baseline continues:',repr(exc));BATHY_TARGETS=None;checksum=None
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
         "seaLevelReference":"unverified_do_not_compare_to_MSL","directionConvention":"from_assumed_pending_QC","sampling":"nearest valid provisional offshore grid point within 5 km; not verified 5 m contour",
         "inventory":sorted(INVENTORY),"sites":[{"name":s[0],"lat":s[1],"lon":s[2],"values":row} for s,row in zip(SITES,rows)]}
    p=pathlib.Path("data/nwps-mob.json"); p.parent.mkdir(exist_ok=True)
    tmp=p.with_suffix(".tmp"); tmp.write_text(json.dumps(out,separators=(",",":"),allow_nan=False)); tmp.replace(p)
    try:
        if BATHY_TARGETS is not None: publish_bathy(cycle,checksum)
    except Exception as exc: print("Bathy publication failed; baseline preserved:",repr(exc))
    print("Published direction samples:",count)
    print("Field inventory:",sorted(INVENTORY))
    print("Sample counts:",{k:sum(k in v for row in rows for v in row.values()) for k in sorted({k for row in rows for v in row.values() for k in v})})
if __name__=="__main__": main()
