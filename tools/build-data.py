#!/usr/bin/env python3
"""Build slim student-facing JSON for the ReviseAI site from the content library.

Reads  ~/workspace/reviseai-content-library/  (override with $REVISEAI_CONTENT_LIBRARY
or argv[1]) and writes, relative to this repo:
  data/catalog.json                      every course (incl. not-offered, flagged)
  data/<level>/<slug>.json               one slim core per subject (shipped once)
  data/overlays/<level>/<board>/<slug>.json   slim board overlay per offered course

Schemas in the library are heterogeneous (flashcards/questions top-level and/or
nested in units/topics/content_areas, duplicated). This normaliser walks each
knowledge-base.json, dedupes by front/stem, and emits one shape. gaps[] and
other internal fields are omitted from student-facing data. Spec codes are
copied from the library only — never invented (null when absent).
"""
import json
import os
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
LIB = Path(sys.argv[1] if len(sys.argv) > 1 else
           os.environ.get("REVISEAI_CONTENT_LIBRARY", REPO.parent / "reviseai-content-library"))
DATA = REPO / "data"

BOARDS = [("aqa", "AQA"), ("pearson-edexcel", "Pearson Edexcel"),
          ("ocr", "OCR"), ("wjec-eduqas", "WJEC Eduqas")]
LEVELS = [("GCSE", "gcse"), ("A-Level", "a-level")]


def load(p):
    try:
        return json.loads(Path(p).read_text())
    except Exception:
        return None


def text(v, cap=4000):
    """Flatten str/list/dict into readable text."""
    if v is None:
        return ""
    if isinstance(v, str):
        return v.strip()[:cap]
    if isinstance(v, (int, float, bool)):
        return str(v)
    if isinstance(v, list):
        return "\n".join(t for t in (text(x, cap) for x in v) if t)[:cap]
    if isinstance(v, dict):
        parts = []
        for k, x in v.items():
            t = text(x, cap)
            if t:
                parts.append(f"{k}: {t}" if not isinstance(x, (dict, list)) else t)
        return "\n".join(parts)[:cap]
    return str(v)[:cap]


def text_list(v, cap=1200):
    if isinstance(v, list):
        return [t for t in (text(x, cap) for x in v) if t]
    t = text(v, cap)
    return [t] if t else []


def walk(o):
    if isinstance(o, dict):
        yield o
        for v in o.values():
            yield from walk(v)
    elif isinstance(o, list):
        for v in o:
            yield from walk(v)


def norm_key(s):
    return re.sub(r"\W+", " ", str(s).lower()).strip()


def collect_cards(doc):
    seen, out = {}, []
    for o in walk(doc):
        front, back = o.get("front"), o.get("back")
        if isinstance(front, str) and isinstance(back, str) and front.strip() and back.strip():
            k = norm_key(front)
            topic = o.get("topic") or o.get("subtopic") or o.get("content_area") or o.get("unit") or ""
            card = {"front": front.strip(), "back": back.strip(), "topic": text(topic, 120)}
            if k in seen:
                # Nested seeds carry no topic and are walked first; a later
                # duplicate with a topic must win or topic metadata is lost
                # (GCSE Biology blank topics, audit 21 Dec 2026).
                if card["topic"] and not out[seen[k]]["topic"]:
                    out[seen[k]] = card
                continue
            seen[k] = len(out)
            out.append(card)
    return out


def collect_questions(doc):
    seen, out = {}, []
    for o in walk(doc):
        stem = o.get("stem") or o.get("prompt") or o.get("question")
        if isinstance(stem, str) and stem.strip() and "marking_points" in o:
            k = norm_key(stem)
            topic = o.get("topic") or o.get("subtopic") or o.get("content_area") or o.get("unit") or ""
            q = {
                "stem": stem.strip(),
                "type": text(o.get("type"), 60),
                "marks": o.get("marks") if isinstance(o.get("marks"), (int, float)) else None,
                "markingPoints": text_list(o.get("marking_points")),
                "modelAnswer": text(o.get("model_answer_outline") or o.get("model_answer")),
                "topic": text(topic, 120),
            }
            if k in seen:
                if q["topic"] and not out[seen[k]]["topic"]:
                    out[seen[k]] = q
                continue
            seen[k] = len(out)
            out.append(q)
    return out


