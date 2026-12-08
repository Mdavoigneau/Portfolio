#!/usr/bin/env python3
"""Build the résumé PDF and its Markdown twin from the web page.

public/resume.html is the only place the résumé's words live. This script reads it and writes:

  - build/meta.tex and build/content.tex, which XeLaTeX typesets through resume.tex into
    public/Matteo-Davoigneau-Resume.pdf
  - public/resume.md, the Markdown twin that agents read

Then it reads the PDF back the way a screener's parser does, and fails on anything a parser
would trip on: words missing from the PDF or added to it, letter-spaced text, fonts without a
Unicode map, an em dash.

Needs Python 3.9+ and XeLaTeX (BasicTeX or TeX Live). The read-back needs pdftotext, pdffonts
and pdfinfo (poppler). Run it from anywhere: npm run resume
"""
from __future__ import annotations

import collections
import re
import shutil
import subprocess
import sys
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PAGE = ROOT / "public" / "resume.html"
PDF = ROOT / "public" / "Matteo-Davoigneau-Resume.pdf"
TWIN = ROOT / "public" / "resume.md"
BUILD = HERE / "build"
SITE = "https://davoigneau.com"
WEB_PAGE = f"{SITE}/resume"
PDF_URL = f"{SITE}/{PDF.name}"

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


# ── Reading the page ────────────────────────────────────────────────────────────────────


class Node:
    def __init__(self, tag: str, attrs=None, parent: "Node | None" = None):
        self.tag = tag
        self.attrs = dict(attrs or {})
        self.children: list = []
        self.parent = parent

    def has(self, cls: str) -> bool:
        return cls in (self.attrs.get("class") or "").split()

    def walk(self):
        for c in self.children:
            if isinstance(c, Node):
                yield c
                yield from c.walk()

    def all(self, tag: str | None = None, cls: str | None = None) -> list["Node"]:
        return [n for n in self.walk() if (tag is None or n.tag == tag) and (cls is None or n.has(cls))]

    def one(self, tag: str | None = None, cls: str | None = None) -> "Node":
        found = self.all(tag, cls)
        if len(found) != 1:
            sys.exit(f"resume.html: expected one <{tag or '*'} class='{cls or ''}'> here, found {len(found)}")
        return found[0]

    def first(self, tag: str | None = None, cls: str | None = None) -> "Node | None":
        found = self.all(tag, cls)
        return found[0] if found else None

    def text(self) -> str:
        return squash(raw_text(self.children))


def raw_text(children) -> str:
    out = []
    for c in children:
        if isinstance(c, str):
            out.append(c)
        elif c.tag == "br":
            out.append("\n")
        else:
            out.append(raw_text(c.children))
    return "".join(out)


def squash(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


class TreeBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("#root")
        self.cur = self.root

    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs, self.cur)
        self.cur.children.append(node)
        if tag not in VOID:
            self.cur = node

    def handle_startendtag(self, tag, attrs):
        self.cur.children.append(Node(tag, attrs, self.cur))

    def handle_endtag(self, tag):
        n = self.cur
        while n is not self.root and n.tag != tag:
            n = n.parent
        if n is not self.root:
            self.cur = n.parent

    def handle_data(self, data):
        if self.cur.tag not in ("style", "script"):
            self.cur.children.append(data)


def split_at_br(children) -> list[list]:
    """The contact block's lines: its children cut at each <br>."""
    lines, cur = [], []
    for c in children:
        if isinstance(c, Node) and c.tag == "br":
            lines.append(cur)
            cur = []
        elif isinstance(c, str) and "\n" in c and not c.strip():
            continue
        else:
            cur.append(c)
    lines.append(cur)
    return [line for line in lines if squash(raw_text(line))]


