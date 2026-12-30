#!/usr/bin/env python3
"""VAULT private local archive bridge. No credentials or media uploaded."""
import argparse, csv, hashlib, json, lzma, mimetypes, os, re, secrets, shutil, subprocess, threading, time
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, urlencode, parse_qs, quote
from urllib.request import Request, urlopen
from urllib.error import HTTPError

ORIGIN = "https://maotianyi12138-eng.github.io"
PORT = 8765
MEDIA = {".jpg",".jpeg",".png",".webp",".gif",".avif",".mp4",".mov",".m4v",".webm"}
SUBS = {".srt",".vtt"}
URL = re.compile(r'https?://[^\s<>"\'\]\)]+')
def load(p, default):
    try: return json.loads(p.read_text(encoding="utf-8"))
    except FileNotFoundError: return default
def write(p, obj):
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp"); tmp.write_text(json.dumps(obj, ensure_ascii=False),encoding="utf-8"); os.chmod(tmp,0o600); tmp.replace(p)
def key(s): return hashlib.sha256(s.encode()).hexdigest()
def canonical(u):
    try:
        p=urlparse(u.strip().rstrip(".,;，。")); h=p.hostname or ""; path=p.path
        for domain,platform,pattern,base in [
            ("instagram.com","Instagram",r"/(?:p|reels?|tv)/([\w-]+)","https://www.instagram.com/p/"),
            ("xiaohongshu.com","小红书",r"/(?:explore|discovery/item)/([\w-]+)","https://www.xiaohongshu.com/explore/"),
            ("douyin.com","抖音",r"/(?:video|note)/([0-9]+)","https://www.douyin.com/")]:
            if p.scheme not in ("http","https") or not (h==domain or h.endswith("."+domain)): continue
            m=re.search(pattern,path)
            if m:
                if platform=="抖音": base += "note/" if "/note/" in path else "video/"
                return platform,base+m.group(1)
    except (ValueError,AttributeError): pass
    return None
def first_url(obj):
    for u in URL.findall(str(obj)):
        c=canonical(u)
        if c: return c[1]
    return ""
def source_record(obj, adapter):
    if not isinstance(obj,dict): return None
    node=obj.get("node",obj); content=obj.get("content")
    if not isinstance(node,dict): return None
    if not isinstance(content,dict): content={}
    u=first_url([obj.get(x,"") for x in ("url","href","link","permalink","source","share_url","作品链接","链接","source_url")]+[content.get("url","")])
    if not u and adapter=="insta":
        code=node.get("shortcode") or node.get("code")
        if code: u="https://www.instagram.com/p/"+str(code)
    if not u and adapter=="douyin":
        id=node.get("aweme_id") or node.get("作品ID") or node.get("作品 ID") or node.get("作品id")
        if str(id).isdigit(): u="https://www.douyin.com/"+("note/" if node.get("type")=="note" else "video/")+str(id)
    if not u and adapter=="xhs":
        id=node.get("note_id") or node.get("id")
        if id and re.fullmatch(r"[a-fA-F0-9]{16,32}",str(id)): u="https://www.xiaohongshu.com/explore/"+str(id)
    c=canonical(u)
    if not c: return None
    caption=node.get("caption") or node.get("desc") or node.get("文案") or node.get("作品描述") or content.get("description") or ""
    if not caption and adapter=="insta":
        try: caption=node["edge_media_to_caption"]["edges"][0]["node"]["text"]
        except (KeyError,IndexError,TypeError): pass
    if not isinstance(caption,str): caption=""
    title=obj.get("title") or node.get("title") or node.get("标题") or content.get("title") or caption.split("\n")[0] or c[1].split("/")[-1]
    return {"url":c[1],"platform":c[0],"title":str(title)[:200],"caption":caption[:4000]}
def walk_objects(x):
    if isinstance(x,dict):
        yield x
        for v in x.values():
            if isinstance(v,(dict,list)): yield from walk_objects(v)
    elif isinstance(x,list):
        for v in x: yield from walk_objects(v)
def metadata(path, adapter):
    try:
        if path.stat().st_size>20_000_000: return
        if path.name.endswith(".json.xz"):
            with lzma.open(path,"rt",encoding="utf-8") as f: obj=json.loads(f.read(20_000_001))
        elif path.suffix.lower()==".json": obj=load(path,{})
        elif path.suffix.lower()==".csv":
            with path.open(encoding="utf-8-sig",newline="") as f: obj=list(csv.DictReader(f))
        elif path.suffix.lower()==".md":
            txt=path.read_text(encoding="utf-8"); head=txt.split("---",2)[1] if txt.startswith("---") and txt.count("---")>=2 else ""
            obj={m[1].strip():m[2].strip().strip("'"+'"') for m in re.finditer(r"(?m)^([\w_]+):\s*(.+)$",head)}
            obj["url"]=first_url(obj) or first_url(txt)
            obj["caption"]=txt.split("---",2)[-1].strip()[:4000]; obj.setdefault("title",path.stem)
        else: return
        seen=set()
        for x in walk_objects(obj):
            r=source_record(x,adapter)
            if r and r["url"] not in seen: seen.add(r["url"]); yield r
    except (OSError,ValueError,UnicodeError,TypeError): return