def slim_subtopic(o):
    return {
        "title": text(o.get("title"), 200),
        "notes": text(o.get("detailed_notes") or o.get("teaching_notes") or o.get("notes")),
        "keyPoints": text_list(o.get("key_points")),
        "examples": text_list(o.get("examples")),
        "examTips": text_list(o.get("exam_tips")),
        "misconceptions": text_list(o.get("common_misconceptions") or o.get("misconceptions")),
    }


def collect_topics(doc):
    """Topics with subtopics, merging units/topics/content_areas, deduped."""
    topics, order = {}, []

    def add(title, subtopics):
        title = text(title, 200)
        if not title:
            return
        if title not in topics:
            topics[title] = {}
            order.append(title)
        for s in subtopics or []:
            if isinstance(s, dict) and (s.get("detailed_notes") or s.get("teaching_notes") or s.get("key_points")):
                slim = slim_subtopic(s)
                if slim["title"] and norm_key(slim["title"]) not in topics[title]:
                    topics[title][norm_key(slim["title"])] = slim

    for unit in doc.get("units") or []:  # BTEC
        if not isinstance(unit, dict):
            continue
        num = unit.get("number")
        title = (f"Unit {num}: {unit.get('title')}" if num is not None else unit.get("title"))
        subs = []
        for key in ("content_areas", "topics"):
            for area in unit.get(key) or []:
                if isinstance(area, dict):
                    subs += area.get("subtopics") or []
        add(title, subs)
    for key in ("content_areas", "topics"):
        for area in doc.get(key) or []:
            if not isinstance(area, dict):
                continue
            if area.get("subtopics"):
                add(area.get("title"), area.get("subtopics"))
            if area.get("detailed_notes") or area.get("teaching_notes"):
                add("Course topics", [area])  # topic itself carries the notes
            for inner in area.get("content_areas") or []:  # nested one level
                if isinstance(inner, dict):
                    if inner.get("subtopics"):
                        add(area.get("title"), inner.get("subtopics"))
                    if inner.get("detailed_notes") or inner.get("teaching_notes"):
                        add(area.get("title"), [inner])
    for s in doc.get("set_text_summaries") or []:
        if isinstance(s, dict) and s.get("title"):
            add("Set texts", [{
                "title": s["title"],
                "detailed_notes": s.get("summary_own_words") or s.get("summary"),
                "key_points": [x for x in (s.get("author"), s.get("category")) if x],
            }])
    # Fallback: any notes-bearing dict not captured above still ships.
    captured = {norm_key(s["title"]) for t in topics.values() for s in t.values()}
    orphans = [o for o in walk(doc)
               if isinstance(o, dict) and o.get("title")
               and (o.get("detailed_notes") or o.get("teaching_notes"))
               and norm_key(o["title"]) not in captured]
    if orphans:
        add("Subject notes", orphans)
    return [{"title": t, "subtopics": list(topics[t].values())}
            for t in order if topics[t]]



# --- Blank-topic recovery (audit roadmap, 21 Dec 2026) ---
# Many cards/questions shipped with topic="" (all BTEC, some GCSE/A-level),
# breaking topic rounds/readiness attribution. Recover by TF-IDF-style
# keyword matching against topic titles + subtopic titles/key points.
# Validated on 628 known-topic items (20/subject): 91.7% overall;
# at the confidence threshold used here (score>=4, margin>=1) 95.2%
# (585/628 confident). Below threshold the topic stays blank — honest
# blank beats confidently wrong.
import math as _math
from collections import Counter as _Counter
_TOPIC_STOP = set(
    "what is the a an how do does why when where which who can you explain "
    "tell me about of in on for to and or with it this that are was were be "
    "been i my we give state name describe outline identify discuss evaluate "
    "analyse analyze using use used two three one example examples way ways "
    "effect effects reason reasons".split())


def _topic_tokens(text):
    return [w for w in re.findall(r"[a-z][a-z\-]{2,}", str(text).lower())
            if w not in _TOPIC_STOP]