def read_page() -> dict:
    tb = TreeBuilder()
    tb.feed(PAGE.read_text(encoding="utf-8"))
    root = tb.root
    hero = root.one("header", "hero")
    page = {
        "eyebrow": hero.one("p", "eyebrow").text(),
        "name": hero.one("h1", "name").text(),
        "role": hero.one("p", "role").text(),
        "contact": split_at_br(hero.one("div", "contact").children),
        "pitch": hero.one("p", "pitch"),
        "focus": [p.text() for p in hero.one("div", "focus").all("span", "pill")],
        "sections": [],
    }
    for sec in root.one("main").all("section"):
        top = sec.one("div", "sectop")
        meta = top.first("span", "meta")
        s = {"title": top.one("h2").text(), "note": meta.text() if meta else "", "kind": None, "items": []}
        if sec.all("article", "card"):
            s["kind"] = "cards"
            for c in sec.all("article", "card"):
                pills = c.one("div", "cardfoot").all("span", "pill")
                s["items"].append({
                    "title": c.one("h3").text(),
                    "context": c.one("span", "cat").text(),
                    "measure": " · ".join(p.text() for p in pills if p.has("pill-metric")),
                    "what": c.one("p"),
                    "tags": [p.text() for p in pills if not p.has("pill-metric")],
                })
        elif sec.all("div", "tgroup"):
            s["kind"] = "tools"
            for g in sec.all("div", "tgroup"):
                pills = [p.text() for p in g.all("span", "pill")]
                lines = [p.text() for p in g.all("p", "langline")]
                s["items"].append({"label": g.one("span", "tlabel").text(), "items": pills or lines, "prose": not pills})
        else:
            s["kind"] = "entries"
            for e in sec.all("div", "entry"):
                head = e.one("div", "etitle")
                org = head.first("span", "eorg")
                title = squash(raw_text([c for c in head.children if c is not org]))
                grades = e.first("div", "edu-grades")
                s["items"].append({
                    "title": title,
                    "org": re.sub(r"^[·\s]+", "", org.text()) if org else "",
                    "dates": e.one("div", "edate").text(),
                    "bullets": e.all("li"),
                    "honours": [p.text() for p in e.all("span", "pill")],
                    "grades": grades.text() if grades else "",
                })
        page["sections"].append(s)
    return page


def page_words() -> list[str]:
    """Every word a reader of the page sees, minus the download button and the footer."""
    tb = TreeBuilder()
    tb.feed(PAGE.read_text(encoding="utf-8"))
    body = tb.root.one("body")
    kept = [c for c in body.walk() if c.tag in ("header", "main") and c.parent.has("page")]
    return words(" ".join(spaced_text(n.children) for n in kept))


def spaced_text(children) -> str:
    """Text with a space at every tag edge, as the eye reads pills and columns apart."""
    return "".join(c if isinstance(c, str) else f" {spaced_text(c.children)} " for c in children)


def words(s: str) -> list[str]:
    return re.findall(r"\w+", unicodedata.normalize("NFKC", s))


# ── LaTeX ───────────────────────────────────────────────────────────────────────────────

TEX = {
    "\\": r"\textbackslash{}", "{": r"\{", "}": r"\}", "$": r"\$", "&": r"\&", "#": r"\#",
    "^": r"\textasciicircum{}", "_": r"\_", "%": r"\%", "~": r"\textasciitilde{}", " ": "~",
}


def tex(s: str) -> str:
    return "".join(TEX.get(ch, ch) for ch in s)


def tex_inline(children) -> str:
    out = []
    for c in children:
        if isinstance(c, str):
            out.append(tex(c))
        elif c.tag in ("b", "strong"):
            out.append(r"\textbf{" + tex_inline(c.children) + "}")
        elif c.tag in ("em", "i"):
            out.append(r"\emph{" + tex_inline(c.children) + "}")
        elif c.tag == "a":
            href = c.attrs.get("href", "").replace("%", r"\%").replace("#", r"\#")
            out.append(r"\href{" + href + "}{" + tex_inline(c.children) + "}")
        elif c.tag == "br":
            out.append(" ")
        else:
            out.append(tex_inline(c.children))
    return squash("".join(out))