def files_for(path,root,adapter):
    # Only same-stem siblings or explicit relative Markdown attachments.
    result=[]
    stem=path.name.split(".json.xz")[0] if path.name.endswith(".json.xz") else path.stem
    for p in path.parent.iterdir():
        if p.is_file() and p.suffix.lower() in MEDIA|SUBS and (p.stem==stem or p.stem.startswith(stem+"_") or p.stem.startswith(stem+"-")): result.append(p)
    if adapter=="xhs" and path.suffix==".md":
        txt=path.read_text(encoding="utf-8")
        for name in re.findall(r'!\[\[([^\]|]+)(?:\|[^\]]+)?\]\]|!\[[^\]]*\]\(([^)]+)\)',txt):
            raw=next((v for v in name if v),"")
            for p in (path.parent/raw,root/raw):
                if p.is_file() and p.suffix.lower() in MEDIA|SUBS: result.append(p); break
    # Never copy outside an explicitly selected source directory, including symlink targets.
    return sorted({p.resolve() for p in result if p.resolve().is_relative_to(root.resolve())},key=str)
def karakeep(source):
    base=source.get("api_url","").rstrip("/")
    token_path=source.get("api_key_file")
    if not base or not token_path: return []
    p=urlparse(base)
    if p.scheme!="https" and not (p.scheme=="http" and p.hostname in ("localhost","127.0.0.1")): raise ValueError("Karakeep requires HTTPS or loopback")
    token=Path(token_path).expanduser().read_text().strip()
    if not token: raise ValueError("Karakeep API key missing")
    cursor=None; seen=set(); out=[]
    for _ in range(500):
        q={"limit":100,"includeContent":"false"}
        if cursor: q["cursor"]=cursor
        endpoint="/api/v1/bookmarks" if not source.get("list_id") else "/api/v1/lists/"+quote(source["list_id"],safe="")+"/bookmarks"
        request=Request(base+endpoint+"?"+urlencode(q),headers={"Authorization":"Bearer "+token})
        # Reject redirects so a credential cannot cross origins.
        from urllib.request import build_opener, HTTPRedirectHandler
        class NoRedirect(HTTPRedirectHandler):
            def redirect_request(self,*args,**kwargs): return None
        with build_opener(NoRedirect()).open(request,timeout=30) as res: data=json.load(res)
        for x in data.get("bookmarks",[]):
            r=source_record(x,"karakeep")
            if r: out.append(r)
        cursor=data.get("nextCursor")
        if not cursor: return out
        if cursor in seen: raise ValueError("Repeated Karakeep page")
        seen.add(cursor)
    raise ValueError("Karakeep pagination limit reached")
class Engine:
    def __init__(self,home):
        self.home=home; home.mkdir(parents=True,exist_ok=True); os.chmod(home,0o700)
        self.config=home/"config.json"; self.state=home/"state.json"; self.assets=home/"assets"; self.assets.mkdir(exist_ok=True)
        if not (home/"token").exists(): (home/"token").write_text(secrets.token_urlsafe(32)); os.chmod(home/"token",0o600)
        self.token=(home/"token").read_text().strip(); self.lock=threading.Lock()
        self.data=load(self.state,{"records":{},"sources":{},"updated":0})
    def asset(self,p):
        st=p.stat(); id=key(str(p)+"|"+str(st.st_size)+"|"+str(st.st_mtime_ns))
        dest=self.assets/(id+p.suffix.lower())
        if not dest.exists():
            tmp=dest.with_suffix(".part"); shutil.copyfile(p,tmp)
            after=p.stat()
            if (st.st_size,st.st_mtime_ns)!=(after.st_size,after.st_mtime_ns): tmp.unlink(); raise ValueError("File still changing")
            tmp.replace(dest)
        return {"id":dest.name,"name":p.name,"size":st.st_size}
    def scan(self,run_jobs=False):
        if not self.lock.acquire(False): return
        try:
            cfg=load(self.config,{"sources":[]}); now=int(time.time())
            for s in cfg.get("sources",[]):
                sid=s["id"]; old=self.data["sources"].get(sid,{}); status={**old,"checked":now,"status":"checking"}
                try:
                    if not s.get("enabled"): status["status"]="not configured"; continue
                    adapter=s["adapter"]; kind=s.get("kind","saved"); root=Path(s["directory"]).expanduser().resolve() if s.get("directory") else None
                    # Upstream commands are optional, explicitly configured by the user;
                    # no bundled scraping commands or credential capture.
                    if run_jobs and s.get("command") and now-old.get("last_attempt",0)>=86400:
                        status["last_attempt"]=now
                        cmd=s["command"]
                        if not isinstance(cmd,list) or not cmd or not Path(cmd[0]).is_absolute(): raise ValueError("Use an absolute executable path")
                        subprocess.run(cmd,cwd=str(root) if root else None,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=1800,check=True)
                        status["last_run"]=now
                    found=[]
                    if adapter=="karakeep" and s.get("api_url"):
                        found += [(r,[]) for r in karakeep(s)]
                    if root:
                        if not root.is_dir(): raise ValueError("Source directory unavailable")
                        for p in root.rglob("*"):
                            if not p.is_file() or not p.resolve().is_relative_to(root): continue
                            if not (p.suffix.lower() in {".json",".csv",".md"} or p.name.endswith(".json.xz")): continue
                            entries=list(metadata(p,adapter))
                            for r in entries: found.append((r,files_for(p,root,adapter) if len(entries)==1 else []))
                    seen=set(); added=0
                    for r,paths in found:
                        rid=key(r["url"]+"|"+kind); seen.add(rid)
                        prev=self.data["records"].get(rid,{})
                        assets={a["id"]:a for a in prev.get("assets",[])}
                        for p in paths:
                            if p.stat().st_size>0:
                                a=self.asset(p); assets[a["id"]]=a
                        self.data["records"][rid]={**prev,**r,"id":rid,"kind":kind,"assets":list(assets.values()),"sources":sorted(set(prev.get("sources",[])+[sid]))}
                        added+=not bool(prev)
                    status.update(status="ok",seen=len(seen),added=added,removed=None)
                    # A complete authoritative API listing is needed for removals; local exports
                    # are archives, never evidence of an unfavorite.
                    if adapter=="karakeep" and s.get("api_url") and not root:
                        prior=set(old.get("snapshot",[])); status.update(removed=len(prior-seen),snapshot=sorted(seen))
                    status["last_success"]=now
                except Exception as e:
                    status.update(status="error",error=type(e).__name__+": "+str(e)[:200])
                finally: self.data["sources"][sid]=status
            self.data["updated"]=now; write(self.state,self.data)
        finally: self.lock.release()
    def loop(self):
        while True:
            self.scan(run_jobs=True); time.sleep(300)

