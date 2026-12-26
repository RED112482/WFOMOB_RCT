"""Extract forecast total minus harmonic tide (feet), same station and datum."""
import csv, datetime as dt, io, json, pathlib, re, tarfile, urllib.request

now = dt.datetime.now(dt.timezone.utc)
cycle = now.replace(hour=now.hour//6*6,minute=0,second=0,microsecond=0)
stations = ['8735180','8729840']
out = pathlib.Path('data/petss.json')

def parse(data, run):
    values = {}
    rows = list(csv.reader(io.StringIO(data.decode('ascii',errors='replace'))))
    for i, row in enumerate(rows[:12]):
        keys = [v.strip().upper() for v in row]
        if 'TIDE' in keys and 'TWL' in keys:
            break
    else:
        raise ValueError(str(rows[:3]))
    print(keys,rows[i+1])
    for row in rows[i+1:]:
        try:
            date = re.sub(r'\D','',row[0])
            if len(date)==10:
                date+='00'
            if len(date)!=12 or not date.endswith('00'):
                continue
            time = dt.datetime.strptime(date,'%Y%m%d%H%M').replace(tzinfo=dt.timezone.utc)
            total,tide = [float(row[keys.index(k)]) for k in ('TWL','TIDE')]
            if run<=time<=run+dt.timedelta(hours=144) and abs(total)<30 and abs(tide)<10:
                values[int(time.timestamp()*1000)] = round(total-tide,4)
        except (ValueError,IndexError):
            continue
    return values

def download(run):
    root = 'https://nomads.ncep.noaa.gov/pub/data/nccf/com/petss/prod/'
    prefix = run.strftime('petss.%Y%m%d/petss.t%Hz.')
    for suffix in ['csv.tar.gz','csv_tar']:
        url = root+prefix+suffix
        print(url)
        try:
            with urllib.request.urlopen(url,timeout=35) as f:
                blob = f.read()
            with tarfile.open(fileobj=io.BytesIO(blob)) as tar:
                print(tar.getnames()[:3])
                result = {}
                for item in tar:
                    for station in stations:
                        if item.isfile() and station in item.name:
                            result[station]=parse(tar.extractfile(item).read(), run)
                print({k:len(v) for k,v in result.items()})
                if all(len(result.get(k,{}))>=48 for k in stations):
                    return dict(run=run.isoformat(),stations=result,source=url)
        except Exception as error:
            print(error)

for n in range(4):
    run=cycle-dt.timedelta(hours=n*6)
    if out.exists() and dt.datetime.fromisoformat(json.loads(out.read_text())['run'])>=run:
        break
    data=download(run)
    if data:
        out.write_text(json.dumps(data,sort_keys=True,indent=2)+'\n')
        break
else:
    raise SystemExit('No usable station forecast')
