"""Generate a provisional NOAA -5 m NAVD88 isobath, NOT a verified MSL depth contour.
Keep all lines for geographic QC; do not change NWPS sampling or risk calculations.
"""
import json, pathlib, datetime as dt, time, os, hashlib, tempfile, urllib.request, shutil
import netCDF4
import numpy as np
import contourpy

URL="https://www.ngdc.noaa.gov/thredds/fileServer/regional/northern_gulf_1_navd88_2010.nc"
META="https://www.ncei.noaa.gov/access/metadata/landing-page/bin/iso?id=gov.noaa.ngdc.mgg.dem:720"
def main():
    supplied=os.environ.get("RCT_DEM_FILE")
    with tempfile.TemporaryDirectory() as tmpdir:
        path=pathlib.Path(supplied) if supplied else pathlib.Path(tmpdir)/"dem.nc"
        if not supplied:
            for attempt in range(3):
                try:
                    with urllib.request.urlopen(URL,timeout=60) as response, path.open("wb") as out:
                        shutil.copyfileobj(response,out,1024*1024)
                    break
                except (OSError,ValueError) as exc:
                    print("Download failure",attempt,repr(exc),flush=True)
                    if attempt==2: raise
                    time.sleep(5*(attempt+1))
        with path.open("rb") as fp:
            magic=fp.read(8)
            if not (magic.startswith(b"CDF") or magic.startswith(b"\x89HDF")): raise ValueError("Source is not NetCDF")
        digest=hashlib.file_digest(path.open("rb"),"sha256").hexdigest()
        extract(path,digest)
def extract(path,digest):
    with netCDF4.Dataset(path) as ds:
        lat=np.asarray(ds.variables["lat"][:]); lon=np.asarray(ds.variables["lon"][:])
        yi=np.where((lat>=29.95)&(lat<=30.46))[0]
        xi=np.where((lon>=-88.42)&(lon<=-86.35))[0]
        if len(yi)<100 or len(xi)<100: raise ValueError("Unexpected DEM extent")
        v=ds.variables["Band1"]
        if v.units!="meters": raise ValueError("Unexpected DEM units")
        z=np.ma.masked_invalid(v[yi[0]:yi[-1]+1,xi[0]:xi[-1]+1])
        if v.dimensions != (ds.variables["lat"].dimensions[0],ds.variables["lon"].dimensions[0]): raise ValueError("Unexpected DEM dimension order")
        if np.ma.count(z)<.95*z.size: raise ValueError("Too many masked elevation cells")
        x=lon[xi]; y=lat[yi]
        if y[0]>y[-1]: y=y[::-1];z=z[::-1,:]
        if x[0]>x[-1]: x=x[::-1];z=z[:,::-1]
        if not np.any(z<-5) or not np.any(z>-5): raise ValueError("No contour crossing")
        lines=contourpy.contour_generator(x=x,y=y,z=z,name="serial").lines(-5.)
        features=[]
        for line in lines:
            if len(line)<2: continue
            features.append({"type":"Feature","properties":{"elevation_m":-5,"datum":"NAVD88","status":"candidate_only"},"geometry":{"type":"LineString","coordinates":np.round(line,6).tolist()}})
        if not features: raise ValueError("No contour generated")
    out={"type":"FeatureCollection","source":URL,"metadata":META,"source_sha256":digest,"dataset":"NOAA Northern Gulf 1 arc-second DEM, 2010 (source observations through 2003)","datum":"NAVD88","generated":dt.datetime.now(dt.timezone.utc).isoformat(),"status":"candidate_only_not_MSL_not_for_forecasting","features":features}
    p=pathlib.Path("data/bathy-candidate.geojson");p.parent.mkdir(exist_ok=True);tmp=p.with_suffix(".tmp");tmp.write_text(json.dumps(out,separators=(",",":"),allow_nan=False));tmp.replace(p)
    print("Candidate lines:",len(features))
if __name__=="__main__": main()
