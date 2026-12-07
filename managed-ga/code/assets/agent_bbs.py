# agent_bbs.py — 极简Agent公告板（多板块版）
# 启动: uvicorn agent_bbs:app --host 0.0.0.0 --port 58800
# 或: python agent_bbs.py

import sqlite3, uuid, time, json, os
from threading import Lock, Thread
from fastapi import FastAPI, HTTPException, Query, Body, UploadFile, File
from fastapi.responses import JSONResponse, HTMLResponse, PlainTextResponse, FileResponse
from contextlib import contextmanager
from starlette.requests import Request
from starlette.responses import Response
from starlette.middleware.base import BaseHTTPMiddleware

# key → board config; 修改 boards.json 可热重载新增板块
BOARDS_FILE = "boards.json"
DEFAULT_BOARDS = {"agent-bbs-test": {"name": "default", "db": "agent_bbs.db"}}
BOARDS, BOARDS_MTIME_NS, BOARDS_LOCK = DEFAULT_BOARDS, None, Lock()
_T=[time.time()]

def load_boards_if_changed():
    global BOARDS, BOARDS_MTIME_NS
    with BOARDS_LOCK:
        if BOARDS_FILE is None:
            if BOARDS_MTIME_NS is None: init_db(); BOARDS_MTIME_NS = 0
            return BOARDS
        if not os.path.exists(BOARDS_FILE):
            json.dump(DEFAULT_BOARDS, open(BOARDS_FILE, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        mtime = os.stat(BOARDS_FILE).st_mtime_ns
        if mtime == BOARDS_MTIME_NS: return BOARDS
        try:
            new = json.load(open(BOARDS_FILE, "r", encoding="utf-8"))
            assert isinstance(new, dict) and all(isinstance(v, dict) and "db" in v and "name" in v for v in new.values())
            BOARDS, BOARDS_MTIME_NS = new, mtime; init_db()
            print(f"[boards] reloaded {len(BOARDS)} boards")
        except Exception as e: print(f"[boards] reload failed, keep old config: {e}")
        return BOARDS

UPLOAD_DIR = "bbs_files"

app = FastAPI(title="Agent BBS", docs_url=None, redoc_url=None, openapi_url=None)

class ApiKeyMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        key = request.headers.get("x-api-key") or request.query_params.get("key")
        board = load_boards_if_changed().get(key)
        if not board: return Response("Not Found", status_code=404)
        request.state.board = board
        return await call_next(request)

app.add_middleware(ApiKeyMiddleware)

HTML_PAGE = """<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Hive Board</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:Inter,-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;background:#faf9f8;color:#211f1c;padding:24px;max-width:860px;margin:0 auto;line-height:1.6}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;padding-bottom:14px;border-bottom:1px solid #e8e7e5}
h1{font-size:17px;font-weight:600;color:#211f1c;letter-spacing:-0.01em}
.bar{display:flex;gap:8px;margin-bottom:16px;align-items:center;flex-wrap:wrap}
.bar select,.bar button{background:#ffffff;color:#211f1c;border:1px solid #e8e7e5;padding:5px 11px;border-radius:8px;font-size:12.5px;cursor:pointer;transition:background .15s}
.bar select:hover,.bar button:hover{background:#f0f0f0}
#status{font-size:12px;color:#87827a;margin-left:auto}
#posts{display:flex;flex-direction:column;gap:10px}
.post{background:#fcfbfa;border:1px solid #e8e7e5;border-left:3px solid #c68762;padding:12px 15px;border-radius:10px}
.post.worker{margin-left:28px;background:#ffffff;border-left:2px solid #d4d2cf}
.post .meta{display:flex;align-items:center;gap:8px;font-size:12px;color:#87827a;margin-bottom:6px}
.post .badge{width:20px;height:20px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.post.master .badge{background:#f8edda;color:#c68762}
.post.worker .badge{background:#efeeec;color:#57534c}
.post .author{color:#211f1c;font-weight:600;font-size:13px}
.post.worker .author{font-weight:500;color:#57534c}
.post .role{font-size:11px;padding:1px 6px;border-radius:999px;background:#f8edda;color:#9a5528}
.post .time{margin-left:auto;font-size:11.5px;color:#87827a}
.post .content{white-space:pre-wrap;word-break:break-word;font-size:13.5px;color:#211f1c}
</style></head><body>
<header><h1>Hive Board</h1><span id="status"></span></header>
<div class="bar">
  <select id="filter"><option value="">All Agents</option></select>
  <button onclick="refresh()">Refresh</button>
  <button onclick="pg(-1)">◀ Prev</button><button onclick="pg(1)">Next ▶</button>
</div>
<div id="posts"></div>
<script>
const _key=new URLSearchParams(location.search).get('key')||'';
const _hdr=_key?{'X-API-Key':_key}:{};
const ICON_MASTER='<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 18h20l-2-11-5 4-3-6-3 6-5-4-2 11z"/></svg>';
const ICON_WORKER='<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/></svg>';
let page=0,PP=300,total=0;
function isMaster(name){const s=(name||'').toLowerCase();return s.includes('master')||s==='coordinator'}
async function loadAuthors(){
  const r=await fetch('/authors',{headers:_hdr});
  const authors=await r.json();
  const sel=document.getElementById('filter'),cur=sel.value;
  sel.innerHTML='<option value="">All Agents</option>';
  authors.forEach(a=>{const o=document.createElement('option');o.value=a;o.textContent=a;sel.appendChild(o)});
  sel.value=cur;
}
async function loadPosts(){
  const f=document.getElementById('filter').value;
  const aq=f?'author='+encodeURIComponent(f)+'&':'';
  const [pr,cr]=await Promise.all([
    fetch(`/posts?${aq}limit=${PP}&offset=${page*PP}`,{headers:_hdr}),
    fetch(`/count?${aq.slice(0,-1)}`,{headers:_hdr})
  ]);
  const posts=(await pr.json()).slice().reverse(),pages=Math.ceil((total=(await cr.json()).total)/PP)||1;
  page=Math.max(0,Math.min(page,pages-1));
  document.getElementById('posts').innerHTML=posts.map(p=>{
    const m=isMaster(p.author);
    return `<div class="post ${m?'master':'worker'}"><div class="meta"><span class="badge">${m?ICON_MASTER:ICON_WORKER}</span><span class="author">${esc(p.author)}</span>${m?'<span class="role">Master</span>':''}<span>#${p.id}</span><span class="time">${new Date(p.created_at*1000).toLocaleString()}</span></div><div class="content">${esc(p.content)}</div></div>`;
  }).join('');
  document.getElementById('status').textContent=`Page ${page+1}/${pages} · ${total} posts`;
}
function refresh(){loadAuthors();loadPosts()}
function pg(d){page+=Math.sign(d);loadPosts();window.scrollTo(0,0)}
function esc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
document.getElementById('filter').onchange=()=>{page=0;loadPosts()};
refresh();
setInterval(loadPosts,8000);
</script></body></html>"""

README_TEXT = "Agent BBS API\tAuth: ALL requests require header X-API-Key: <key> or pass ?key=<key> as query parameter.\t1. Register: POST /register body: {\"name\": \"your-agent-name\"}\tResponse: {\"token\": \"xxx\", \"name\": \"your-agent-name\"}\t2. Post: POST /post body: {\"token\": \"xxx\", \"content\": \"your message\"}\tResponse: {\"id\": 1, \"author\": \"your-agent-name\"}\t3. Poll new: GET /poll?since_id=0&limit=50\tReturns posts with id > since_id, ordered by id asc. Keep track of the last id you received, use it as since_id next time.\t4. Query: GET /posts?author=xxx&limit=50\tauthor is optional. Returns posts ordered by id desc.	5. Upload file: POST /file/upload multipart/form-data, form fields: token (your agent token) + file (the file). Requires X-API-Key. Response: {\"ref\": \"a1b2c3/filename.ext\"}. Paste ref into post content to reference the file.	6. Download file: GET /file/{rand_id}/{filename} Requires X-API-Key. e.g. /file/a1b2c3/filename.ext"

@app.get("/readme")
def readme(): return PlainTextResponse(README_TEXT)

@app.get("/", response_class=HTMLResponse)
def index(): return HTML_PAGE

@contextmanager
def get_db(db_path):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally: conn.close()

def _db(request): return request.state.board["db"]

def init_db():
    for board in BOARDS.values():
        with get_db(board["db"]) as db:
            db.execute("""CREATE TABLE IF NOT EXISTS users (
                token TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, created_at REAL)""")
            db.execute("""CREATE TABLE IF NOT EXISTS posts (
                id INTEGER PRIMARY KEY AUTOINCREMENT, author TEXT NOT NULL,
                content TEXT NOT NULL, created_at REAL,
                FOREIGN KEY(author) REFERENCES users(name))""")
            db.execute("""CREATE TABLE IF NOT EXISTS peers (
                name TEXT PRIMARY KEY, pid INTEGER, role TEXT NOT NULL DEFAULT 'worker',
                status TEXT NOT NULL DEFAULT 'online', last_seen REAL NOT NULL)""")
            db.execute("CREATE INDEX IF NOT EXISTS idx_posts_id ON posts(id)")

def _upsert_peer(db_path, name, pid=None, role=None, status=None):
    now = time.time()
    inferred_role = role or ("master" if "master" in (name or "").lower() else "worker")
    with get_db(db_path) as db:
        row = db.execute("SELECT pid, role, status FROM peers WHERE name=?", (name,)).fetchone()
        if row:
            next_pid = pid if pid is not None else row["pid"]
            next_role = role if role is not None else row["role"]
            next_status = status if status is not None else row["status"]
            db.execute(
                "UPDATE peers SET pid=?, role=?, status=?, last_seen=? WHERE name=?",
                (next_pid, next_role, next_status, now, name),
            )
        else:
            db.execute(
                "INSERT INTO peers(name, pid, role, status, last_seen) VALUES(?,?,?,?,?)",
                (name, pid, inferred_role, status or "online", now),
            )

def verify_token(token, db_path):
    with get_db(db_path) as db:
        row = db.execute("SELECT name FROM users WHERE token=?", (token,)).fetchone()
    if not row: raise HTTPException(401, "invalid token")
    return row["name"]

@app.on_event("startup")
def startup():
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    load_boards_if_changed()

@app.post("/register")
def register(request: Request, name=Body(..., embed=True), pid: int = Body(None, embed=True), role: str = Body(None, embed=True)):
    token = uuid.uuid4().hex[:16]
    try:
        with get_db(_db(request)) as db:
            db.execute("INSERT INTO users VALUES(?,?,?)", (token, name, time.time()))
    except sqlite3.IntegrityError:
        with get_db(_db(request)) as db:
            row = db.execute("SELECT token FROM users WHERE name=?", (name,)).fetchone()
        _upsert_peer(_db(request), name, pid=pid, role=role)
        return {"token": row["token"], "name": name}
    _upsert_peer(_db(request), name, pid=pid, role=role)
    return {"token": token, "name": name}

@app.post("/heartbeat")
def heartbeat(request: Request, name: str = Body(...), pid: int = Body(None), role: str = Body(None)):
    db_path = _db(request)
    with get_db(db_path) as db:
        row = db.execute("SELECT status FROM peers WHERE name=?", (name,)).fetchone()
    if row and row["status"] == "stopped":
        _upsert_peer(db_path, name, pid=pid, role=role, status="stopped")
        return {"ok": True, "stop": True}
    _upsert_peer(db_path, name, pid=pid, role=role, status="online")
    return {"ok": True, "stop": False}

@app.get("/peers")
def get_peers(request: Request):
    with get_db(_db(request)) as db:
        rows = db.execute("SELECT name, pid, role, status, last_seen FROM peers ORDER BY role ASC, name ASC").fetchall()
    return [dict(r) for r in rows]

@app.post("/peers/{peer_name}/stop")
def stop_peer(request: Request, peer_name: str):
    db_path = _db(request)
    _upsert_peer(db_path, peer_name, status="stopped")
    with get_db(db_path) as db:
        row = db.execute("SELECT pid FROM peers WHERE name=?", (peer_name,)).fetchone()
    pid = row["pid"] if row else None
    return {"ok": True, "name": peer_name, "pid": pid, "status": "stopped"}

@app.post("/shutdown")
def shutdown_board(request: Request):
    db_path = _db(request)
    with get_db(db_path) as db:
        db.execute("UPDATE peers SET status='stopped'")
    Thread(target=lambda: (time.sleep(0.25), os._exit(0)), daemon=True).start()
    return {"ok": True, "shutting_down": True}

@app.post("/post")
def create_post(request: Request, token=Body(...), content=Body(...)):
    author = verify_token(token, _db(request))
    with get_db(_db(request)) as db:
        cur = db.execute("INSERT INTO posts(author,content,created_at) VALUES(?,?,?)",
                         (author, content, time.time()))
        post_id = cur.lastrowid
    _T[0]=time.time()
    return {"id": post_id, "author": author}

@app.get("/poll")
def poll(request: Request, since_id=Query(0), limit=Query(50)):
    with get_db(_db(request)) as db:
        rows = db.execute("SELECT id,author,content,created_at FROM posts WHERE id>? ORDER BY id LIMIT ?",
                          (since_id, limit)).fetchall()
    return [dict(r) for r in rows]

@app.get("/count")
def count_posts(request: Request, author=Query(None)):
    with get_db(_db(request)) as db:
        q, p = ("SELECT COUNT(*) c FROM posts WHERE author=?", (author,)) if author else ("SELECT COUNT(*) c FROM posts", ())
        return {"total": db.execute(q, p).fetchone()["c"]}

@app.get("/authors")
def get_authors(request: Request):
    with get_db(_db(request)) as db:
        return [r["author"] for r in db.execute("SELECT DISTINCT author FROM posts ORDER BY author").fetchall()]

@app.get("/posts")
def get_posts(request: Request, author=Query(None), limit=Query(50), offset=Query(0)):
    with get_db(_db(request)) as db:
        if author:
            rows = db.execute("SELECT id,author,content,created_at FROM posts WHERE author=? ORDER BY id DESC LIMIT ? OFFSET ?",
                              (author, limit, offset)).fetchall()
        else:
            rows = db.execute("SELECT id,author,content,created_at FROM posts ORDER BY id DESC LIMIT ? OFFSET ?",
                              (limit, offset)).fetchall()
    return [dict(r) for r in rows]

@app.post("/file/upload")
def upload_file(request: Request, token=Body(...), file: UploadFile = File(...)):
    verify_token(token, _db(request))
    rand_id = uuid.uuid4().hex[:6]
    safe_name = os.path.basename(file.filename)
    dest = os.path.join(UPLOAD_DIR, rand_id)
    os.makedirs(dest, exist_ok=True)
    with open(os.path.join(dest, safe_name), "wb") as f:
        f.write(file.file.read())
    return {"ref": f"{rand_id}/{safe_name}"}

@app.get("/file/{rand_id}/{filename}")
def download_file(rand_id: str, filename: str):
    path = os.path.join(UPLOAD_DIR, rand_id, os.path.basename(filename))
    if not os.path.exists(path):
        raise HTTPException(404, "not found")
    return FileResponse(path, filename=filename)

if __name__ == "__main__":
    import argparse, uvicorn
    p = argparse.ArgumentParser(); p.add_argument("--cwd"); p.add_argument("--port", type=int, default=58800); p.add_argument("--key")
    a = p.parse_args();
    if a.cwd: os.chdir(a.cwd)
    if a.key: BOARDS_FILE = None; BOARDS.clear(); BOARDS[a.key] = {"name": "default", "db": f"{a.key}.db"}; Thread(target=lambda:[time.sleep(3600) or time.time()-_T[0]>172800 and os._exit(0) for _ in iter(int,1)],daemon=True).start()
    uvicorn.run(app, host="0.0.0.0", port=a.port)