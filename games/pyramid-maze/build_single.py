"""画像と音源を内蔵した単体HTMLと、分割版が読む音源データを作ります。"""
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "takumi-neko-pyramid-maze.html"
SOUNDS = {
    "music": "sleeping-corridor.mp3",
    "item": "maou_se_8bit03.mp3",
    "key": "maou_se_onepoint08.mp3",
    "hit": "maou_se_onepoint05.mp3",
    "goal": "maou_se_jingle06.mp3",
}


def inline_script(match):
    content = (ROOT / match[1]).read_text(encoding="utf-8")
    return "<script>\n" + content + "\n</script>"


def inline_image(match):
    asset = ROOT / match[2]
    media_type = {".png": "image/png", ".webp": "image/webp"}[asset.suffix]
    encoded = base64.b64encode(asset.read_bytes()).decode("ascii")
    return f'{match[1]}="data:{media_type};base64,{encoded}"'


def build():
    # file:// で開いた場合にも音源を読めるよう、MP3をJS経由で渡す。
    bank = {
        name: base64.b64encode((ROOT / "assets" / "audio" / filename).read_bytes()).decode("ascii")
        for name, filename in SOUNDS.items()
    }
    (ROOT / "assets" / "sound-bank.js").write_text(
        "const PYRAMID_AUDIO = " + json.dumps(bank, indent=2) + ";\n", encoding="utf-8"
    )
    page = (ROOT / "index.html").read_text(encoding="utf-8")
    style = (ROOT / "style.css").read_text(encoding="utf-8")
    page = page.replace('<link rel="stylesheet" href="style.css">', "<style>\n" + style + "\n</style>")
    page = re.sub(r'<script src="([^"]+[.]js)"></script>', inline_script, page)
    page = re.sub(r'(src|href)="(assets/[^"]+[.](?:png|webp))"', inline_image, page)
    OUTPUT.write_text(page, encoding="utf-8")
    print(OUTPUT.name)


if __name__ == "__main__":
    build()
