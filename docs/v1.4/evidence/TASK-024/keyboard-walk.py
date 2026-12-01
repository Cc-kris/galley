from playwright.sync_api import sync_playwright
import json

def fi(pg):
    return pg.evaluate("""() => { const el=document.activeElement; if(!el) return null;
      return { tag:el.tagName.toLowerCase(), role:el.getAttribute('role')||'',
               name:(el.getAttribute('aria-label')||el.getAttribute('title')||(el.innerText||'').trim()).slice(0,45) }; }""")

out={}
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":1440,"height":900})
    pg.goto("http://localhost:5199", wait_until="load", timeout=30000); pg.wait_for_timeout(800)

    # A. composer mode menu
    pg.click('button[aria-label^="Mode:"]', timeout=8000); pg.wait_for_timeout(400)
    items = pg.evaluate("()=>[...document.querySelectorAll('[role=menuitem],[role=menuitemradio],[role=option],[role=radio]')].map(e=>e.innerText.trim().slice(0,24))")
    seq=[]
    for _ in range(len(items)+3 if items else 8):
        pg.keyboard.press("Tab"); pg.wait_for_timeout(45)
        f=fi(pg)
        if f: seq.append(f["name"] or f["tag"])
    box = pg.evaluate("()=>{const m=document.querySelector('[role=menu]');return m?m.getBoundingClientRect():null}")
    inside = pg.evaluate("""()=>{const m=document.querySelector('[role=menu]');if(!m)return null;
        return m.contains(document.activeElement);}""")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(350)
    out["composer.modes"]={"items":len(items),"item_labels":items[:6],
        "tab_seq":seq[:10],"focus_stayed_in_menu":inside,
        "esc_closed": pg.evaluate("()=>!document.querySelector('[role=menu]')")}

    # B. settings shell + two panes
    pg.click('button[aria-label="Open Settings"]', timeout=8000)
    pg.wait_for_selector('[role="dialog"]', timeout=8000); pg.wait_for_timeout(350)
    def pane(name):
        pg.get_by_role("button", name=name, exact=True).first.click(timeout=6000); pg.wait_for_timeout(400)
        seq=[]
        for _ in range(10):
            pg.keyboard.press("Tab"); pg.wait_for_timeout(35)
            f=fi(pg)
            if f: seq.append(f["name"] or f["tag"])
        return {"tab_seq":seq, "focus_in_dialog": pg.evaluate("()=>{const d=document.querySelector('[role=dialog]');return d?d.contains(document.activeElement):null}")}
    out["settings.Channels"]=pane("Channels")
    out["settings.Device Mesh"]=pane("Device Mesh")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(450)
    out["settings.shell"]={"esc_closed": pg.evaluate("()=>!document.querySelector('[role=dialog]')")}
    print(json.dumps(out, indent=2, ensure_ascii=False))
    b.close()
