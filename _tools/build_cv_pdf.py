"""Build the CV PDF from the web CV (assets/cv/Adarsh_Kumar_CV.html) with ReportLab,
in the same look as the earlier PDF. Usage (needs reportlab): python3 _tools/build_cv_pdf.py assets/cv/Adarsh_Kumar_CV.html assets/cv/Adarsh_Kumar_CV.pdf"""
import re, sys, html
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, HRFlowable, KeepTogether

src, out = sys.argv[1], sys.argv[2]
doc_html = open(src, encoding="utf-8").read()
body = doc_html.split("<body>", 1)[1].split("</body>", 1)[0]

INK, MUTED, ACCENT = HexColor("#1a1a1a"), HexColor("#595959"), HexColor("#1a1a1a")  # plain black and grey, like the site
S = dict(
    name=ParagraphStyle("name", fontName="Times-Bold", fontSize=18, leading=22, alignment=1, textColor=INK),
    role=ParagraphStyle("role", fontName="Helvetica", fontSize=9.5, leading=12, alignment=1, textColor=ACCENT),
    contact=ParagraphStyle("contact", fontName="Helvetica", fontSize=7.5, leading=10, alignment=1, textColor=MUTED),
    h2=ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=8.5, leading=11, textColor=ACCENT, spaceBefore=9, spaceAfter=4),
    p=ParagraphStyle("p", fontName="Times-Roman", fontSize=8.8, leading=11.2, textColor=INK, spaceAfter=3),
    small=ParagraphStyle("small", fontName="Times-Roman", fontSize=7.8, leading=10, textColor=ACCENT, spaceAfter=3),
)

def inline(x):
    x = re.sub(r'\s*<a href="https://doi\.org/[^"]*">doi</a>', "", x)          # doi links are in the web version
    x = re.sub(r'<a href="([^"]*)"[^>]*>(.*?)</a>', r'<a href="\1" color="#1a1a1a">\2</a>', x, flags=re.S)  # keep links clickable
    x = re.sub(r'<span class="venue">(.*?)</span>', r"<i>\1</i>", x)
    x = re.sub(r'<span class="me">(.*?)</span>', r"\1", x)
    x = x.replace("<strong>", "<b>").replace("</strong>", "</b>")
    x = re.sub(r"<(?!/?(b|i|br|a)\b)[^>]+>", "", x)                            # drop other tags
    x = re.sub(r"(?<![\w./-])(\d{3,5})-(\d{2,5})(?!\w|\.\d|-)", r"\1 to \2", x)     # numeric ranges, as in the earlier PDF
    x = re.sub(r"\s+", " ", x).strip()
    return x.replace("<br>", "<br/>")

flow = []
hdr = re.search(r"<header>(.*?)</header>", body, re.S).group(1)
flow.append(Paragraph(inline(re.search(r"<h1>(.*?)</h1>", hdr).group(1)), S["name"]))
flow.append(Paragraph(inline(re.search(r'class="role">(.*?)</div>', hdr).group(1)), S["role"]))
flow.append(Paragraph(inline(re.search(r'class="contact">(.*?)</div>', hdr, re.S).group(1)), S["contact"]))
flow.append(Spacer(1, 4)); flow.append(HRFlowable(width="100%", thickness=0.8, color=INK, spaceAfter=4))

rest = body.split("</header>", 1)[1]
parts = re.split(r"<h2>(.*?)</h2>", rest)
for title, content in zip(parts[1::2], parts[2::2]):
    block = [Paragraph(html.unescape(re.sub(r"<[^>]+>", "", title)).upper().replace("&", "&amp;"), S["h2"])]
    items = []
    for m in re.finditer(r'<div class="entry">(.*?)\n</div>|<ol class="pubs">(.*?)</ol>|<p class="(tight|small)">(.*?)</p>', content, re.S):
        if m.group(1):
            e = m.group(1)
            t = inline(re.search(r'class="title">(.*?)</span>', e).group(1))
            d = re.search(r'class="date">(.*?)</span>', e)
            sub = re.search(r'class="sub">(.*?)</div>', e)
            head, _, rest_t = t.partition(", ")
            txt = f"<b>{head}</b>" + (f", {rest_t}" if rest_t else "") + (f" ({inline(d.group(1))})" if d else "") + "."
            if sub: txt += " " + inline(sub.group(1)).replace(" · ", ". ") + ("" if sub.group(1).rstrip().endswith(".") else ".")
            items.append(Paragraph(txt, S["p"]))
        elif m.group(2):
            for i, li in enumerate(re.findall(r"<li>(.*?)</li>", m.group(2), re.S), 1):
                items.append(Paragraph(f"{i}. {inline(li)}", S["p"]))
        else:
            items.append(Paragraph(inline(m.group(4)), S[m.group(3) if m.group(3) == "small" else "p"]))
    if "small" in content and items and "equal contribution" in content:   # footnote after the list, as before
        items.append(items.pop(0))
    flow.append(KeepTogether(block + items[:1])); flow.extend(KeepTogether([it]) for it in items[1:])

doc = SimpleDocTemplate(out, pagesize=A4, leftMargin=18*mm, rightMargin=18*mm, topMargin=16*mm, bottomMargin=16*mm,
                        title="Adarsh Kumar CV", author="Adarsh Kumar")
doc.build(flow)