def recover_blank_topics(core):
    """Fill blank card/question topics where matching is confident.
    Returns (recovered, still_blank)."""
    topics = core.get("topics") or []
    if not topics:
        return 0, 0
    docs = []
    for t in topics:
        blob = t["title"] + " " + " ".join(
            st["title"] + " " + " ".join(st.get("keyPoints") or [])
            for st in t.get("subtopics") or [])
        docs.append(_Counter(_topic_tokens(blob)))
    df = _Counter()
    for d in docs:
        for w in d:
            df[w] += 1
    title_tokens = [set(_topic_tokens(t["title"])) for t in topics]
    recovered = still_blank = 0
    for item in (core.get("flashcards") or []) + (core.get("questions") or []):
        if item.get("topic"):
            continue
        text = item.get("stem") or ((item.get("front") or "") + " " + (item.get("back") or ""))
        if item.get("markingPoints"):
            text += " " + " ".join(item["markingPoints"])
        qt = _Counter(_topic_tokens(text))
        scores = []
        for i, d in enumerate(docs):
            score = sum(c * _math.log(1 + len(docs) / (1 + df[w])) * (1 + _math.log(d[w]))
                        for w, c in qt.items() if w in d)
            score += 3 * sum(1 for w in qt if w in title_tokens[i])
            scores.append(score)
        order = sorted(range(len(scores)), key=lambda i: -scores[i])
        best = scores[order[0]] if order else 0
        margin = best - (scores[order[1]] if len(order) > 1 else 0)
        if order and best >= 4 and margin >= 1:
            item["topic"] = topics[order[0]]["title"]
            recovered += 1
        else:
            still_blank += 1
    return recovered, still_blank

def slim_core(doc, level, slug):
    glossary = []
    for g in doc.get("glossary") or []:
        if isinstance(g, dict) and g.get("term"):
            glossary.append({"term": text(g["term"], 160),
                             "definition": text(g.get("definition")),
                             "example": text(g.get("example"))})
    formulas = []
    for f in doc.get("formulas_and_procedures") or []:
        if isinstance(f, dict):
            formulas.append({"name": text(f.get("name"), 200),
                             "formula": text(f.get("formula_or_steps") or f.get("formula")),
                             "when": text(f.get("when_to_use")),
                             "example": text(f.get("worked_example"))})
    practicals = []
    raw_practicals = doc.get("required_practicals") or doc.get("required_practicals_core") or []
    if isinstance(raw_practicals, str):
        # e.g. "Not applicable: GCSE Mathematics has no required practicals..."
        # Iterating the string shipped 193 single-character rows (audit 21 Dec 2026).
        raw_practicals = [] if raw_practicals.strip().lower().startswith("not applicable") \
            else [{"name": raw_practicals.strip(), "detail": ""}]
    for p in raw_practicals:
        if isinstance(p, dict):
            practicals.append({"name": text(p.get("name") or p.get("title"), 200),
                               "detail": text({k: v for k, v in p.items()
                                               if k not in ("name", "title")}, 2000)})
        elif isinstance(p, str):
            practicals.append({"name": p, "detail": ""})
    topics = collect_topics(doc)
    units, scenarios = [], []
    for unit in doc.get("units") or []:  # BTEC unit map for coursework/set-task pages
        if not isinstance(unit, dict):
            continue
        title = text(unit.get("title"), 200)
        units.append({
            "number": unit.get("number"),
            "title": title,
            "assessment": text(unit.get("assessment_type"), 80),
            "learningAims": text_list(unit.get("learning_aims"), 400),
            "examTechnique": text(unit.get("exam_technique"), 1500),
        })
        for sc in unit.get("scenarios") or []:
            if isinstance(sc, dict) and (sc.get("scenario") or sc.get("title")):
                scenarios.append({"unit": unit.get("number"), "unitTitle": title,
                                  "title": text(sc.get("title"), 200),
                                  "scenario": text(sc.get("scenario"), 2000)})
    cards, questions = collect_cards(doc), collect_questions(doc)
    # Some sources tag items with a numeric topic code ("1".."7") meaning
    # the nth topic; the app filters by topic title, so map codes to titles.
    titles = [t["title"] for t in topics]
    for item in cards + questions:
        code = str(item.get("topic") or "")
        if code.isdigit() and 1 <= int(code) <= len(titles):
            item["topic"] = titles[int(code) - 1]
    core = {
        "subject": text(doc.get("subject"), 120) or slug.replace("-", " ").title(),
        "level": level,
        "slug": slug,
        "overview": text(doc.get("overview"), 2000),
        "topics": topics,
        "glossary": glossary,
        "flashcards": cards,
        "questions": questions,
        "formulas": formulas,
        "practicals": practicals,
        "aiRules": text_list(doc.get("ai_generation_rules")),
        "suite": text(doc.get("suite"), 400),
        "units": units,
        "scenarios": scenarios,
        "gradeDescriptors": {k: (v if isinstance(v, dict) else text(v, 1000))
                             for k, v in (doc.get("grade_descriptors") or {}).items()},
    }
    recover_blank_topics(core)
    return core


