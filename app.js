(() => {
  const STORAGE_KEY = "nku-scheduler-2026-2027-2";
  const PERIODS = [
    { num: 1, start: "08:00", end: "08:45" },
    { num: 2, start: "08:55", end: "09:40" },
    { num: 3, start: "10:00", end: "10:45" },
    { num: 4, start: "10:55", end: "11:40" },
    { num: 5, start: "12:00", end: "12:45" },
    { num: 6, start: "12:55", end: "13:40" },
    { num: 7, start: "14:00", end: "14:45" },
    { num: 8, start: "14:55", end: "15:40" },
    { num: 9, start: "16:00", end: "16:45" },
    { num: 10, start: "16:55", end: "17:40" },
    { num: 11, start: "18:30", end: "19:15" },
    { num: 12, start: "19:25", end: "20:10" },
    { num: 13, start: "20:20", end: "21:05" },
    { num: 14, start: "21:15", end: "22:00" }
  ];
  const DAYS = ["", "一", "二", "三", "四", "五", "六", "日"];
  const CATALOG = window.NKU_CATALOG;
  const COLLEGE_PROMPT = `请阅读我上传的学院推荐课表 PDF，把它整理成排课页面能读取的 JSON。只根据这份 PDF 里实际看见的内容填写，不要补造课程、教师、节次或周次。输出且只输出一个 JSON 对象，字段包括 sourceTitle 和 classes。每个班级含 className、college、major、gradeOrClass、campus、sessions、blockedSlots、unreadableCells。weekday 用 1 到 7。requirement 只能是 必修、推荐 或 课表未标注。不要填写学生姓名或学号。`;

  const NOTICE_HTML = `
    <p>本页是 2026-2027 学年第二学期的静态选课课表。课程目录来自该学期选课手册，覆盖手册中的全校开课单位。</p>
    <p>请勿在本页输入教务账号或密码。培养方案、计划完成情况和学院课表只在你的浏览器里解析，不会上传到服务器。</p>
    <p>未导入时，左侧列出手册全部课程，不做分类，也不会预填必修。导入并确认偏好后，才会生成方案一。</p>
    <p>只有计划完成情况里标记为通过的课程算已修。成绩不参与判断。跨专业、辅修、微专业不在本页处理。</p>
    <p>导出当前方案时不会写入姓名和学号。</p>
    <h3>如何从教务网页导出</h3>
    <ol>
      <li>用电脑上的谷歌或火狐浏览器打开 <code>https://eamis.nankai.edu.cn</code> 并登录。账号密码只在教务系统输入。</li>
      <li>培养方案打开 <code>https://eamis.nankai.edu.cn/eams/myPlan.action</code>，点「培养方案」标签，确认出现课程表后再保存。不要只保存 <code>myPlan!programDoc.action</code> 片段。</li>
      <li>计划完成情况打开 <code>https://eamis.nankai.edu.cn/eams/myPlanCompl.action</code>，确认表格出现后保存。</li>
      <li>两份文件分开保存。用浏览器把培养方案页和计划完成情况页分别保存为「网页，单个文件」，扩展名是 <code>.mhtml</code>。</li>
      <li>不要用打印、PDF、Excel 或截图代替这两份网页文件。不要导入本人课表。</li>
      <li>学院推荐课表 PDF 可选，可直接上传并选择自己的班级。第二学期学院课表尚未内置。</li>
    </ol>
  `;

  const EXPORT_HELP = `
    <strong>从教务网页导出</strong>
    <ol>
      <li>登录 <code>https://eamis.nankai.edu.cn</code>。本页不会询问账号密码。</li>
      <li>培养方案：打开 <code>https://eamis.nankai.edu.cn/eams/myPlan.action</code>，进入「培养方案」标签，看到课程表后按 Ctrl+S / Command+S 保存。</li>
      <li>计划完成情况：打开 <code>https://eamis.nankai.edu.cn/eams/myPlanCompl.action</code> 后保存。</li>
      <li>请分别保存为「网页，单个文件」，扩展名是 <code>.mhtml</code>。本页导入接受这种 mHTML 文件。</li>
      <li>两份都选好且识别成功后才能提交。</li>
    </ol>
  `;

  let state = loadState();
  let pendingPlan = null;
  let pendingCompl = null;
  let pendingCollege = null;
  let slotFilter = null;
  let searchQuery = "";
  let catalogLimit = 80;
  let importedCache = null;

  const $ = (id) => document.getElementById(id);

  function defaultSchemes() {
    return [1, 2, 3, 4, 5].map((n) => ({
      id: "s" + n,
      name: "方案" + ["", "一", "二", "三", "四", "五"][n],
      placements: {}
    }));
  }

  function defaultState() {
    return {
      version: 2,
      noticeSeen: false,
      imported: false,
      profile: null,
      planCourses: [],
      passedNames: [],
      prefs: null,
      college: null,
      selectedClassName: "",
      schemes: defaultSchemes(),
      activeScheme: 0,
      preferredSeq: {}
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 2 || !Array.isArray(parsed.schemes)) return defaultState();
      if (!parsed.schemes.length) parsed.schemes = defaultSchemes();
      return parsed;
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    importedCache = null;
    const copy = JSON.parse(JSON.stringify(state));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
  }

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 2400);
  }

  function showModal(id) {
    const el = $(id);
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add("is-open"));
  }

  function hideModal(id) {
    const el = $(id);
    el.classList.remove("is-open");
    window.setTimeout(() => {
      if (!el.classList.contains("is-open")) el.hidden = true;
    }, 220);
  }

  function flashStat(id) {
    const el = $(id);
    if (!el) return;
    el.classList.remove("is-flash");
    void el.offsetWidth;
    el.classList.add("is-flash");
  }

  function showError(msg) {
    $("error-text").textContent = msg || "无法识别这个文件，请换一种方式导入。";
    showModal("error-modal");
  }

  function normName(name) {
    return String(name || "").replace(/\s+/g, "").replace(/[（）()]/g, "");
  }

  function currentScheme() {
    return state.schemes[state.activeScheme] || state.schemes[0];
  }

  function handbookCourses() {
    return (CATALOG && CATALOG.courses) || [];
  }

  function mergeSameNameCourses(matches) {
    const sections = [];
    matches.forEach((course) => {
      (course.sections || []).forEach((sec) => {
        sections.push(Object.assign({}, sec, { unit: course.unit }));
      });
    });
    return {
      id: "merged::" + matches[0].name,
      name: matches[0].name,
      unit: matches.map((c) => c.unit).join(" / "),
      contact: "",
      module: matches[0].module || "",
      track: matches[0].track || "unit",
      credits: null,
      creditsLabel: "选课手册未说明",
      sections,
      mergedUnits: matches.map((c) => c.unit)
    };
  }

  function findHandbookCourse(name, college, planDept) {
    const key = normName(name);
    const matches = handbookCourses().filter((c) => normName(c.name) === key);
    if (!matches.length) return null;
    if (college) {
      const local = matches.find((c) => c.unit === college || (c.contact && c.contact === college));
      if (local) return local;
    }
    if (planDept) {
      const byDept = matches.find((c) => c.unit === planDept || (c.contact && c.contact === planDept));
      if (byDept) return byDept;
    }
    if (matches.length === 1) return matches[0];
    return mergeSameNameCourses(matches);
  }

  function currentSemesterIndex() {
    const grade = Number(String(state.profile && state.profile.grade || "").replace(/[^\d]/g, "").slice(0, 4));
    if (!grade) return 4;
    const year = 2026;
    const term = 2;
    return (year - grade) * 2 + term;
  }

  function parseTermInfo(text) {
    const raw = String(text || "");
    return {
      summer: /夏/.test(raw),
      terms: raw.split(/[^\d]+/).filter(Boolean).map(Number).filter((n) => n >= 1 && n <= 8)
    };
  }

  function courseTermStatus(row, semester) {
    const suggested = parseTermInfo(row.suggestedTerm);
    const offer = parseTermInfo(row.offerTerm);
    const terms = [...suggested.terms, ...offer.terms];
    const thisTerm = terms.includes(semester);
    const earlier = terms.some((n) => n < semester);
    const laterOnly = terms.length > 0 && terms.every((n) => n > semester) && !thisTerm;
    const summerOnly = (suggested.summer || offer.summer) && !thisTerm;
    return { thisTerm, earlier, laterOnly, summerOnly };
  }

  function classifyImported() {
    if (importedCache) return importedCache;
    const college = state.profile && state.profile.college;
    const semester = currentSemesterIndex();
    const passed = new Set((state.passedNames || []).map(normName));
    const planByName = new Map();
    (state.planCourses || []).forEach((row) => {
      planByName.set(normName(row.name), row);
    });
    const collegeNames = new Set();
    const selectedClass = selectedCollegeClass();
    if (selectedClass) {
      (selectedClass.sessions || []).forEach((s) => collegeNames.add(normName(s.courseName)));
    }

    const items = [];
    const seen = new Set();

    function pushCourse(base, extra) {
      const id = extra.id || base.id;
      if (seen.has(id)) return;
      seen.add(id);
      items.push(Object.assign({}, base, extra));
    }

    (state.planCourses || []).forEach((row) => {
      if (passed.has(normName(row.name))) return;
      const handbook = findHandbookCourse(row.name, college, row.dept);
      const required = row.required === true;
      const cats = (row.categories || []).join(" ");
      let group = "major_elec";
      if (/通识选修/.test(cats) || (/通识必修/.test(cats) && !required)) group = /通识选修/.test(cats) ? "gen_elec" : "gen_req";
      else if (/通识必修/.test(cats) || (/通识/.test(cats) && required)) group = "gen_req";
      else if (required) group = "major_req";
      else if (/体育/.test(cats) || /体育/.test(row.name)) group = "pe";
      const termStatus = courseTermStatus(row, semester);
      if (group === "gen_req" || group === "major_req") {
        if (termStatus.laterOnly) return;
        const hasTerm = termStatus.thisTerm || termStatus.earlier || termStatus.summerOnly;
        if (!hasTerm && (row.offerTerm || row.suggestedTerm)) return;
      }
      const handbookResolved = handbook;
      if (!handbookResolved && (group === "gen_req" || group === "major_req" || group === "major_elec" || group === "gen_elec")) {
        pushCourse({
          id: "plan::" + row.name,
          name: row.name,
          unit: row.dept || "",
          module: cats,
          credits: row.credits,
          creditsLabel: row.credits == null ? "选课手册未说明" : String(row.credits),
          sections: [],
          missingHandbook: true
        }, { group, required, recommended: false, plan: row });
        return;
      }
      if (!handbookResolved) return;
      if (group === "major_elec" && college && handbookResolved.unit !== college && handbookResolved.unit !== "通识选修课") return;
      const recommended = group === "major_elec" && collegeNames.has(normName(row.name));
      pushCourse(handbookResolved, {
        group: recommended ? "rec_elec" : group,
        required,
        recommended,
        credits: row.credits != null ? row.credits : handbookResolved.credits,
        creditsLabel: row.credits != null ? String(row.credits) : handbookResolved.creditsLabel,
        plan: row
      });
    });

    handbookCourses().forEach((course) => {
      if (passed.has(normName(course.name))) return;
      if (seen.has(course.id)) return;
      if (course.unit === "通识选修课") {
        pushCourse(course, { group: "gen_elec", required: false, recommended: false });
        return;
      }
      if (course.unit === "体育部") {
        pushCourse(course, { group: "pe", required: false, recommended: false });
        return;
      }
      if (college && course.unit === college && !planByName.has(normName(course.name))) {
        const recommended = collegeNames.has(normName(course.name));
        pushCourse(course, {
          group: recommended ? "rec_elec" : "major_elec",
          required: false,
          recommended
        });
      }
    });

    if (selectedClass) {
      (selectedClass.sessions || []).forEach((sess) => {
        const handbook = findHandbookCourse(sess.courseName, college, "");
        if (!handbook || passed.has(normName(handbook.name)) || seen.has(handbook.id)) return;
        const plan = planByName.get(normName(handbook.name));
        const isMajorElec = plan ? plan.required === false && !/通识/.test((plan.categories || []).join("")) : handbook.unit === college;
        if (!plan || isMajorElec) {
          pushCourse(handbook, { group: "rec_elec", required: false, recommended: true });
        }
      });
    }

    importedCache = items;
    return items;
  }

  function visibleCourses() {
    let list = state.imported ? classifyImported() : handbookCourses().map((c) => Object.assign({}, c, { group: "", required: false }));
    if (state.imported && state.activeScheme > 0 && state.profile && state.profile.major) {
      list = list.filter((c) => {
        if (!c.group) return true;
        if (c.group === "gen_elec" || c.group === "gen_req" || c.group === "pe") return true;
        return !c.unit || c.unit === state.profile.college || c.unit === "通识选修课" || c.unit === "体育部";
      });
    }
    if (state.imported && state.prefs && state.prefs.pe === "no") {
      list = list.filter((c) => c.group !== "pe" && c.unit !== "体育部");
    }
    if (state.imported && state.prefs && state.prefs.campus) {
      list = list.map((c) => c);
    }
    const unit = $("unit-filter").value;
    const group = $("group-filter").value;
    const q = searchQuery.trim();
    return list.filter((c) => {
      if (unit !== "all" && c.unit !== unit) return false;
      if (state.imported && group !== "all" && c.group !== group) return false;
      if (slotFilter && !(c.sections || []).some((sec) => sectionCoversSlot(sec, slotFilter))) return false;
      if (!q) return true;
      const blob = [c.name, c.unit, c.module, ...(c.sections || []).flatMap((s) => [s.seq, ...(s.teachers || [])])].join(" ");
      return blob.includes(q);
    });
  }

  function getCourseById(id) {
    const all = state.imported ? classifyImported() : handbookCourses();
    return all.find((c) => c.id === id) || handbookCourses().find((c) => c.id === id);
  }

  function sessionGroupKey(sess) {
    const room = sess.room || "";
    const grouped = /组\s*\d+/.test(room);
    return [sess.day, sess.start, sess.end, sess.weeks || "", grouped ? "lab" : room].join("|");
  }

  function boundSessions(sec) {
    const sessions = sec && sec.sessions ? sec.sessions : [];
    const seen = new Set();
    const out = [];
    sessions.forEach((sess) => {
      const key = sessionGroupKey(sess);
      if (/组\s*\d+/.test(sess.room || "")) {
        if (seen.has(key)) return;
        seen.add(key);
      }
      out.push(sess);
    });
    return out;
  }

  function getSection(course, seq) {
    return (course.sections || []).find((s) => s.seq === seq) || (course.sections || [])[0];
  }

  function sectionCoversSlot(sec, slot) {
    return boundSessions(sec).some((sess) => sess.day === slot.day && sess.start && slot.period >= sess.start && slot.period <= sess.end);
  }

  function sessionsConflict(a, b) {
    if (!a.day || !b.day || a.day !== b.day) return false;
    if (!a.start || !b.start) return false;
    return a.start <= b.end && b.start <= a.end;
  }

  function placedSessions(placements, exceptId) {
    const out = [];
    Object.entries(placements || {}).forEach(([courseId, seq]) => {
      if (courseId === exceptId) return;
      const course = getCourseById(courseId);
      if (!course) return;
      const sec = getSection(course, seq);
      boundSessions(sec).forEach((sess) => out.push({ course, sec, sess }));
    });
    return out;
  }

  function findConflicts(placements) {
    const placed = placedSessions(placements);
    const pairs = [];
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        if (placed[i].course.id === placed[j].course.id) continue;
        if (sessionsConflict(placed[i].sess, placed[j].sess)) {
          pairs.push([placed[i], placed[j]]);
        }
      }
    }
    return pairs;
  }

  function campusOfSection(sec) {
    if (sec.campus) return sec.campus.split("/")[0];
    const hit = (sec.sessions || []).map((s) => s.campus).find(Boolean);
    return hit || "";
  }

  function slotBlockedByPref(sess, prefs, hardOnly) {
    if (!prefs || !sess.day) return false;
    const weekend = sess.day >= 6;
    const early = sess.start === 1;
    const noon = sess.start <= 6 && sess.end >= 5;
    const night = sess.start >= 11;
    const rules = [
      [weekend, prefs.weekend],
      [early, prefs.early],
      [noon, prefs.noon],
      [night, prefs.night]
    ];
    return rules.some(([hit, mode]) => hit && (mode === "forbid" || (!hardOnly && mode === "avoid")));
  }

  function collegePreferredSeq(course, selectedClass) {
    if (!selectedClass) return null;
    const hits = (selectedClass.sessions || []).filter((s) => normName(s.courseName) === normName(course.name));
    if (!hits.length) return null;
    const match = (course.sections || []).find((sec) =>
      boundSessions(sec).some((sess) => hits.some((h) => h.weekday === sess.day && h.startPeriod === sess.start))
    );
    return match ? match.seq : (course.sections[0] && course.sections[0].seq);
  }

  function sectionScore(course, sec, prefs, selectedClass) {
    let score = 0;
    const campus = campusOfSection(sec);
    if (prefs && prefs.campus && campus && campus !== "在线" && campus !== prefs.campus) score += 100;
    boundSessions(sec).forEach((sess) => {
      if (slotBlockedByPref(sess, prefs, true)) score += 50;
      else if (slotBlockedByPref(sess, prefs, false)) score += 8;
    });
    const preferred = collegePreferredSeq(course, selectedClass);
    if (preferred && sec.seq === preferred) score -= 20;
    if (sec.unscheduled) score += 5;
    return score;
  }

  function sectionAllowed(sec, prefs, allowHardPref) {
    const campus = campusOfSection(sec);
    const cross = prefs && prefs.campus && campus && campus !== "在线" && campus !== prefs.campus;
    const hardPref = boundSessions(sec).some((sess) => slotBlockedByPref(sess, prefs, true));
    if (cross) return false;
    if (hardPref && !allowHardPref) return false;
    return true;
  }

  function generateScheme1() {
    const prefs = state.prefs;
    const selectedClass = selectedCollegeClass();
    const courses = classifyImported();
    const placements = {};
    const required = courses
      .filter((c) => c.required && (c.sections || []).length)
      .slice()
      .sort((a, b) => (a.sections.length - b.sections.length) || a.name.localeCompare(b.name, "zh"));
    const recommended = courses.filter((c) => c.recommended || c.group === "rec_elec");
    const pe = courses.filter((c) => c.group === "pe" || c.unit === "体育部");

    function rankedSections(course, allowHardPref) {
      return (course.sections || [])
        .filter((sec) => sectionAllowed(sec, prefs, allowHardPref))
        .sort((a, b) => sectionScore(course, a, prefs, selectedClass) - sectionScore(course, b, prefs, selectedClass))
        .slice(0, 16);
    }

    function searchRequired(index, allowHardPref) {
      if (index >= required.length) return true;
      const course = required[index];
      const sections = rankedSections(course, allowHardPref);
      for (const sec of sections) {
        placements[course.id] = sec.seq;
        if (!findConflicts(placements).length && searchRequired(index + 1, allowHardPref)) return true;
        delete placements[course.id];
      }
      return false;
    }

    if (!searchRequired(0, false)) {
      Object.keys(placements).forEach((id) => delete placements[id]);
      if (!searchRequired(0, true)) {
        required.forEach((course) => {
          const sections = rankedSections(course, true);
          const fallback = sections[0] || (course.sections || [])[0];
          if (fallback) placements[course.id] = fallback.seq;
        });
      }
    }

    function placeIfFits(course) {
      const sections = rankedSections(course, false);
      for (const sec of sections) {
        placements[course.id] = sec.seq;
        if (!findConflicts(placements).length) return true;
        delete placements[course.id];
      }
      return false;
    }

    if (prefs && prefs.pe === "yes") {
      const peCampus = pe.filter((c) => !/体育保健/.test(c.name) && (c.sections || []).some((s) => {
        const campus = campusOfSection(s);
        return !campus || campus === "在线" || campus === prefs.campus;
      }));
      const pool = peCampus.length ? peCampus : pe;
      for (const course of pool) {
        if (placeIfFits(course)) break;
      }
    }
    recommended.forEach((course) => placeIfFits(course));
    state.schemes[0].placements = placements;
  }

  function selectedCollegeClass() {
    if (!state.college || !state.selectedClassName) return null;
    return (state.college.classes || []).find((c) => c.className === state.selectedClassName) || null;
  }

  function decodeQuotedPrintable(input) {
    const text = String(input || "").replace(/=\r?\n/g, "");
    const bytes = [];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === "=" && /[0-9A-Fa-f]{2}/.test(text.slice(i + 1, i + 3))) {
        bytes.push(parseInt(text.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        bytes.push(text.charCodeAt(i) & 0xff);
      }
    }
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  }

  function extractHtmlFromMhtml(raw) {
    const boundaryMatch = raw.match(/boundary="?([^";\r\n]+)"?/i);
    if (!boundaryMatch) throw new Error("mhtml");
    const boundary = boundaryMatch[1];
    const parts = raw.split("--" + boundary);
    for (const part of parts) {
      if (!/content-type:\s*text\/html/i.test(part)) continue;
      const split = part.split(/\r?\n\r?\n/);
      if (split.length < 2) continue;
      const header = split[0];
      let body = split.slice(1).join("\n\n");
      if (/quoted-printable/i.test(header)) body = decodeQuotedPrintable(body);
      if (/planTable|formTable|planInfoTable/.test(body)) return body;
    }
    throw new Error("mhtml-html");
  }

  async function readPageFile(file) {
    const buf = await file.arrayBuffer();
    const raw = new TextDecoder("utf-8").decode(buf);
    if (/multipart\/related/i.test(raw) || /Saved by Blink/i.test(raw) || /\.mhtml?$/i.test(file.name)) {
      return extractHtmlFromMhtml(raw);
    }
    return raw;
  }

  function cellText(cell) {
    return (cell.textContent || "").replace(/\s+/g, " ").trim();
  }

  function tableGrid(table) {
    const grid = [];
    const rows = Array.from(table.querySelectorAll("tr"));
    rows.forEach((tr, r) => {
      if (!grid[r]) grid[r] = [];
      let c = 0;
      Array.from(tr.children).forEach((cell) => {
        while (grid[r][c] !== undefined) c++;
        const rs = Number(cell.getAttribute("rowspan") || 1);
        const cs = Number(cell.getAttribute("colspan") || 1);
        const text = cellText(cell);
        for (let i = 0; i < rs; i++) {
          if (!grid[r + i]) grid[r + i] = [];
          for (let j = 0; j < cs; j++) grid[r + i][c + j] = text;
        }
        c += cs;
      });
    });
    return grid;
  }

  function parsePlanHtml(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const table = doc.querySelector("table.planTable, table[id^='planInfoTable']");
    if (!table) throw new Error("plan-table");
    const grid = tableGrid(table);
    if (!grid.length) throw new Error("plan-empty");
    const header = grid[0].map((x) => x || "");
    const idx = {
      code: header.findIndex((h) => h.includes("课程代码")),
      name: header.findIndex((h) => h.includes("课程名称")),
      credits: header.findIndex((h) => h.includes("学分")),
      offer: header.findIndex((h) => h.includes("开课学期")),
      suggested: header.findIndex((h) => h.includes("建议修读学期")),
      required: header.findIndex((h) => h.includes("是否必修")),
      dept: header.findIndex((h) => h.includes("开课院系")),
      remark: header.findIndex((h) => h.includes("备注"))
    };
    if (idx.name < 0 || idx.credits < 0 || idx.required < 0) throw new Error("plan-cols");
    const courses = [];
    for (let r = 1; r < grid.length; r++) {
      const row = grid[r];
      const joined = row.join("");
      if (!joined || /学分小计|全程总计/.test(joined)) continue;
      const name = row[idx.name];
      if (!name || name === "课程名称") continue;
      const code = idx.code >= 0 ? (row[idx.code] || "") : "";
      const creditsNum = Number(row[idx.credits]);
      const hasCredits = Number.isFinite(creditsNum);
      if (!code && !hasCredits) continue;
      const requiredText = idx.required >= 0 ? (row[idx.required] || "") : "";
      const categories = row.slice(0, Math.max(idx.code, 4)).filter(Boolean);
      courses.push({
        code,
        name,
        credits: hasCredits ? creditsNum : null,
        offerTerm: idx.offer >= 0 ? row[idx.offer] : "",
        suggestedTerm: idx.suggested >= 0 ? row[idx.suggested] : "",
        required: /^(是|必修)$/.test(requiredText),
        requiredBlank: !requiredText,
        dept: idx.dept >= 0 ? row[idx.dept] : "",
        remark: idx.remark >= 0 ? row[idx.remark] : "",
        categories
      });
    }
    if (!courses.length) throw new Error("plan-courses");
    return { courses };
  }

  function parseInfoTable(doc) {
    const table = doc.querySelector("table.infoTable");
    const profile = { college: "", major: "", grade: "" };
    if (!table) return profile;
    const cells = Array.from(table.querySelectorAll("td,th")).map((cell) => cellText(cell));
    for (let i = 0; i < cells.length; i++) {
      const label = cells[i].replace(/\s+/g, "");
      const value = cells[i + 1] || "";
      if (/^院系[:：]?$/.test(label) || label === "院系:" || label === "院系：") profile.college = value;
      if (/专业/.test(label) && /专业方向|专业/.test(label)) profile.major = value;
      if (/^年级[:：]?$/.test(label) || label === "年级:" || label === "年级：") profile.grade = value;
    }
    return profile;
  }

  function parseCompletionHtml(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const table = doc.querySelector("table.formTable");
    if (!table) throw new Error("compl-table");
    const grid = tableGrid(table);
    const header = (grid[0] || []).map((x) => x || "");
    const nameIdx = header.findIndex((h) => h.includes("课程名称"));
    const codeIdx = header.findIndex((h) => h.includes("课程序号"));
    const passIdx = header.findIndex((h) => h.includes("是否通过"));
    if (nameIdx < 0 || passIdx < 0) throw new Error("compl-cols");
    const passedNames = [];
    const rows = [];
    for (let r = 1; r < grid.length; r++) {
      const row = grid[r];
      const name = row[nameIdx];
      const code = codeIdx >= 0 ? row[codeIdx] : "";
      if (!name) continue;
      if (row[0] && row[0] === name && (!code || code === name)) continue;
      const passText = row[passIdx] || "";
      if (!/^(是|否|通过|未通过)$/.test(passText)) continue;
      const passed = /^(是|通过)$/.test(passText);
      rows.push({ name, passed });
      if (passed) passedNames.push(name);
    }
    if (!rows.length) throw new Error("compl-rows");
    return { profile: parseInfoTable(doc), passedNames, rowCount: rows.length };
  }

  function parseCollegeJson(text) {
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.classes) || !data.classes.length) throw new Error("college-json");
    return data;
  }

  async function parseCollegeFile(file) {
    if (/\.json$/i.test(file.name)) return parseCollegeJson(await file.text());
    if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
      if (!window.NKU_COLLEGE_PDF) throw new Error("college-pdf");
      const names = handbookCourses().map((c) => c.name);
      return window.NKU_COLLEGE_PDF.parseCollegePdf(await file.arrayBuffer(), names);
    }
    throw new Error("college-file");
  }

  function fillUnitFilter() {
    const select = $("unit-filter");
    const current = select.value || "all";
    const units = CATALOG.units || [];
    select.innerHTML = '<option value="all">全部开课单位</option>' + units.map((u) => `<option value="${u}">${u}</option>`).join("");
    select.value = units.includes(current) ? current : "all";
  }

  function renderSchemes() {
    const wrap = $("scheme-tabs");
    wrap.innerHTML = state.schemes.map((s, i) =>
      `<button type="button" class="btn scheme-tab" role="tab" data-idx="${i}" aria-selected="${i === state.activeScheme}">${s.name}</button>`
    ).join("");
    wrap.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeScheme = Number(btn.dataset.idx);
        saveState();
        const stage = document.querySelector(".stage");
        stage.classList.remove("is-switching");
        void stage.offsetWidth;
        stage.classList.add("is-switching");
        render();
      });
    });
  }

  function creditStats(placements) {
    let sum = 0;
    let unknown = 0;
    Object.keys(placements || {}).forEach((id) => {
      const course = getCourseById(id);
      if (!course) return;
      if (course.credits == null || course.credits === "") unknown += 1;
      else sum += Number(course.credits) || 0;
    });
    return { sum, unknown };
  }

  function renderCatalog() {
    const list = visibleCourses();
    $("catalog-title").textContent = state.imported ? "导入后的候选课程" : "手册全部课程";
    $("catalog-count").textContent = `共 ${list.length} 门` + (state.imported ? "" : "，未分类");
    $("group-filter-wrap").hidden = !state.imported;
    const box = $("catalog-list");
    const scheme = currentScheme();
    const shown = list.slice(0, catalogLimit);
    box.innerHTML = shown.map((course) => {
      const seq = scheme.placements[course.id] || state.preferredSeq[course.id] || (course.sections[0] && course.sections[0].seq) || "";
      const options = (course.sections || []).map((sec) => {
        const teacher = (sec.teachers || []).join("、") || "教师未写";
        const time = boundSessions(sec).filter((s) => s.day).map((s) => `周${DAYS[s.day]}${s.start}-${s.end}节`).join("；") || "手册未排时间";
        return `<option value="${sec.seq}" ${sec.seq === seq ? "selected" : ""}>${sec.seq} ${teacher} ${time}</option>`;
      }).join("");
      const groupClass = course.group || (course.required ? "req" : "");
      const credit = course.creditsLabel || (course.credits == null ? "选课手册未说明" : course.credits + " 学分");
      return `<article class="course-card ${groupClass}" draggable="true" data-course="${course.id}">
        <h3>${course.name}</h3>
        <div class="meta">${[course.unit || "", course.group ? groupLabel(course.group) : "", credit].filter(Boolean).join("，")}</div>
        <div class="meta">${course.missingHandbook ? "本学期手册未找到同名开课" : ""}</div>
        <select data-seq-for="${course.id}">${options || "<option value=''>无教学班</option>"}</select>
        <button type="button" class="btn" data-add="${course.id}">${scheme.placements[course.id] ? "更新到课表" : "加入课表"}</button>
      </article>`;
    }).join("") + (list.length > catalogLimit
      ? `<button type="button" class="btn" id="btn-more-courses">显示更多（还剩 ${list.length - catalogLimit} 门，课程没有丢弃）</button>`
      : "");
    const more = $("btn-more-courses");
    if (more) more.onclick = () => { catalogLimit += 80; renderCatalog(); };

    box.querySelectorAll("[data-add]").forEach((btn) => {
      btn.addEventListener("click", () => addCourse(btn.dataset.add));
    });
    box.querySelectorAll("[data-seq-for]").forEach((sel) => {
      sel.addEventListener("change", () => {
        state.preferredSeq[sel.dataset.seqFor] = sel.value;
        if (currentScheme().placements[sel.dataset.seqFor]) addCourse(sel.dataset.seqFor);
        saveState();
      });
    });
    box.querySelectorAll(".course-card").forEach((card) => {
      card.addEventListener("dragstart", (ev) => {
        ev.dataTransfer.setData("text/plain", card.dataset.course);
      });
    });
  }

  function groupLabel(group) {
    return ({
      gen_req: "通识必修",
      major_req: "专业必修",
      major_elec: "专业选修",
      rec_elec: "推荐选修",
      gen_elec: "通识选修",
      pe: "体育"
    })[group] || "";
  }

  function addCourse(courseId) {
    const course = getCourseById(courseId);
    if (!course) return;
    const sel = document.querySelector(`[data-seq-for="${courseId}"]`);
    const seq = (sel && sel.value) || state.preferredSeq[courseId] || (course.sections[0] && course.sections[0].seq);
    if (!seq) {
      toast("这门课没有可排的教学班");
      return;
    }
    currentScheme().placements[courseId] = seq;
    saveState();
    render();
  }

  function renderTimetable() {
    const grid = $("timetable");
    const scheme = currentScheme();
    let html = `<div class="tt-h">节次</div>` + [1, 2, 3, 4, 5, 6, 7].map((d) => `<div class="tt-h">周${DAYS[d]}</div>`).join("");
    for (let p = 1; p <= 14; p++) {
      html += `<div class="tt-p">${p}<br>${PERIODS[p - 1].start}</div>`;
      for (let d = 1; d <= 7; d++) {
        const blocks = [];
        Object.entries(scheme.placements).forEach(([courseId, seq]) => {
          const course = getCourseById(courseId);
          if (!course) return;
          const sec = getSection(course, seq);
          boundSessions(sec).forEach((sess) => {
            if (sess.day === d && sess.start === p) {
              blocks.push({ course, sec, sess });
            }
          });
        });
        const conflictIds = new Set(findConflicts(scheme.placements).flatMap((pair) => [pair[0].course.id, pair[1].course.id]));
        html += `<div class="tt-cell ${slotFilter && slotFilter.day === d && slotFilter.period === p ? "slot-active" : ""}" data-day="${d}" data-period="${p}">` +
          blocks.map((b) => `<div class="block ${b.course.group || (b.course.required ? "req" : "elec")} ${conflictIds.has(b.course.id) ? "conflict" : ""}" draggable="true" data-block="${b.course.id}">${b.course.name}<br>${(b.sec.teachers || []).join("、")}</div>`).join("") +
          `</div>`;
      }
    }
    grid.innerHTML = html;
    grid.querySelectorAll(".tt-cell").forEach((cell) => {
      cell.addEventListener("click", () => {
        slotFilter = { day: Number(cell.dataset.day), period: Number(cell.dataset.period) };
        $("slot-filter-text").textContent = `已按周${DAYS[slotFilter.day]}第${slotFilter.period}节筛选，再点同一格或搜索可继续查看。`;
        renderCatalog();
        renderTimetable();
      });
      cell.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        cell.classList.add("is-drop");
      });
      cell.addEventListener("dragleave", () => cell.classList.remove("is-drop"));
      cell.addEventListener("drop", (ev) => {
        ev.preventDefault();
        cell.classList.remove("is-drop");
        const id = ev.dataTransfer.getData("text/plain");
        if (id) addCourse(id);
      });
    });
    grid.querySelectorAll("[data-block]").forEach((el) => {
      el.addEventListener("dragstart", (ev) => ev.dataTransfer.setData("text/plain", el.dataset.block));
      el.addEventListener("dblclick", (ev) => {
        ev.stopPropagation();
        delete currentScheme().placements[el.dataset.block];
        saveState();
        render();
      });
    });
  }

  function renderStats() {
    const scheme = currentScheme();
    const credits = creditStats(scheme.placements);
    $("stat-credits").textContent = String(credits.sum);
    const creditBar = $("stat-credits-bar");
    if (creditBar) {
      const ratio = Math.max(0, Math.min(1, credits.sum / 32));
      creditBar.style.transform = "scaleX(" + ratio + ")";
      creditBar.classList.toggle("is-over", credits.sum > 32);
    }
    $("stat-credits-note").textContent = credits.unknown
      ? `${credits.unknown}门课程学分未能统计。原因：选课手册未写学分，或导入材料未给出学分。只统计有学分的课程。`
      : "只统计有学分的课程。全校上限默认 32 学分，导入后以培养方案为准。";
    $("stat-courses").textContent = Object.keys(scheme.placements).length + " 门";
    const conflicts = findConflicts(scheme.placements);
    $("stat-conflicts").textContent = String(conflicts.length);
    $("conflict-banner").hidden = !conflicts.length;
    $("conflict-banner").textContent = conflicts.length ? `当前方案有 ${conflicts.length} 处时间冲突，已在格子上标出。` : "";
    $("stat-import").textContent = state.imported ? "已导入" : "未导入";
    $("stat-conflicts").closest(".stat").classList.toggle("is-conflict", conflicts.length > 0);
    if (state.imported && state.profile) {
      $("stat-profile").textContent = [state.profile.college, state.profile.major, state.profile.grade, "第" + currentSemesterIndex() + "学期"].filter(Boolean).join("，");
    } else {
      $("stat-profile").textContent = "未导入时列出手册全部课程，不做分类。";
    }
  }

  function render() {
    renderSchemes();
    renderStats();
    renderCatalog();
    renderTimetable();
    flashStat("stat-credits");
    flashStat("stat-courses");
    flashStat("stat-conflicts");
    flashStat("stat-import");
    document.querySelector(".catalog").classList.toggle("is-imported", state.imported);
  }

  function openNotice(force) {
    $("notice-body").innerHTML = NOTICE_HTML;
    showModal("notice-modal");
    if (force) state.noticeSeen = true;
  }

  function refreshImportReady() {
    $("btn-submit-import").disabled = !(pendingPlan && pendingCompl);
  }

  async function onPlanFile(file) {
    try {
      const html = await readPageFile(file);
      pendingPlan = parsePlanHtml(html);
      $("plan-status").textContent = "已识别培养方案课程表，共 " + pendingPlan.courses.length + " 门课程。";
      $("plan-status").classList.add("is-ok");
    } catch (err) {
      pendingPlan = null;
      $("plan-status").textContent = "未能识别";
      $("btn-submit-import").disabled = true;
      showError("培养方案文件无法识别。请打开 myPlan.action 的「培养方案」标签后，保存为网页单个文件（.mhtml）。");
    }
    refreshImportReady();
  }

  async function onComplFile(file) {
    try {
      const html = await readPageFile(file);
      pendingCompl = parseCompletionHtml(html);
      $("compl-status").textContent = "已识别计划完成情况表，可判断是否通过。";
      $("compl-status").classList.add("is-ok");
    } catch (err) {
      pendingCompl = null;
      $("compl-status").textContent = "未能识别";
      showError("计划完成情况文件无法识别。请打开 myPlanCompl.action 后，保存为网页单个文件（.mhtml）。");
    }
    refreshImportReady();
  }

  async function onCollegeFile(file) {
    try {
      pendingCollege = await parseCollegeFile(file);
      const sel = $("class-pick");
      sel.innerHTML = pendingCollege.classes.map((c) => `<option value="${c.className}">${c.className}</option>`).join("");
      $("class-pick-wrap").hidden = false;
      $("college-status").textContent = "已读取学院课表，请选择班级。";
    } catch (err) {
      pendingCollege = null;
      $("class-pick-wrap").hidden = true;
      $("college-status").textContent = "未能识别学院课表。可重新上传 PDF，或改用整理后的 JSON。第二学期学院课表尚未内置。";
      showError("学院课表文件无法识别。请直接上传学院课表 PDF，或上传整理后的 JSON。");
    }
  }

  function applyImport() {
    if (!pendingPlan || !pendingCompl) return;
    state.imported = true;
    state.planCourses = pendingPlan.courses;
    state.passedNames = pendingCompl.passedNames;
    state.profile = pendingCompl.profile;
    if (pendingCollege) {
      state.college = pendingCollege;
      state.selectedClassName = $("class-pick").value || (pendingCollege.classes[0] && pendingCollege.classes[0].className) || "";
    }
    saveState();
    importedCache = null;
    hideModal("import-modal");
    render();
    showModal("pref-modal");
  }

  function exportCurrentScheme() {
    const scheme = currentScheme();
    const lines = ["课程名称,选课序号,开课单位,学分"];
    Object.entries(scheme.placements).forEach(([id, seq]) => {
      const course = getCourseById(id);
      if (!course) return;
      const credit = course.credits == null ? "选课手册未说明" : course.credits;
      lines.push([course.name, seq, course.unit || "", credit].join(","));
    });
    download("当前方案.csv", lines.join("\n"), "text/csv");
  }

  function exportJson() {
    const scheme = currentScheme();
    const payload = {
      semester: CATALOG.semesterCode,
      schemeName: scheme.name,
      placements: scheme.placements
    };
    download("当前方案.json", JSON.stringify(payload, null, 2), "application/json");
  }

  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function bind() {
    $("export-help").innerHTML = EXPORT_HELP;
    $("college-prompt").value = COLLEGE_PROMPT;
    $("notice-body").innerHTML = NOTICE_HTML;
    fillUnitFilter();
    $("btn-open-import").onclick = () => { showModal("import-modal"); };
    $("btn-cancel-import").onclick = () => { hideModal("import-modal"); };
    $("btn-close-error").onclick = () => { hideModal("error-modal"); };
    $("btn-notice").onclick = () => openNotice(false);
    $("btn-notice-footer").onclick = () => openNotice(false);
    $("btn-close-notice").onclick = () => {
      hideModal("notice-modal");
      state.noticeSeen = true;
      saveState();
    };
    $("file-plan").onchange = (ev) => ev.target.files[0] && onPlanFile(ev.target.files[0]);
    $("file-compl").onchange = (ev) => ev.target.files[0] && onComplFile(ev.target.files[0]);
    $("file-college").onchange = (ev) => ev.target.files[0] && onCollegeFile(ev.target.files[0]);
    $("btn-submit-import").onclick = applyImport;
    $("btn-prefs").onclick = () => {
      if (!state.imported) {
        toast("请先导入培养方案和计划完成情况");
        return;
      }
      showModal("pref-modal");
    };
    $("btn-cancel-pref").onclick = () => {
      hideModal("pref-modal");
      render();
    };
    $("btn-save-pref").onclick = () => {
      if (state.prefs && !confirm("重新生成会覆盖方案一此前的排课，是否继续？")) return;
      state.prefs = {
        campus: $("pref-campus").value,
        pe: $("pref-pe").value,
        early: $("pref-early").value,
        noon: $("pref-noon").value,
        night: $("pref-night").value,
        weekend: $("pref-weekend").value
      };
      generateScheme1();
      state.activeScheme = 0;
      saveState();
      hideModal("pref-modal");
      render();
    };
    $("search-input").oninput = (ev) => { searchQuery = ev.target.value; catalogLimit = 80; renderCatalog(); };
    $("unit-filter").onchange = () => { catalogLimit = 80; renderCatalog(); };
    $("group-filter").onchange = () => { catalogLimit = 80; renderCatalog(); };
    $("btn-add-scheme").onclick = () => {
      if (state.schemes.length >= 5) return toast("最多五个方案");
      const n = state.schemes.length + 1;
      state.schemes.push({ id: "s" + Date.now(), name: "方案" + n, placements: {} });
      saveState();
      render();
    };
    $("btn-rename-scheme").onclick = () => {
      if (state.activeScheme === 0) return toast("方案一保留原名");
      const name = prompt("新的方案名称", currentScheme().name);
      if (name) {
        currentScheme().name = name;
        saveState();
        render();
      }
    };
    $("btn-delete-scheme").onclick = () => {
      if (state.activeScheme === 0) return toast("方案一不能删除");
      state.schemes.splice(state.activeScheme, 1);
      state.activeScheme = 0;
      saveState();
      render();
    };
    $("btn-clear-scheme").onclick = () => {
      currentScheme().placements = {};
      saveState();
      render();
    };
    $("btn-export").onclick = exportCurrentScheme;
    $("btn-export-json").onclick = exportJson;
    $("btn-import-json").onclick = () => $("file-json").click();
    $("file-json").onchange = async (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data.placements) throw new Error("json");
        currentScheme().placements = data.placements;
        saveState();
        render();
      } catch {
        showError("JSON 方案文件无法识别。");
      }
    };
    if (!state.noticeSeen) openNotice(true);
    render();
  }

  if (!CATALOG || !CATALOG.courses) {
    document.body.innerHTML = "<p>课程目录未能加载。</p>";
    return;
  }
  bind();
})();