def write_tex(page: dict) -> None:
    keywords = [i for s in page["sections"] if s["kind"] == "tools" for g in s["items"] if not g["prose"] for i in g["items"]]
    meta = [
        "% Written by build.py from public/resume.html. Do not edit: edit the page and rebuild.",
        r"\hypersetup{",
        "  pdftitle={" + tex(f"{page['name']} – Résumé") + "},",
        "  pdfauthor={" + tex(page["name"]) + "},",
        "  pdfsubject={" + tex(f"Résumé: {page['eyebrow']}") + "},",
        "  pdfkeywords={" + tex(", ".join(keywords)) + "},",
        "}",
    ]
    out = [
        "% Written by build.py from public/resume.html. Do not edit: edit the page and rebuild.",
        r"\Header{" + tex(page["name"]) + "}{" + tex(page["eyebrow"]) + "}{" + tex(page["role"]) + "}{"
        + r" \Dot ".join(tex_inline(line) for line in page["contact"]) + "}",
        r"\Pitch{" + tex_inline(page["pitch"].children) + "}",
        r"\Focus{" + r" \Dot ".join(tex(f) for f in page["focus"]) + "}",
    ]
    for s in page["sections"]:
        out.append("")
        out.append(r"\Section{" + tex(s["title"]) + "}")
        if s["note"]:
            out.append(r"\SectionNote{" + tex(s["note"]) + "}")
        if s["kind"] == "entries":
            for e in s["items"]:
                out.append(r"\Entry{" + tex(e["title"]) + "}{" + tex(e["org"]) + "}{" + tex(e["dates"]) + "}")
                if e["bullets"]:
                    out.append(r"\begin{Bullets}")
                    out += [r"  \item " + tex_inline(li.children) for li in e["bullets"]]
                    out.append(r"\end{Bullets}")
                if e["honours"]:
                    out.append(r"\Detail{" + r" \Dot ".join(tex(h) for h in e["honours"]) + "}")
                if e["grades"]:
                    out.append(r"\Detail{" + tex(e["grades"]) + "}")
        elif s["kind"] == "cards":
            for c in s["items"]:
                out.append(
                    r"\Project{" + tex(c["title"]) + "}{" + tex(c["context"]) + "}{" + tex(c["measure"]) + "}{"
                    + tex_inline(c["what"].children) + "}{" + r" \Dot ".join(tex(t) for t in c["tags"]) + "}"
                )
        else:
            for g in s["items"]:
                if g["prose"]:  # lines of prose, one per line as on the page
                    first, *rest = g["items"]
                    out.append(r"\SkillRow{" + tex(g["label"]) + "}{" + tex(first) + "}")
                    out += [r"\SkillMore{" + tex(line) + "}" for line in rest]
                else:
                    out.append(r"\SkillRow{" + tex(g["label"]) + "}{" + tex(", ".join(g["items"])) + "}")
    BUILD.mkdir(exist_ok=True)
    (BUILD / "meta.tex").write_text("\n".join(meta) + "\n", encoding="utf-8")
    (BUILD / "content.tex").write_text("\n".join(out) + "\n", encoding="utf-8")


def typeset() -> None:
    xelatex = shutil.which("xelatex") or "/Library/TeX/texbin/xelatex"
    if not Path(xelatex).exists():
        sys.exit("xelatex not found: install BasicTeX or TeX Live")
    cmd = [xelatex, "-interaction=nonstopmode", "-halt-on-error", "-output-directory=build", "resume.tex"]
    run = subprocess.run(cmd, cwd=HERE, capture_output=True, text=True, errors="replace")
    log = (BUILD / "resume.log").read_text(errors="replace") if (BUILD / "resume.log").exists() else run.stdout
    if run.returncode != 0:
        sys.exit("XeLaTeX failed:\n" + "\n".join(log.splitlines()[-40:]))
    for warning in re.findall(r"^(Overfull \\hbox.*)$", log, flags=re.M):
        print("  warning:", warning)
    shutil.copyfile(BUILD / "resume.pdf", PDF)


# ── Markdown ────────────────────────────────────────────────────────────────────────────


def md(s: str) -> str:
    return re.sub(r"([*_`\[\]])", r"\\\1", s)


def md_inline(children) -> str:
    out = []
    for c in children:
        if isinstance(c, str):
            out.append(md(c))
        elif c.tag in ("b", "strong", "em", "i"):
            mark = "**" if c.tag in ("b", "strong") else "*"
            inner = squash(md_inline(c.children))
            out.append(f"{mark}{inner}{mark}")
        elif c.tag == "a":
            out.append(f"[{squash(md_inline(c.children))}]({c.attrs.get('href', '')})")
        elif c.tag == "br":
            out.append(" ")
        else:
            out.append(md_inline(c.children))
    return squash("".join(out))


def contact_label(line) -> str:
    href = next((c.attrs.get("href", "") for c in line if isinstance(c, Node) and c.tag == "a"), "")
    if href.startswith("mailto:"):
        return "Email"
    if href.startswith("http"):
        return "Website"
    return "Phone" if re.fullmatch(r"[\d\s()+]+", squash(raw_text(line))) else "Location"


