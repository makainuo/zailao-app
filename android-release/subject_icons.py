"""Render project-owned subject marks into Android alpha masks. Run after SVG changes."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
with sync_playwright() as engine:
    browser=engine.chromium.launch(channel='msedge')
    page=browser.new_page(viewport={'width':192,'height':192})
    for path in sorted((root.parent/'fuyan/web/brand/subjects').glob('*.svg')):
        if path.stem in ('default','cardiovascular','hematology','neurology'):continue
        page.set_content('<style>body{margin:0}svg{width:100%;height:100%}</style>'+path.read_text(encoding='utf8'))
        page.screenshot(path=root/'src/main/res/drawable-nodpi'/('subject_'+path.stem+'.png'),omit_background=True)
    browser.close()
