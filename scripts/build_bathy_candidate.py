"""Generate a provisional NOAA -5 m NAVD88 isobath, NOT a verified MSL depth contour.
Keep all lines for geographic QC; do not change NWPS sampling or risk calculations.
"""
import json, pathlib, datetime as dt
import netCDF4
import numpy as np
import contourpy

URL="https://www.ngdc.noaa.gov/thredds/dodsC/regional/northern_gulf_1_navd88_2010.nc"
def main():
    with netCDF4.Dataset(URL) as ds:
        lat=np.asarray(ds.variables["lat"][:]); lon=np.asarray(ds.variables["lon"][:])
        yi=np.where((lat>=29.95)&(lat<=30.46))[0]
        xi=np.where((lon>=-88.42)&(lon<=-86.35))[0]
        if len(yi)<100 or len(xi)<100: raise ValueError("Unexpected DEM extent")
        v=ds.variables["Band1"]
        if v.units!="meters": raise ValueError("Unexpected DEM units")
        z=np.ma.masked_invalid(v[yi[0]:yi[-1]+1,xi[0]:xi[-1]+1])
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
    out={"type":"FeatureCollection","source":URL,"dataset":"NOAA Northern Gulf 1 arc-second DEM, 2010 (source observations through 2003)","datum":"NAVD88","generated":dt.datetime.now(dt.timezone.utc).isoformat(),"status":"candidate_only_not_MSL_not_for_forecasting","features":features}
    p=pathlib.Path("data/bathy-candidate.geojson");p.parent.mkdir(exist_ok=True);tmp=p.with_suffix(".tmp");tmp.write_text(json.dumps(out,separators=(",",":"),allow_nan=False));tmp.replace(p)
    print("Candidate lines:",len(features))
if __name__=="__main__": main()