OVERLAY_KEEP = re.compile(
    r"spec|qualification|paper|assessment|component|duration|marks|weight|tier|"
    r"difference|exam|technique|official|link|route|option|set_|practical|"
    r"command|structure|note|warning|availability|status|board|suite|size|"
    r"nea|coursework|entry|topic_mapping|coverage", re.I)
OVERLAY_DROP = re.compile(r"gap|evidence|textbook|source|checked|historical", re.I)


def slim_overlay(overlay, subject_json):
    out = {}
    if isinstance(overlay, dict):
        for k, v in overlay.items():
            if OVERLAY_DROP.search(k) or not OVERLAY_KEEP.search(k):
                continue
            if isinstance(v, list):
                vals = [text(x, 500) for x in v[:20]]
                vals = [x for x in vals if x]
                if vals:
                    out[k] = vals
            elif isinstance(v, dict):
                t = text(v, 1500)
                if t:
                    out[k] = t
            elif v not in (None, ""):
                out[k] = text(v, 800)
    sj = subject_json or {}
    for src, dst in (("official_subject_page", "official_subject_page"),
                     ("official_qualification_page", "official_subject_page"),
                     ("official_past_papers", "official_past_papers"),
                     ("past_papers_url", "official_past_papers")):
        if sj.get(src) and dst not in out:
            out[dst] = sj[src]
    return out


def spec_code(overlay, subject_json):
    for src in (overlay or {}, subject_json or {}):
        for k in ("spec_code", "specification_code", "code"):
            v = src.get(k)
            if isinstance(v, str) and v.strip():
                return v.strip()
            if isinstance(v, list) and v:
                return ", ".join(str(x) for x in v)
        codes = src.get("spec_codes")
        if isinstance(codes, list) and codes:
            cleaned = [str(x).strip() for x in codes if str(x).strip()]
            if cleaned and all(re.fullmatch(r"[A-Z0-9][A-Z0-9/.-]{1,24}", x) for x in cleaned):
                return ", ".join(cleaned)
        if isinstance(codes, str) and codes.strip():
            found = re.findall(
                r"(?:spec_code|specification_code)\s*:\s*([A-Z0-9][A-Z0-9/.-]{1,20})",
                codes, re.I)
            if not found:
                found = re.findall(
                    r"\b(?:[0-9]{4}|[0-9][A-Z]{2}[0-9]|[A-Z][0-9]{3}|[A-Z]{1,2}[0-9]{3}QS)\b",
                    codes)
            if found:
                uniq = []
                for item in found:
                    if item not in uniq:
                        uniq.append(item)
                return " / ".join(uniq)
        routes = src.get("routes")
        blob = ""
        if isinstance(routes, list):
            blob = "\n".join(str(x) for x in routes)
        elif isinstance(routes, str):
            blob = routes
        if blob:
            found = re.findall(
                r"(?:spec_code|specification_code)\s*:\s*([A-Z0-9][A-Z0-9/.-]{1,20})",
                blob, re.I)
            if found:
                uniq = []
                for item in found:
                    if item not in uniq:
                        uniq.append(item)
                return " / ".join(uniq)
    return None


def not_offered(overlay, subject_json):
    for src in (subject_json or {}, overlay or {}):
        for k in ("status", "availability"):
            v = str(src.get(k) or "").lower()
            if "not-offered" in v or "not_offered" in v or "not offered" in v or "not currently offered" in v:
                return True
        if src.get("offered") is False:
            return True
    return False


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False))


def counts(core):
    return {"flashcards": len(core["flashcards"]), "questions": len(core["questions"]),
            "glossary": len(core["glossary"]),
            "subtopics": sum(len(t["subtopics"]) for t in core["topics"])}


