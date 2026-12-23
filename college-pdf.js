(function (global) {
  const DAY_MAP = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7 };

  function joinText(items) {
    return items
      .slice()
      .sort((a, b) => b.y - a.y || a.x - b.x)
      .map((it) => it.str)
      .join("")
      .replace(/\s+/g, "");
  }

  function textItems(content) {
    return (content.items || [])
      .filter((it) => it.str && String(it.str).trim())
      .map((it) => ({
        str: String(it.str),
        x: it.transform[4],
        y: it.transform[5],
        w: it.width || 0
      }));
  }

  function collectPeriods(items, leftX, headerY) {
    const digits = items
      .filter((it) => /^\d$/.test(it.str.trim()) || /^\d{1,2}$/.test(it.str.trim()))
      .filter((it) => it.x < leftX && it.y < headerY - 8)
      .sort((a, b) => b.y - a.y || a.x - b.x);
    const merged = [];
    digits.forEach((it) => {
      const last = merged[merged.length - 1];
      if (last && Math.abs(last.y - it.y) < 4 && it.x - last.x < 12) {
        last.str += it.str.trim();
        last.x = Math.min(last.x, it.x);
      } else {
        merged.push({ str: it.str.trim(), x: it.x, y: it.y });
      }
    });
    const map = new Map();
    merged.forEach((it) => {
      const n = Number(it.str);
      if (n >= 1 && n <= 14 && !map.has(n)) map.set(n, it.y);
    });
    return [...map.entries()].map(([num, y]) => ({ num, y })).sort((a, b) => b.y - a.y);
  }

  function periodBands(periods) {
    return periods.map((p, idx) => {
      const top = idx === 0 ? p.y + ((p.y - (periods[1] ? periods[1].y : p.y - 30)) / 2) : (periods[idx - 1].y + p.y) / 2;
      const bot = idx === periods.length - 1 ? p.y - (((periods[idx - 1] ? periods[idx - 1].y : p.y + 30) - p.y) / 2) : (p.y + periods[idx + 1].y) / 2;
      return { num: p.num, y: p.y, top, bot };
    });
  }

  function parseWeeks(text) {
    const match = String(text || "").match(/(\d+(?:-\d+)?)周/);
    return match ? match[1] : null;
  }

  function splitCourses(text, catalogNames) {
    const hits = [];
    (catalogNames || []).forEach((name) => {
      const key = String(name || "").replace(/\s+/g, "");
      if (key && text.includes(key)) hits.push(key);
    });
    hits.sort((a, b) => b.length - a.length);
    const used = [];
    hits.forEach((name) => {
      if (used.some((u) => u.includes(name) || name.includes(u))) return;
      used.push(name);
    });
    if (used.length) return used;
    const cleaned = text
      .replace(/(\d+(?:-\d+)?)周/g, "")
      .replace(/不排课/g, "")
      .trim();
    return cleaned ? [cleaned.slice(0, 24)] : [];
  }

  function parsePage(items, pageNum, catalogNames) {
    if (!items.length) return null;
    const dayItems = items.filter((it) => DAY_MAP[it.str.trim()]);
    if (dayItems.length < 5) return null;
    const headerY = Math.max.apply(null, dayItems.map((it) => it.y));
    const days = dayItems
      .filter((it) => Math.abs(it.y - headerY) < 8)
      .sort((a, b) => a.x - b.x)
      .map((it) => ({ label: it.str.trim(), weekday: DAY_MAP[it.str.trim()], x: it.x }));
    if (days.length < 5) return null;

    const leftX = Math.min.apply(null, days.map((d) => d.x)) - 18;
    const periods = collectPeriods(items, leftX, headerY);
    if (periods.length < 6) return null;
    const bands = periodBands(periods);

    const headerBits = items.filter((it) => it.y > headerY + 12 && !/^(时间|课程)$/.test(it.str.trim()));
    const titleY = Math.max.apply(null, headerBits.map((it) => it.y).concat([headerY + 80]));
    const title = joinText(headerBits.filter((it) => it.y >= titleY - 8 || /课程表|学年/.test(it.str)));
    const classLine = joinText(headerBits.filter((it) => it.y < titleY - 8 && !/课程表|学年/.test(it.str)));
    const college = (classLine.match(/([\u4e00-\u9fff]+学院)/) || [])[1] || null;
    const major = (classLine.match(/([\u4e00-\u9fff]+专业)/) || [])[1] || null;
    const campus = (classLine.match(/(八里台|津南|泰达)/) || [])[1] || null;
    const gradeOrClass = classLine
      .replace(college || "", "")
      .replace(major || "", "")
      .replace(campus || "", "")
      .replace(/\d+人?$/, "")
      .replace(/人$/, "") || classLine;

    const colBounds = days.map((d, i) => {
      const prev = i === 0 ? d.x - (days[1].x - d.x) / 2 : (days[i - 1].x + d.x) / 2;
      const next = i === days.length - 1 ? d.x + (d.x - days[i - 1].x) / 2 : (d.x + days[i + 1].x) / 2;
      return { label: d.label, weekday: d.weekday, left: prev, right: next };
    });

    const sessions = [];
    const blockedSlots = [];
    const unreadableCells = [];

    colBounds.forEach((col) => {
      const colItems = items.filter((it) => it.x >= col.left && it.x < col.right && it.y < headerY - 8);
      const clusters = [];
      colItems
        .slice()
        .sort((a, b) => b.y - a.y)
        .forEach((it) => {
          const last = clusters[clusters.length - 1];
          if (last && last.minY - it.y < 22) {
            last.items.push(it);
            last.minY = Math.min(last.minY, it.y);
            last.maxY = Math.max(last.maxY, it.y);
          } else {
            clusters.push({ items: [it], minY: it.y, maxY: it.y });
          }
        });

      clusters.forEach((cluster, idx) => {
        const text = joinText(cluster.items);
        if (!text) return;
        const covered = bands.filter((b) => cluster.maxY + 6 >= b.bot && cluster.minY - 6 <= b.top);
        let start = covered.length ? covered[0].num : null;
        let end = covered.length ? covered[covered.length - 1].num : null;
        if (!start) return;
        const next = clusters[idx + 1];
        if (next) {
          const nextCovered = bands.filter((b) => next.maxY + 6 >= b.bot && next.minY - 6 <= b.top);
          if (nextCovered.length && nextCovered[0].num - end > 1 && nextCovered[0].num - end <= 3) {
            end = nextCovered[0].num - 1;
          }
        }
        if (start > 1 && covered.length === 1) {
          const prevBand = bands.find((b) => b.num === start - 1);
          if (prevBand && cluster.maxY < prevBand.top && cluster.maxY > prevBand.bot - 8) start -= 1;
        }
        if (/不排课/.test(text)) {
          blockedSlots.push({
            weekday: col.weekday,
            weekdayLabel: col.label,
            startPeriod: start,
            endPeriod: end,
            label: "不排课"
          });
          return;
        }
        if (/学通论|哲学导论|经济学原理/.test(text) && text.length < 40) {
          unreadableCells.push({
            weekdayLabel: col.label,
            startPeriod: start,
            endPeriod: end,
            visibleText: text,
            reason: "格子文字重叠或残缺，无法判断完整课程名"
          });
          return;
        }
        const names = splitCourses(text, catalogNames);
        names.forEach((courseName) => {
          sessions.push({
            courseName,
            teachers: [],
            weekday: col.weekday,
            weekdayLabel: col.label,
            startPeriod: start,
            endPeriod: end,
            weeks: parseWeeks(text),
            location: null,
            sessionKind: /实验/.test(text) ? "实验" : /理论/.test(text) ? "理论" : null,
            requirement: "课表未标注",
            sameCellGroup: names.length > 1 ? "p" + pageNum + "-" + col.label + "-" + start + "-" + end : null,
            notes: null
          });
        });
      });
    });

    if (!classLine && !sessions.length) return null;
    return {
      className: (classLine || ("第" + pageNum + "页班级")).replace(/^20\d{2}-20\d{2}/, "").replace(/时间$/, ""),
      college,
      major,
      gradeOrClass,
      campus,
      headcountText: (classLine.match(/\d+人|人$/) || [null])[0],
      page: pageNum,
      sessions,
      blockedSlots,
      unreadableCells
    };
  }

  async function parseCollegePdf(arrayBuffer, catalogNames) {
    const pdfjsLib = global.pdfjsLib;
    if (!pdfjsLib) throw new Error("pdfjs-missing");
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
    }
    const loading = pdfjsLib.getDocument({ data: arrayBuffer, disableWorker: true });
    const doc = await loading.promise;
    const classes = [];
    let sourceTitle = "学院推荐课表";
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const parsed = parsePage(textItems(await page.getTextContent()), n, catalogNames);
      if (!parsed) continue;
      if (parsed.className) sourceTitle = sourceTitle;
      classes.push(parsed);
    }
    if (!classes.length) throw new Error("college-pdf-empty");
    const firstTitle = classes[0] && classes[0].className;
    return {
      sourceTitle: firstTitle ? "学院推荐课表" : sourceTitle,
      classes
    };
  }

  global.NKU_COLLEGE_PDF = { parseCollegePdf };
})(window);