def server(engine):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args): pass
        def allowed(self):
            return self.headers.get("Host","") in (f"127.0.0.1:{PORT}",f"localhost:{PORT}") and self.headers.get("Origin","") in ("",ORIGIN,f"http://127.0.0.1:{PORT}") 
        def respond(self,status,ctype="application/json",length=None):
            self.send_response(status); self.send_header("Content-Type",ctype); self.send_header("Cache-Control","no-store"); self.send_header("X-Content-Type-Options","nosniff")
            if self.headers.get("Origin")==ORIGIN: self.send_header("Access-Control-Allow-Origin",ORIGIN); self.send_header("Vary","Origin")
            if length is not None: self.send_header("Content-Length",str(length))
            self.end_headers()
        def do_OPTIONS(self):
            if not self.allowed(): return self.send_error(403)
            self.send_response(204); self.send_header("Access-Control-Allow-Origin",ORIGIN); self.send_header("Access-Control-Allow-Headers","Authorization"); self.send_header("Access-Control-Allow-Methods","GET, OPTIONS"); self.send_header("Access-Control-Allow-Private-Network","true"); self.end_headers()
        def do_GET(self):
            if not self.allowed() or not secrets.compare_digest(self.headers.get("Authorization",""),"Bearer "+engine.token): return self.send_error(403)
            path=urlparse(self.path).path
            if path=="/status":
                snapshot=load(engine.state,{"updated":0,"sources":{},"records":{}})
                body=json.dumps({"updated":snapshot["updated"],"sources":snapshot["sources"],"records":list(snapshot["records"].values())},ensure_ascii=False).encode()
                self.respond(200,length=len(body)); self.wfile.write(body)
            elif re.fullmatch(r"/asset/[a-f0-9]{64}\.[a-z0-9]+",path):
                p=engine.assets/path.split("/")[-1]
                if not p.is_file(): return self.send_error(404)
                self.respond(200,mimetypes.guess_type(str(p))[0] or "application/octet-stream",p.stat().st_size)
                with p.open("rb") as f: shutil.copyfileobj(f,self.wfile)
            else: self.send_error(404)
    # Bind only locally, never LAN/public.
    threading.Thread(target=engine.loop,daemon=True).start()
    ThreadingHTTPServer(("127.0.0.1",PORT),Handler).serve_forever()
if __name__=="__main__":
    parser=argparse.ArgumentParser(); parser.add_argument("--home",default="~/VAULT-engine"); parser.add_argument("action",choices=["init","once","serve"])
    args=parser.parse_args(); e=Engine(Path(args.home).expanduser())
    if args.action=="init":
        if not e.config.exists(): shutil.copyfile(Path(__file__).with_name("config.example.json"),e.config); os.chmod(e.config,0o600)
        print("Config:",e.config,"\nConnection token:",e.token)
    elif args.action=="once": e.scan(run_jobs=True); print(json.dumps(e.data["sources"],ensure_ascii=False))
    else: server(e)