def write_twin(page: dict) -> None:
    out = [
        f"# {md(page['name'])}",
        "",
        f"{md(page['eyebrow'])}. {md(page['role'])}",
        "",
        *[f"- {contact_label(line)}: {md_inline(line)}" for line in page["contact"]],
        f"- This résumé as a web page: {WEB_PAGE}",
        f"- As a PDF: {PDF_URL}",
        "",
        md_inline(page["pitch"].children),
        "",
        "Focus: " + " · ".join(md(f) for f in page["focus"]),
    ]
    for s in page["sections"]:
        out += ["", f"## {md(s['title'])}"]
        if s["note"]:
            out += ["", md(s["note"]) + "."]
        if s["kind"] == "entries":
            for e in s["items"]:
                heading = md(e["title"]) + (f" · {md(e['org'])}" if e["org"] else "")
                out += ["", f"### {heading}", "", " · ".join([md(e["dates"]), *map(md, e["honours"])])]
                if e["bullets"]:
                    out += [""] + [f"- {md_inline(li.children)}" for li in e["bullets"]]
                if e["grades"]:
                    out += ["", md(e["grades"])]
        elif s["kind"] == "cards":
            for c in s["items"]:
                out += [
                    "", f"### {md(c['title'])}", "",
                    " · ".join(x for x in (md(c["context"]), md(c["measure"])) if x), "",
                    md_inline(c["what"].children), "",
                    " · ".join(md(t) for t in c["tags"]),
                ]
        else:
            out += [""] + [f"- {md(g['label'])}: {md(('; ' if g['prose'] else ', ').join(g['items']))}" for g in s["items"]]
    TWIN.write_text("\n".join(out) + "\n", encoding="utf-8")


# ── Reading the PDF back, as a screener would ──────────────────────────────────────────


def tool(name: str, *args: str) -> str:
    exe = shutil.which(name)
    if not exe:
        sys.exit(f"{name} not found: install poppler (brew install poppler) to check the PDF")
    return subprocess.run([exe, *args], capture_output=True, text=True, errors="replace", check=True).stdout


def check(page: dict) -> list[str]:
    problems = []
    text = tool("pdftotext", "-enc", "UTF-8", str(PDF), "-")
    lines = [squash(line) for line in text.splitlines() if line.strip()]

    if not lines or lines[0] != page["name"]:
        problems.append(f"the PDF's first line should be the name, not {lines[0]!r}" if lines else "the PDF has no text")
    for s in page["sections"]:
        if s["title"] not in lines:
            problems.append(f"section heading {s['title']!r} is not a line of its own")

    want, got = collections.Counter(page_words()), collections.Counter(words(text))
    missing, extra = want - got, got - want
    if missing:
        problems.append("words on the page but not in the PDF: " + ", ".join(sorted(missing.elements())))
    if extra:
        problems.append("words in the PDF but not on the page: " + ", ".join(sorted(extra.elements())))

    spaced = [line for line in lines if re.search(r"(?<!\w)(?:\w ){4,}\w(?!\w)", line)]
    if spaced:
        problems.append("letter-spaced text a parser would split: " + " | ".join(spaced[:3]))

    for path, body in ((PAGE, PAGE.read_text(encoding="utf-8")), (TWIN, TWIN.read_text(encoding="utf-8")), (PDF, text)):
        if "\u2014" in body or "&mdash;" in body:
            problems.append(f"{path.name} has an em dash")

    fonts = tool("pdffonts", str(PDF)).splitlines()[2:]
    for row in fonts:
        cols = row.split()
        if len(cols) >= 5 and (cols[-5] != "yes" or cols[-3] != "yes"):
            problems.append(f"font not embedded with a Unicode map: {cols[0]}")
    return problems


def main() -> None:
    page = read_page()
    write_tex(page)
    write_twin(page)
    typeset()
    pages = re.search(r"^Pages:\s+(\d+)", tool("pdfinfo", str(PDF)), flags=re.M)
    problems = check(page)
    print(f"{PDF.relative_to(ROOT)}: {pages.group(1) if pages else '?'} pages")
    print(f"{TWIN.relative_to(ROOT)}: written")
    if problems:
        print("\nThe PDF would not read back cleanly:")
        for p in problems:
            print("  -", p)
        sys.exit(1)
    print("Read back like a screener: same words as the page, headings intact, fonts mapped.")


if __name__ == "__main__":
    main()