def main():
    if not LIB.exists():
        sys.exit(f"Content library not found: {LIB}")
    catalog = []

    # --- GCSE / A-Level cores (shipped once) + board courses ---
    for level, level_slug in LEVELS:
        core_root = LIB / "_core" / level
        for slug_dir in sorted(p for p in core_root.iterdir() if p.is_dir()):
            slug = slug_dir.name
            doc = load(slug_dir / "backend" / "knowledge-base.json")
            if not doc:
                print(f"WARN no core KB: {level}/{slug}")
                continue
            core = slim_core(doc, level, slug)
            data_path = f"data/{level_slug}/{slug}.json"
            write(REPO / data_path, core)
            for board, board_label in BOARDS:
                folder = LIB / level / board / slug
                sj = load(folder / "subject.json") or {}
                board_doc = load(folder / "backend" / "knowledge-base.json") or {}
                overlay = board_doc.get("board_overlay") if isinstance(board_doc, dict) else None
                offered = not not_offered(overlay, sj)
                overlay_path = None
                if offered:
                    overlay_path = f"data/overlays/{level_slug}/{board}/{slug}.json"
                    write(REPO / overlay_path, {
                        "level": level, "board": board, "boardLabel": board_label,
                        "subject": core["subject"], "slug": slug,
                        "specCode": spec_code(overlay, sj),
                        "overlay": slim_overlay(overlay, sj),
                    })
                catalog.append({
                    "level": level, "board": board, "boardLabel": board_label,
                    "subject": core["subject"], "slug": slug,
                    "specCode": spec_code(overlay, sj) if offered else None,
                    "offered": offered, "counts": counts(core),
                    "dataPath": data_path, "overlayPath": overlay_path,
                })

    # --- BTEC (Pearson) ---
    btec_root = LIB / "BTEC" / "pearson-btec"
    for slug_dir in sorted(p for p in btec_root.iterdir() if p.is_dir()):
        slug = slug_dir.name
        doc = load(slug_dir / "backend" / "knowledge-base.json")
        if not doc:
            continue  # replaced/duplicate folders have no backend; not courses
        sj = load(slug_dir / "subject.json") or {}
        core = slim_core(doc, "BTEC", slug)
        data_path = f"data/btec/{slug}.json"
        write(REPO / data_path, core)
        # Coursework criteria (researched separately; may not exist yet).
        criteria_doc = load(slug_dir / "backend" / "criteria.json")
        criteria_path = None
        if criteria_doc:
            criteria_path = f"data/criteria/{slug}.json"
            write(REPO / criteria_path, criteria_doc)
        overlay_path = f"data/overlays/btec/pearson-btec/{slug}.json"
        write(REPO / overlay_path, {
            "level": "BTEC", "board": "pearson-btec", "boardLabel": "Pearson BTEC",
            "subject": core["subject"], "slug": slug, "specCode": None,
            "overlay": slim_overlay({
                "suite": doc.get("suite"), "assessment_overview": doc.get("assessment_overview"),
                "sizes": doc.get("sizes"),
            }, sj),
        })
        catalog.append({
            "level": "BTEC", "board": "pearson-btec", "boardLabel": "Pearson BTEC",
            "subject": core["subject"], "slug": slug, "specCode": None,
            "offered": True, "counts": counts(core),
            "dataPath": data_path, "overlayPath": overlay_path,
            "criteriaPath": criteria_path, "suite": core.get("suite", ""),
        })

    catalog.sort(key=lambda c: (c["level"], c["board"], c["subject"]))
    write(DATA / "catalog.json", {"courses": catalog})

    for level in ("GCSE", "A-Level", "BTEC"):
        live = [c for c in catalog if c["level"] == level and c["offered"]]
        dead = [c for c in catalog if c["level"] == level and not c["offered"]]
        subjects = len({c["slug"] for c in catalog if c["level"] == level})
        print(f"{level}: {subjects} subjects, {len(live)} live courses, {len(dead)} not-offered")
    total = sum(p.stat().st_size for p in DATA.rglob("*.json"))
    largest = max(DATA.rglob("*.json"), key=lambda p: p.stat().st_size)
    print(f"data/ total {total/1e6:.1f} MB, largest {largest.relative_to(REPO)} "
          f"{largest.stat().st_size/1e3:.0f} KB, {len(list(DATA.rglob('*.json')))} files")


if __name__ == "__main__":
    main()
