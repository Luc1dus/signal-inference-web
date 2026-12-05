#!/usr/bin/env python3
"""Signal Inference website build helper.

  python3 -I tools/build.py check              # Czech copy: no line break after one-letter words
  python3 -I tools/build.py preview  OUT_DIR   # static site folder with a visible operator placeholder
  python3 -I tools/build.py artifact OUT_HTML  # one self-contained HTML file (fonts inlined)

The published site replaces __OPERATOR__ with the operator name.
"""
import base64, pathlib, re, shutil, sys

V2 = pathlib.Path(__file__).resolve().parent.parent
TPL = V2 / "index.template.html"
PENDING = "[operator name pending]"


def nb(s):  # Czech: no line break after one-letter words (same rule as agent.js nbsp)
    rx = re.compile(r"(^|[\s(„])([kvszouaiKVSZOUAI])\s+")
    return rx.sub("\\1\\2 ", rx.sub("\\1\\2 ", s))


def check():  # Czech copy in the template: a one-letter word must be followed by &nbsp;, not a plain space
    s = TPL.read_text(encoding="utf-8")
    bad = []
    for m in re.finditer(r'<span data-lang="cs" lang="cs">(.*?)</span>', s):
        txt = re.sub(r"<[^>]+>", " ", m.group(1))
        if nb(txt) != txt:
            bad.append(txt.strip()[:90])
    for b in bad:
        print("nbsp missing:", b)
    print("czech line-break check:", "%d problem(s)" % len(bad) if bad else "ok")
    return not bad


def preview(out):
    out = pathlib.Path(out)
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(V2, out, ignore=shutil.ignore_patterns("tools", "*.bak-*", "index.template.html"))
    s = TPL.read_text(encoding="utf-8").replace("__OPERATOR__", PENDING)
    (out / "index.html").write_text(s, encoding="utf-8")
    print("preview at", out)


def artifact(out_html):
    s = TPL.read_text(encoding="utf-8").replace("__OPERATOR__", PENDING)
    css = (V2 / "assets/site.css").read_text(encoding="utf-8")

    def font(m):
        f = V2 / "assets" / m.group(1)
        return 'url("data:font/woff2;base64,%s")' % base64.b64encode(f.read_bytes()).decode()

    css = re.sub(r'url\("(fonts/[^"]+\.woff2)"\)', font, css)
    js = {n: (V2 / "assets" / n).read_text(encoding="utf-8") for n in ("lang.js", "solid.js", "agent.js", "page.js")}
    body = s[s.index("<body>") + len("<body>"): s.index("</body>")]
    page = ("<title>Signal Inference</title>\n"
            '<meta name="color-scheme" content="dark">\n'
            "<style>\n" + css + "\n</style>\n"
            "<script>\n" + js["lang.js"] + "\n</script>\n"
            + body +
            "<script>\n" + js["solid.js"] + "\n</script>\n"
            "<script>\n" + js["agent.js"] + "\n</script>\n"
            "<script>\n" + js["page.js"] + "\n</script>\n")
    pathlib.Path(out_html).parent.mkdir(parents=True, exist_ok=True)
    pathlib.Path(out_html).write_text(page, encoding="utf-8")
    print("artifact page", out_html, "%.0f KB" % (len(page.encode()) / 1024))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "check":
        sys.exit(0 if check() else 1)
    elif cmd == "preview":
        preview(sys.argv[2])
    elif cmd == "artifact":
        artifact(sys.argv[2])
    else:
        sys.exit(__doc__)
