"""Optional Chromium layout regression; no network or hardware needed.
Install playwright and Chromium, then run:
  python tests/p1_browser.py
For an existing compatible Chromium executable, set CHROMIUM_EXECUTABLE.
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parents[1] / "Packing.html").as_uri()

def check_reset(page):
    page.goto(URL + "#p4-m16")
    for selector in ("label.check-item", "#ckReset", "#ckProtoBtn"):
        item = page.locator(selector).first
        item.scroll_into_view_if_needed()
        assert item.evaluate("""e => {
          const r=e.getBoundingClientRect();
          return r.left>=0 && r.right<=innerWidth &&
            [r.left+2,r.right-2,(r.left+r.right)/2].every(x =>
              document.elementFromPoint(x,(r.top+r.bottom)/2)?.closest(
                e.tagName==='LABEL'?'label.check-item':'button')===e);
        }"""), f"clipped/unreachable {selector}"
    page.locator("label.check-item").first.click()
    assert "1 из 15" in page.locator("#ckCnt").inner_text()
    page.locator("#ckProtoBtn").click()
    assert page.locator("#ckProto").is_visible()
    page.locator("#ckReset").click()
    assert "0 из 15" in page.locator("#ckCnt").inner_text()
    assert not page.locator("#ckProto").is_visible()

def check_pallet(page):
    page.goto(URL + "#p3-m10")
    for preset,pallet,count in [(2,"1200x1000",2),(2,"1200x800",1),
                                (1,"1200x1000",2),(1,"1200x800",2)]:
        page.locator(f'[data-ppre="{preset}"]').click()
        page.locator("#plPallet").select_option(pallet+"|1500")
        assert page.locator("#plLayer").inner_text().split()[0] == str(count)
        assert "без свеса" in page.locator("#plVerdict").inner_text()
        assert page.locator("#plSvg svg rect.fS").count() == count
        assert page.locator("#plSvg svg").evaluate("""svg => {
            const v=svg.viewBox.baseVal;
            return [...svg.querySelectorAll('rect')].every(r=>{
              const b=r.getBBox();
              return b.x>=v.x+1 && b.y>=v.y+1 &&
                b.x+b.width<=v.x+v.width-1 && b.y+b.height<=v.y+v.height-1;
            });
        }"""), f"clipped geometry {preset}/{pallet}"

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE"),
        args=["--disable-dev-shm-usage"])
    for width in (320,360,768,1440):
        for theme in ("light","dark"):
            with browser.new_context(viewport={"width":width,"height":900},
                    color_scheme=theme,offline=True,reduced_motion="reduce") as context:
                page=context.new_page()
                check_reset(page)
                check_pallet(page)
                print(f"PASS {width}px {theme}: reset, protocol, pallet geometry")
    browser.close()
