#!/usr/bin/env python3
"""Capture public forecast inputs as they exist at capture time, never backdate.
No verification observations or private spreadsheet information enter this archive.
"""
import datetime as dt, hashlib, json, pathlib, shutil, subprocess, os
UTC=dt.timezone.utc
def now(): return dt.datetime.now(UTC)
def read(p): return json.loads(p.read_text())
def digest(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def iso(t): return t.isoformat().replace("+00:00","Z")
def main():
    # Git commit is the immutable source of the large NWPS/contour/P-ETSS files.
    revision=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip()
    capture=now()
    files={}
    for name in ("data/nwps-mob.json","data/nwps-bathy.json","data/petss.json","data/bathy-candidate.geojson","rct-core.js"):
        p=pathlib.Path(name)
        if not p.exists(): continue
        j=read(p) if p.suffix in (".json",".geojson") else {}
        files[name]={"sha256":digest(p),"bytes":p.stat().st_size,"cycle":j.get("cycle"),"generated":j.get("generated"),"run":j.get("run")}
    if "data/nwps-mob.json" not in files: raise RuntimeError("NWPS snapshot missing")
    base=read(pathlib.Path("data/nwps-mob.json"))
    if not base.get("sites"): raise RuntimeError("NWPS sites missing")
    cycle=base["cycle"]
    init=dt.datetime.strptime("".join(cycle),"%Y%m%d%H").replace(tzinfo=UTC)
    if init>capture or (capture-init).total_seconds()>48*3600: raise RuntimeError("NWPS initialization future or older than 48h")
    # Archive raw input provenance even when external tide/geometry acquisition fails.
    # Exact viewer calculations will be archived in a later version, not reconstructed silently.
    valid=sorted({t for site in base["sites"] for t in site.get("values",{})})
    bathy=read(pathlib.Path("data/nwps-bathy.json")) if "data/nwps-bathy.json" in files else {}
    manifest={"schema":1,"kind":"forecast_input_archive","captured_at":iso(capture),"source_commit":revision,"nwps_initialization":iso(init),"files":files,"base_sites":len(base["sites"]),"base_valid_times":len(valid),"first_valid":valid[0] if valid else None,"last_valid":valid[-1] if valid else None,"bathy_nodes":len(bathy.get("nodes",[])),"bathy_same_cycle":bathy.get("cycle")==cycle,"probabilities_archived":False,"notes":"Input snapshot only. Forecast availability is no earlier than captured_at. Browser CO-OPS/NDFD, shoreline geometry and manual settings are not archived here; do not score reconstructed predictions as issued forecasts."}
    # Deduplicate identical input revisions, not merely model initialization:
    # P-ETSS or partial NWPS data may change independently.
    identity=hashlib.sha256(json.dumps({k:v["sha256"] for k,v in files.items()},sort_keys=True).encode()).hexdigest()
    # Generated timestamps change every ingestion; use canonical payload hashes excluding generated.
    semantic={}
    for name in files:
        p=pathlib.Path(name)
        if p.suffix in (".json",".geojson"):
            j=read(p);j.pop("generated",None);semantic[name]=hashlib.sha256(json.dumps(j,sort_keys=True,separators=(",",":")).encode()).hexdigest()
        else: semantic[name]=files[name]["sha256"]
    identity=hashlib.sha256(json.dumps(semantic,sort_keys=True).encode()).hexdigest()
    folder=pathlib.Path("archive/inputs");folder.mkdir(parents=True,exist_ok=True)
    path=folder/("".join(cycle)+"-"+identity[:20]+".json")
    if path.exists():
        print("Input combination already archived:",path);return
    manifest["identity"]=identity
    path.write_text(json.dumps(manifest,indent=2)+"\n")
    print("Archived",path,"source",revision,"sites",manifest["base_sites"],"BATHY nodes",manifest["bathy_nodes"])
if __name__=="__main__": main()
