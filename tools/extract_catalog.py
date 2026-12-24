#!/usr/bin/env python3
"""Extract the public course catalog from the official handbook PDF.

The handbook PDF itself is not stored in this repository. Pass its local path:

    python3 tools/extract_catalog.py /path/to/handbook.pdf -o catalog.js
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

import pymupdf

SEQ_RE = re.compile(r"^\d{4}$")
PAGE_NO_RE = re.compile(r"^-\d+-$")
UNIT_RE = re.compile(r"^开课单位[:：]\s*(.+)$")
CONTACT_RE = re.compile(r"^联系单位[:：]\s*(.+)$")
DAY_RE = re.compile(r"^[1-7]$")
PERIOD_RE = re.compile(r"^(\d{1,2})(?:/(\d{1,2}))?$")
HEADER_FRAGMENTS = {
    "块",
    "次",
    "选课序号",
    "课程名称",
    "课程归属模",
    "课程归属模块",
    "选课名额",
    "跨专业名额",
    "教师",
    "星期",
    "节次",
    "起止周",
    "起止周次",
    "教室",
    "备注",
    "通识选修课",
}
MODULE_NAMES = {
    "公能素质和服务中国",
    "艺术审美与文化思辨",
    "世界文明与国际视野",
    "工程素养与未来科技",
    "科学精神与健康生活",
    "社会发展与国家治理",
    "专项运动训练",
    "特色马拉松",
    "艺术审美与",
    "社会发展与",
    "公能素质和",
    "科学精神与",
    "世界文明与",
    "工程素养与",
}


def clean(value) -> str:
    if value is None:
        return ""
    text = str(value).replace("\xa0", " ")
    text = text.replace("\n", "")
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def infer_campus(room: str) -> str:
    text = room or ""
    if "在线" in text:
        return "在线"
    if "津南" in text:
        return "津南"
    if "八里台" in text:
        return "八里台"
    if "泰达" in text:
        return "泰达"
    return ""


def parse_period(text: str):
    text = clean(text)
    if not text or text == "/":
        return None
    match = PERIOD_RE.match(text)
    if not match:
        return None
    start = int(match.group(1))
    end = int(match.group(2) or match.group(1))
    if start > end:
        start, end = end, start
    if start < 1 or end > 14:
        return None
    return start, end


def looks_like_header(cells: list[str]) -> bool:
    joined = "".join(cells)
    return "选课序号" in joined or "课程名称" in joined or "课程归属" in joined


def is_capacity(text: str) -> bool:
    return bool(re.fullmatch(r"\d{1,4}", text or ""))


def row_cells(raw) -> list[str]:
    cells = [clean(c) for c in (raw or [])]
    while len(cells) < 11:
        cells.append("")
    return cells[:11]


def detect_page_meta(text: str, current: dict) -> dict:
    meta = dict(current)
    for line in text.splitlines():
        line = line.strip()
        unit_match = UNIT_RE.match(line)
        if unit_match:
            meta["unit"] = unit_match.group(1).strip()
            meta["track"] = "unit"
            meta["contact"] = ""
            continue
        contact_match = CONTACT_RE.match(line)
        if contact_match:
            meta["contact"] = contact_match.group(1).strip()
            continue
        if line == "通识选修课":
            meta["unit"] = "通识选修课"
            meta["track"] = "gen_elec"
    return meta


def fallback_rows_from_text(text: str) -> list[list[str]]:
    """Parse leftover catalog lines when table detection finds nothing."""
    lines = [clean(x) for x in text.splitlines()]
    lines = [x for x in lines if x and not PAGE_NO_RE.match(x)]
    rows = []
    i = 0
    while i < len(lines):
        if SEQ_RE.match(lines[i]):
            seq = lines[i]
            name = lines[i + 1] if i + 1 < len(lines) else ""
            cap = ""
            teacher = ""
            day = ""
            period = ""
            weeks = ""
            room = ""
            j = i + 2
            nums = []
            while j < len(lines) and not SEQ_RE.match(lines[j]):
                token = lines[j]
                if is_capacity(token) and not nums:
                    nums.append(token)
                elif DAY_RE.match(token) and not day:
                    day = token
                elif parse_period(token) and day and not period:
                    period = token
                elif day and period and not weeks:
                    weeks = token
                elif day and period and weeks and not room:
                    room = token
                elif not teacher and not DAY_RE.match(token):
                    teacher = token
                j += 1
            cap = nums[0] if nums else ""
            rows.append([seq, name, "", cap, "", teacher, day, period, weeks, room, ""])
            i = j
        else:
            i += 1
    return rows


def extract_page_rows(page) -> list[list[str]]:
    finder = page.find_tables()
    rows: list[list[str]] = []
    if finder and finder.tables:
        for table in finder.tables:
            for raw in table.extract():
                cells = row_cells(raw)
                if looks_like_header(cells):
                    continue
                if not any(cells):
                    continue
                rows.append(cells)
        if rows:
            return rows
    return fallback_rows_from_text(page.get_text("text"))


def section_campus(sessions: list[dict], rooms: list[str]) -> str:
    campuses = []
    for room in rooms:
        campus = infer_campus(room)
        if campus and campus not in campuses:
            campuses.append(campus)
    if not campuses:
        return ""
    if len(campuses) == 1:
        return campuses[0]
    physical = [c for c in campuses if c != "在线"]
    if len(physical) == 1:
        return physical[0]
    return "/".join(campuses)


def extract_catalog(pdf_path: Path) -> dict:
    doc = pymupdf.open(pdf_path)
    meta = {"unit": "", "track": "", "contact": ""}
    sections = []
    current = None
    last_course_name = ""
    last_module = ""
    last_unit = ""

    for page_index in range(doc.page_count):
        page = doc[page_index]
        text = page.get_text("text")
        if "课程目录" not in text and "选课序号" not in text and not any(
            SEQ_RE.match(clean(line)) for line in text.splitlines()[:8]
        ):
            # still allow continuation pages that start with leftover fragments
            if page_index + 1 < 14:
                continue
        meta = detect_page_meta(text, meta)
        if page_index + 1 < 14:
            continue
        if meta["unit"] and meta["unit"] != last_unit:
            last_course_name = ""
            last_module = ""
            last_unit = meta["unit"]
        rows = extract_page_rows(page)
        for cells in rows:
            seq, name, module, cap_a, cap_b, teacher, day, period, weeks, room, remark = cells
            if PAGE_NO_RE.match(seq) or PAGE_NO_RE.match(name):
                continue
            if seq in {"选课序号"}:
                continue
            if name in HEADER_FRAGMENTS or module in HEADER_FRAGMENTS:
                if not SEQ_RE.match(seq) and not teacher and not day:
                    continue

            if SEQ_RE.match(seq):
                if current:
                    sections.append(current)
                capacity = cap_a if is_capacity(cap_a) else cap_b if is_capacity(cap_b) else ""
                cross = ""
                if is_capacity(cap_a) and is_capacity(cap_b):
                    capacity, cross = cap_a, cap_b
                elif is_capacity(cap_b) and not is_capacity(cap_a):
                    # 通识选修表常见：名额落在跨专业列，按页面可见数字记为选课名额
                    capacity = cap_b
                course_name = name or last_course_name
                course_module = module if module and module not in HEADER_FRAGMENTS else last_module
                last_course_name = course_name or last_course_name
                last_module = course_module or last_module
                current = {
                    "seq": seq,
                    "name": course_name,
                    "module": course_module,
                    "unit": meta["unit"] or ("通识选修课" if meta["track"] == "gen_elec" else ""),
                    "contact": meta.get("contact", ""),
                    "track": meta.get("track") or "unit",
                    "capacity": capacity,
                    "crossCapacity": cross,
                    "remark": remark,
                    "sessions": [],
                }
                sess = make_session(teacher, day, period, weeks, room)
                if sess:
                    current["sessions"].append(sess)
                continue

            # continuation or leftover fragment
            fragment = name or module or seq
            if fragment in HEADER_FRAGMENTS or fragment in MODULE_NAMES:
                if current and module and module not in HEADER_FRAGMENTS and not current.get("module"):
                    current["module"] = module
                    last_module = module
                continue
            if current and fragment and not teacher and not day and not period:
                if fragment not in current["name"] and fragment not in HEADER_FRAGMENTS:
                    current["name"] = (current["name"] + fragment).strip()
                    last_course_name = current["name"]
                continue
            if current and (teacher or day or period or weeks or room):
                sess = make_session(teacher, day, period, weeks, room)
                if sess:
                    current["sessions"].append(sess)
                if remark and not current["remark"]:
                    current["remark"] = remark
                continue
            if fragment and last_course_name and fragment in {"）", ")", "级）"}:
                last_course_name = last_course_name + fragment
                if current:
                    current["name"] = last_course_name

    if current:
        sections.append(current)

    # stitch broken names such as 特色马拉松（篮球初级 + ）
    for sec in sections:
        sec["name"] = re.sub(r"\s+", "", sec["name"])
        sec["module"] = re.sub(r"\s+", "", sec["module"])
        rooms = [s.get("room", "") for s in sec["sessions"]]
        teachers = []
        for sess in sec["sessions"]:
            for teacher in sess.get("teachers") or []:
                if teacher not in teachers:
                    teachers.append(teacher)
        sec["teachers"] = teachers
        sec["campus"] = section_campus(sec["sessions"], rooms)
        if not sec["sessions"] or all(s.get("unscheduled") or not s.get("day") for s in sec["sessions"]):
            sec["unscheduled"] = True

    courses_map = {}
    order = []
    for sec in sections:
        if not sec["name"]:
            continue
        key = (sec["unit"], sec["name"])
        if key not in courses_map:
            courses_map[key] = {
                "id": f"{sec['unit']}::{sec['name']}",
                "name": sec["name"],
                "unit": sec["unit"],
                "contact": sec.get("contact") or "",
                "module": sec.get("module") or "",
                "track": sec.get("track") or "unit",
                "credits": None,
                "creditsLabel": "选课手册未说明",
                "sections": [],
            }
            order.append(key)
        course = courses_map[key]
        if sec.get("module") and not course["module"]:
            course["module"] = sec["module"]
        course["sections"].append(
            {
                "seq": sec["seq"],
                "teachers": sec["teachers"],
                "capacity": sec.get("capacity") or "",
                "crossCapacity": sec.get("crossCapacity") or "",
                "campus": sec.get("campus") or "",
                "remark": sec.get("remark") or "",
                "sessions": sec["sessions"],
                "unscheduled": bool(sec.get("unscheduled")),
            }
        )

    courses = [courses_map[k] for k in order]
    seqs = [sec["seq"] for c in courses for sec in c["sections"]]
    units = []
    for course in courses:
        if course["unit"] not in units:
            units.append(course["unit"])

    return {
        "handbookTitle": "2026-2027 学年第二学期选课手册",
        "semesterLabel": "2026-2027 学年第二学期",
        "semesterCode": "2026-2027-2",
        "creditCapDefault": 32,
        "source": "南开大学教务部公开选课手册课程目录",
        "unitCount": len(units),
        "courseCount": len(courses),
        "sectionCount": len(seqs),
        "units": units,
        "courses": courses,
    }


def make_session(teacher, day, period, weeks, room):
    teacher = clean(teacher)
    day = clean(day)
    period = clean(period)
    weeks = clean(weeks).replace(" ", "")
    room = clean(room)
    if not any([teacher, day, period, weeks, room]):
        return None
    parsed = parse_period(period) if period and period != "/" else None
    day_num = int(day) if DAY_RE.match(day) else None
    teachers = [t.strip() for t in re.split(r"[,，、/]", teacher) if t.strip()] if teacher else []
    session = {
        "teachers": teachers,
        "day": day_num,
        "start": parsed[0] if parsed else None,
        "end": parsed[1] if parsed else None,
        "weeks": weeks if weeks and weeks != "/" else "",
        "room": room,
        "campus": infer_campus(room),
    }
    if day == "/" or period == "/":
        session["unscheduled"] = True
    return session


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf")
    parser.add_argument("-o", "--output", default="catalog.js")
    parser.add_argument("--json", dest="json_out")
    args = parser.parse_args()
    catalog = extract_catalog(Path(args.pdf))
    payload = json.dumps(catalog, ensure_ascii=False, separators=(",", ":"))
    out = Path(args.output)
    out.write_text("window.NKU_CATALOG = " + payload + ";\n", encoding="utf-8")
    if args.json_out:
        Path(args.json_out).write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"units={catalog['unitCount']} courses={catalog['courseCount']} sections={catalog['sectionCount']} -> {out}",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
