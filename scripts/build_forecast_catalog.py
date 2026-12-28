#!/usr/bin/env python3
"""Build compact, public matching files and catalog from immutable forecasts.
No observations, private identifiers, or credentials are used.
"""
import datetime as dt
import json
from pathlib import Path

def main():
    root=Path("archive")
    files=[]
    for p in sorted((root/"forecasts").glob("*/*.json")):
        dest=root/"match"/p.parent.name/p.name
        if dest.exists():
            j=json.loads(dest.read_text())
        else:
            full=json.loads(p.read_text())
            if full.get("kind")!="automated_prospective_beach_forecast" or full.get("schema")!=1: continue
            j={k:full[k] for k in ("schema","kind","source_commit","available_at","settings","geometry_source","variants","rows")}
            j["rows"]=[{k:x[k] for k in ("beach","valid","probabilities","ep1","inputs","segment") if k in x} for x in j["rows"]]
            j["rows"]=[x for x in j["rows"] if x["valid"]>=j["available_at"]]
            if not j["rows"]: continue
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_text(json.dumps(j,separators=(",",":"),allow_nan=False))
        files.append({"path":dest.as_posix(),"available_at":j["available_at"],"rows":len(j["rows"]),"coverage":{k:sum(isinstance(x.get("probabilities",{}).get(k),(float,int)) for x in j["rows"]) for k in j["variants"]},"bytes":dest.stat().st_size})
    catalog={"schema":1,"files":sorted(files,key=lambda x:x["available_at"],reverse=True)}
    (root/"catalog.json").write_text(json.dumps(catalog,separators=(",",":"))+"\n")
    print("Published catalog:",len(files),"archives",sum(x["rows"] for x in files),"beach-hours")
if __name__=="__main__": main()
