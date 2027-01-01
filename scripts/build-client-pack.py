#!/usr/bin/env python3
"""Publish only the active, public client manifest (never devFiles or server data)."""
import base64, hashlib, json, os, pathlib, re, subprocess, tempfile, urllib.parse, urllib.request, zipfile

BASE = 'https://launcher.capitalindustries.net'
TAG = 'client-pack-current'
VERSION = re.compile(r'^[0-9]+\.[0-9]+\.[0-9]+$')
ASSET = re.compile(r'^CCI-Client-[0-9]+\.[0-9]+\.[0-9]+\.zip$')
MARK = re.compile(r'<!-- CCI_PACK_METADATA_BASE64:([A-Za-z0-9+/=]+) -->')
MAX_FILES, MAX_BYTES = 1500, 3 * 1024**3

def request(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent':'CCI manual client pack publisher','Accept':'application/json, */*','X-CCI-Asset-Retirement':'2'}), timeout=90)

def get_json(path):
    with request(BASE+path) as f:
        raw=f.read(2*1024**2+1)
    if len(raw)>2*1024**2: raise ValueError('Unexpected response size')
    return json.loads(raw)

def version(value):
    if not isinstance(value,str) or not VERSION.fullmatch(value): raise ValueError('Invalid version')
    return value

def validate(manifest):
    v=version(manifest['version']); p=manifest['pack']
    if p['version']!=v or not VERSION.fullmatch(p['minecraft']) or not VERSION.fullmatch(p['neoforge']): raise ValueError('Invalid pack metadata')
    entries=manifest['files']; seen=set(); total=0
    if not 0<len(entries)<=MAX_FILES: raise ValueError('Invalid file count')
    for e in entries:
        path=e['path']; parts=path.split('/')
        if ('\\' in path or any(not x or x in ('.','..') or ':' in x or '\x00' in x for x in parts) or path.casefold() in seen
            or not (path=='options.txt' or (len(parts)>1 and parts[0] in ('mods','config','resourcepacks','shaderpacks','kubejs'))) or not re.fullmatch('[a-f0-9]{64}',e['sha256'])
            or type(e['size']) is not int or not 0<e['size']<=MAX_BYTES): raise ValueError('Invalid client asset: '+path)
        seen.add(path.casefold()); total+=e['size']
    if total>MAX_BYTES: raise ValueError('Unexpected pack size')
    return v

def notes(m):
    return {'version':version(m['version']), 'notes':str(m['pack'].get('notes') or 'No release notes provided.')[:4000]}

def mod_credits(manifest):
    known = (
        ('xaerominimap-', "Xaero's Minimap", 'https://www.curseforge.com/minecraft/mc-mods/xaeros-minimap'),
        ('xaeroworldmap-', "Xaero's World Map", 'https://www.curseforge.com/minecraft/mc-mods/xaeros-world-map'),
    )
    names = [e['path'].casefold().removeprefix('mods/') for e in manifest['files']
             if e['path'].casefold().startswith('mods/') and e['path'].casefold().endswith('.jar')]
    return [(title, url) for prefix, title, url in known if any(n.startswith(prefix) for n in names)]

def assemble(m, target):
    v=validate(m); credits=mod_credits(m)
    with zipfile.ZipFile(target,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=1,allowZip64=True) as z:
        for e in m['files']:
            path=e['path']; digest=hashlib.sha256(); size=0
            url=BASE+'/files/'+v+'/'+urllib.parse.quote(path,safe='/')
            with request(url) as f,z.open(path,'w',force_zip64=True) as out:
                while chunk:=f.read(1024*1024):
                    size+=len(chunk)
                    if size>e['size']: raise ValueError('Asset too large: '+path)
                    digest.update(chunk); out.write(chunk)
            if size!=e['size'] or digest.hexdigest()!=e['sha256']: raise ValueError('Asset mismatch: '+path)
        p=m['pack']; z.writestr('CCI-README.txt',f"Capital Industries Season 5 - {v}\nMinecraft {p['minecraft']} / NeoForge {p['neoforge']}\n\nInstall this exact NeoForge version and create a separate Minecraft game directory. Extract this ZIP into the game directory (mods, config, resourcepacks, options.txt). Launch that installation, then join play.capitalindustries.net. A Java Edition account is required. Do not merge unrelated mods.\n\nUpdate notes: {p.get('notes','')}\n")
        if credits:
            z.writestr('CCI-CREDITS.txt', 'Mod credits\n' + ''.join(f'{title} by xaero96: {url}\n' for title, url in credits))
    with zipfile.ZipFile(target) as z:
        expected={e['path'] for e in m['files']}|{'CCI-README.txt'}
        if credits: expected.add('CCI-CREDITS.txt')
        if len(z.namelist())!=len(expected) or set(z.namelist())!=expected or z.testzip() is not None: raise ValueError('ZIP verification failed')
    with open(target,'rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()

def gh(*args, capture=False, check=True):
    return subprocess.run(['gh',*args],check=check,text=True,capture_output=capture)

def load_release():
    result=gh('release','view',TAG,'--json','body,assets',capture=True,check=False)
    if result.returncode==0: return json.loads(result.stdout)
    if 'release not found' in result.stderr.lower(): return None
    raise RuntimeError(result.stderr.strip())

def main():
    m=get_json('/api/active'); v=validate(m); versions=get_json('/api/versions')['versions']
    if v not in versions: raise ValueError('Active release missing from public version history')
    release=load_release(); old={}
    if release and (match:=MARK.search(release['body'] or '')): old=json.loads(base64.b64decode(match.group(1)))
    history={x['version']:x for x in old.get('history',[]) if VERSION.fullmatch(x['version'])}
    for x in versions:
        version(x)
        if x!=v and x not in history: history[x]=notes(get_json('/api/versions/'+x+'/manifest'))
    history[v]=notes(m)
    entries=sorted(history.values(),key=lambda e:tuple(map(int,e['version'].split('.'))),reverse=True)
    name=f'CCI-Client-{v}.zip'; old_assets={a['name']:a for a in release['assets']} if release else {}
    with tempfile.TemporaryDirectory() as tmp:
        zip_path=pathlib.Path(tmp)/name
        manifest_digest=hashlib.sha256(json.dumps(m,sort_keys=True,separators=(',',':')).encode()).hexdigest()
        same=(name in old_assets and old.get('manifestSha256')==manifest_digest and old.get('zipName')==name and old.get('sha256') and old_assets[name]['size']==old.get('size'))
        if same: digest=old['sha256']; size=old['size']
        else:
            digest=assemble(m,zip_path); size=zip_path.stat().st_size
        data=dict(version=v,minecraft=m['pack']['minecraft'],neoforge=m['pack']['neoforge'],zipName=name,sha256=digest,size=size,manifestSha256=manifest_digest,history=entries)
        credits=mod_credits(m)
        credit_notes=('\n\n### Mod credits\n' + '\n'.join(f'- [{title}]({url}) by xaero96' for title, url in credits)) if credits else ''
        body='Current CCI client pack. Extract into a dedicated NeoForge game directory. Previous changelogs remain below.'+credit_notes+'\n\n'+ '\n\n'.join('### '+x['version']+'\n'+x['notes'] for x in entries)+'\n\n<!-- CCI_PACK_METADATA_BASE64:'+base64.b64encode(json.dumps(data,ensure_ascii=False).encode()).decode()+' -->\n'
        body_path=pathlib.Path(tmp)/'notes.md'; body_path.write_text(body,encoding='utf-8')
        # Do not publish a pack which ceased being active during assembly.
        if get_json('/api/active')!=m: raise ValueError('Active pack changed while assembling; retry next run')
        if not release:
            gh('release','create',TAG,str(zip_path),'--title',f'CCI Client Pack {v}','--notes-file',str(body_path),'--latest=false')
        else:
            if not same: gh('release','upload',TAG,str(zip_path),'--clobber')
            if body!=release['body']: gh('release','edit',TAG,'--title',f'CCI Client Pack {v}','--notes-file',str(body_path),'--latest=false')
        confirmed=load_release()
        if not confirmed or not any(a['name']==name and a['size']==size for a in confirmed['assets']) or not MARK.search(confirmed['body'] or ''): raise RuntimeError('Published ZIP verification failed')
        for a in confirmed['assets']:
            if a['name']!=name and ASSET.fullmatch(a['name']): gh('release','delete-asset',TAG,a['name'],'--yes')
        final=load_release()
        if [a['name'] for a in final['assets'] if ASSET.fullmatch(a['name'])]!=[name]: raise RuntimeError('Expected exactly one client ZIP asset')
        print(f'Published {name}, {size} bytes; SHA-256 {digest}; {len(entries)} changelogs')

if __name__=='__main__': main()
