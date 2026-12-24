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
  const SCHEME_NAMES = ["方案一", "方案二", "方案三", "方案四", "方案五"];
  const CATALOG = window.NKU_CATALOG;
  const COLLEGE_PROMPT = `请阅读我上传的学院推荐课表 PDF，把它整理成排课页面能读取的 JSON。只根据这份 PDF 里实际看见的内容填写，不要补造课程、教师、节次或周次。输出且只输出一个 JSON 对象，字段包括 sourceTitle 和 classes。每个班级含 className、college、major、gradeOrClass、campus、sessions、blockedSlots、unreadableCells。weekday 用 1 到 7。requirement 只能是 必修、推荐 或 课表未标注。不要填写学生姓名或学号。`;
  const EXPORT_LINKS = {
    home: "https://eamis.nankai.edu.cn",
    plan: "https://eamis.nankai.edu.cn/eams/myPlan.action",
    compl: "https://eamis.nankai.edu.cn/eams/myPlanCompl.action"
  };

  const NOTICE_HTML = `
    <p>本页是 2026-2027 学年第二学期的静态选课课表。课程目录来自该学期选课手册，覆盖手册中的全校开课单位。</p>
    <p>请勿在本页输入教务账号或密码。培养方案、计划完成情况和学院课表只在你的浏览器里解析，不会上传到服务器。</p>
    <p>未导入时，左侧列出手册全部课程，不做分类，也不会预填必修。导入并确认偏好后，才会生成方案一。</p>
    <p>只有计划完成情况里标记为通过的课程算已修。成绩不参与判断。跨专业、辅修、微专业不在本页处理。</p>
    <p>导出选课表时不会写入姓名和学号。</p>
    <h3>如何从教务网页导出</h3>
    <ol>
      <li>用电脑浏览器打开 <a href="${EXPORT_LINKS.home}" target="_blank" rel="noopener noreferrer">教务系统</a> 并登录。账号密码只在教务系统输入。</li>
      <li>培养方案打开 <a href="${EXPORT_LINKS.plan}" target="_blank" rel="noopener noreferrer">培养方案页面</a>，点「培养方案」标签，看到带课程代码和学分的课程表后再保存。不要只保存文字说明页。</li>
      <li>计划完成情况打开 <a href="${EXPORT_LINKS.compl}" target="_blank" rel="noopener noreferrer">计划完成情况页面</a>，确认表格出现后保存。</li>
      <li>两份文件分开保存。Chrome / Edge 建议保存为「网页，单个文件 (.mhtml)」或「网页，全部 (.html)」；Firefox 保存为「网页，全部 (.html)」或「网页，仅 HTML (.html)」。</li>
      <li>不要用打印、PDF、Excel 或截图代替这两份网页文件。不要导入本人课表。</li>
      <li>学院推荐课表 PDF 可选，可直接上传并选择自己的班级。第二学期学院课表尚未内置。</li>
    </ol>
  `;

  const EXPORT_HELP = `
    <strong>从教务网页导出</strong>
    <ol>
      <li>登录 <a href="${EXPORT_LINKS.home}" target="_blank" rel="noopener noreferrer">教务系统</a>。本页不会询问账号密码。</li>
      <li>培养方案：打开 <a href="${EXPORT_LINKS.plan}" target="_blank" rel="noopener noreferrer">培养方案页面</a>，点「培养方案」标签，看到带课程代码和学分的课程表后按 Ctrl+S / Command+S 保存。不要只保存文字说明页。</li>
      <li>计划完成情况：打开 <a href="${EXPORT_LINKS.compl}" target="_blank" rel="noopener noreferrer">计划完成情况页面</a> 后保存。</li>
      <li>Chrome / Edge 建议保存为「网页，单个文件 (.mhtml)」或「网页，全部 (.html)」；Firefox 保存为「网页，全部 (.html)」或「网页，仅 HTML (.html)」。</li>
      <li>不要用打印、PDF、Excel 或截图代替这两份网页文件。不要导入本人课表。</li>
      <li>两份都选好且识别成功后才能提交。</li>
    </ol>
  `;

  let state = loadState();
  let pendingPlan = null;
  let pendingCompl = null;
  let pendingCollege = null;
  let collegeCleared = false;
  let slotFilter = null;
  let searchQuery = "";
  let catalogLimit = 80;
  let importedCache = null;
  let toastTimer = 0;
  let confirmWait = null;
  let dragCourseId = "";
  let lastStatText = {};
  let genSummary = null;

  const $ = (id) => document.getElementById(id);

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function defaultSchemes() {
    return SCHEME_NAMES.map((name, i) => ({
      id: "s" + (i + 1),
      name,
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
      preferredSeq: {},
      creditCap: null,
      genSummary: null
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

  function toast(msg, action) {
    const el = $("toast");
    window.clearTimeout(toastTimer);
    el.innerHTML = "";
    const text = document.createElement("span");
    text.textContent = msg;
    el.appendChild(text);
    if (action && action.label && action.onClick) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn";
      btn.textContent = action.label;
      btn.addEventListener("click", () => {
        window.clearTimeout(toastTimer);
        el.classList.remove("show");
        action.onClick();
      });
      el.appendChild(btn);
    }
    el.classList.add("show");
    toastTimer = window.setTimeout(() => el.classList.remove("show"), action ? 5200 : 2400);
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

  function openModals() {
    return Array.from(document.querySelectorAll(".modal")).filter((el) => !el.hidden);
  }

  function closeTopModal() {
    const open = openModals();
    const top = open[open.length - 1];
    if (!top) return;
    if (top.id === "notice-modal") {
      hideModal("notice-modal");
      state.noticeSeen = true;
      saveState();
      return;
    }
    if (top.id === "confirm-modal") {
      finishConfirm(false);
      return;
    }
    hideModal(top.id);
  }

  function askConfirm(title, text) {
    $("confirm-title").textContent = title;
    $("confirm-text").textContent = text;
    showModal("confirm-modal");
    return new Promise((resolve) => {
      confirmWait = resolve;
    });
  }

  function finishConfirm(ok) {
    hideModal("confirm-modal");
    if (confirmWait) {
      const resolve = confirmWait;
      confirmWait = null;
      resolve(ok);
    }
  }

  function flashStat(id, nextText) {
    const el = $(id);
    if (!el) return;
    if (lastStatText[id] === nextText) return;
    lastStatText[id] = nextText;
    el.classList.remove("is-flash");
    void el.offsetWidth;
    el.classList.add("is-flash");
  }

  function showError(msg) {
    $("error-text").textContent = msg || "无法识别这个文件，请换一种方式导入。";
    showModal("error-modal");
  }

  function setStatus(id, text, kind) {
    const el = $(id);
    el.textContent = text;
    el.classList.toggle("is-ok", kind === "ok");
    el.classList.toggle("is-err", kind === "err");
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

  function creditLabel(course) {
    if (!course) return "选课手册未说明";
    if (course.credits != null && course.credits !== "") return course.credits + " 学分";
    if (course.creditsLabel && course.creditsLabel !== "选课手册未说明" && !/学分/.test(course.creditsLabel)) {
      return course.creditsLabel + " 学分";
    }
    return course.creditsLabel || "选课手册未说明";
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
      if (/体育/.test(cats) || /体育/.test(row.name) || row.dept === "体育部") group = "pe";
      else if (/通识选修/.test(cats) || (/通识必修/.test(cats) && !required)) group = /通识选修/.test(cats) ? "gen_elec" : "gen_req";
      else if (/通识必修/.test(cats) || (/通识/.test(cats) && required)) group = "gen_req";
      else if (required) group = "major_req";
      const termStatus = courseTermStatus(row, semester);
      if (group === "gen_req" || group === "major_req") {
        if (termStatus.laterOnly) return;
        const hasTerm = termStatus.thisTerm || termStatus.earlier || termStatus.summerOnly;
        if (!hasTerm && (row.offerTerm || row.suggestedTerm)) return;
      }
      const handbookResolved = handbook;
      if (!handbookResolved && group === "pe") {
        if (state.prefs && state.prefs.pe === "no") return;
        pushCourse({
          id: "plan::" + row.name,
          name: row.name,
          unit: row.dept || "体育部",
          module: cats,
          credits: row.credits,
          creditsLabel: row.credits == null ? "选课手册未说明" : row.credits + " 学分",
          sections: [],
          missingHandbook: true
        }, { group: "pe", required, recommended: false, plan: row });
        return;
      }
      if (!handbookResolved && (group === "gen_req" || group === "major_req" || group === "major_elec" || group === "gen_elec")) {
        pushCourse({
          id: "plan::" + row.name,
          name: row.name,
          unit: row.dept || "",
          module: cats,
          credits: row.credits,
          creditsLabel: row.credits == null ? "选课手册未说明" : row.credits + " 学分",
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
        creditsLabel: row.credits != null ? row.credits + " 学分" : handbookResolved.creditsLabel,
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

  function candidateCourses() {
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
    return list;
  }

  function visibleCourses() {
    const unit = $("unit-filter").value;
    const group = $("group-filter").value;
    const q = searchQuery.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    return candidateCourses().filter((c) => {
      if (unit !== "all" && c.unit !== unit) return false;
      if (state.imported && group !== "all" && c.group !== group) return false;
      if (slotFilter && !(c.sections || []).some((sec) => sectionCoversSlot(sec, slotFilter))) return false;
      if (!tokens.length) return true;
      const blob = [c.name, c.unit, c.module, ...(c.sections || []).flatMap((s) => [s.seq, ...(s.teachers || [])])].join(" ").toLowerCase();
      return tokens.every((token) => blob.includes(token));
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

  function conflictSlots(placements) {
    const pairs = findConflicts(placements);
    const map = new Map();
    pairs.forEach(([a, b]) => {
      const start = Math.max(a.sess.start, b.sess.start);
      const end = Math.min(a.sess.end, b.sess.end);
      const key = a.sess.day + "|" + start + "|" + end;
      if (!map.has(key)) {
        map.set(key, { day: a.sess.day, start, end, names: new Set(), ids: new Set() });
      }
      const row = map.get(key);
      row.names.add(a.course.name);
      row.names.add(b.course.name);
      row.ids.add(a.course.id);
      row.ids.add(b.course.id);
    });
    return Array.from(map.values());
  }

  function campusOfSection(sec) {
    if (sec.campus) return sec.campus.split("/")[0];
    const hit = (sec.sessions || []).map((s) => s.campus).find(Boolean);
    return hit || "";
  }

  function sectionOnSelectedCampus(sec, prefs) {
    const campus = campusOfSection(sec);
    if (!prefs || !prefs.campus) return true;
    if (!campus || campus === "在线") return true;
    return campus === prefs.campus;
  }

  function courseHasCampusSection(course, prefs) {
    return (course.sections || []).some((sec) => sectionOnSelectedCampus(sec, prefs));
  }

  function slotBlockedByPref(sess, prefs, hardOnly) {
    if (!prefs || !sess.day) return false;
    const weekend = sess.day >= 6;
    const early = sess.start <= 1 && sess.end >= 1;
    const noon = sess.start <= 6 && sess.end >= 5;
    const night = sess.end >= 11;
    const rules = [
      [weekend, prefs.weekend],
      [early, prefs.early],
      [noon, prefs.noon],
      [night, prefs.night]
    ];
    return rules.some(([hit, mode]) => hit && (mode === "forbid" || (!hardOnly && mode === "avoid")));
  }

  function sectionPrefLevel(sec, prefs) {
    let level = 0;
    boundSessions(sec).forEach((sess) => {
      if (slotBlockedByPref(sess, prefs, true)) level = Math.max(level, 2);
      else if (slotBlockedByPref(sess, prefs, false)) level = Math.max(level, 1);
    });
    return level;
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

  function isCollegePreferred(course, sec) {
    const preferred = collegePreferredSeq(course, selectedCollegeClass());
    return Boolean(preferred && sec && sec.seq === preferred);
  }

  function sectionScore(course, sec, prefs, selectedClass) {
    let score = 0;
    const campus = campusOfSection(sec);
    if (prefs && prefs.campus && campus && campus !== "在线" && campus !== prefs.campus) score += 100;
    const preferred = collegePreferredSeq(course, selectedClass);
    if (preferred && sec.seq === preferred) score -= 200;
    boundSessions(sec).forEach((sess) => {
      if (slotBlockedByPref(sess, prefs, true)) score += 50;
      else if (slotBlockedByPref(sess, prefs, false)) score += 8;
    });
    if (sec.unscheduled) score += 5;
    return score;
  }

  function sectionAllowed(sec, prefs, allowHardPref, course) {
    if (!sectionOnSelectedCampus(sec, prefs)) return false;
    if (course && isCollegePreferred(course, sec)) return true;
    const hardPref = boundSessions(sec).some((sess) => slotBlockedByPref(sess, prefs, true));
    if (hardPref && !allowHardPref) return false;
    return true;
  }

  function generateScheme1() {
    const prefs = state.prefs;
    const selectedClass = selectedCollegeClass();
    const courses = classifyImported();
    const placements = {};
    const requiredAll = courses.filter((c) => c.required && c.group !== "pe" && c.unit !== "体育部");
    const required = requiredAll
      .filter((c) => (c.sections || []).length)
      .slice()
      .sort((a, b) => (a.sections.length - b.sections.length) || a.name.localeCompare(b.name, "zh"));
    const missingRequired = requiredAll.filter((c) => c.missingHandbook || !(c.sections || []).length).map((c) => c.name);
    const noCampusRequired = required.filter((c) => !courseHasCampusSection(c, prefs)).map((c) => c.name);
    const placeableRequired = required.filter((c) => courseHasCampusSection(c, prefs));
    const recommended = courses.filter((c) => c.recommended || c.group === "rec_elec");
    const pe = courses.filter((c) => c.group === "pe" || c.unit === "体育部");
    const droppedGenElec = [];

    function rankedSections(course, allowHardPref) {
      return (course.sections || [])
        .filter((sec) => sectionAllowed(sec, prefs, allowHardPref, course))
        .sort((a, b) => sectionScore(course, a, prefs, selectedClass) - sectionScore(course, b, prefs, selectedClass))
        .slice(0, 16);
    }

    function searchRequired(order, index, allowHardPref) {
      if (index >= order.length) return true;
      const course = order[index];
      const sections = rankedSections(course, allowHardPref);
      for (const sec of sections) {
        placements[course.id] = sec.seq;
        if (!findConflicts(placements).length && searchRequired(order, index + 1, allowHardPref)) return true;
        delete placements[course.id];
      }
      return false;
    }

    function clearRequired() {
      required.forEach((course) => { delete placements[course.id]; });
    }

    function reviewRequired(allowHardPref) {
      const orders = [
        placeableRequired,
        placeableRequired.slice().reverse(),
        placeableRequired.slice().sort((a, b) => b.sections.length - a.sections.length || a.name.localeCompare(b.name, "zh"))
      ];
      for (let i = 0; i < 2; i++) {
        clearRequired();
        if (searchRequired(orders[i], 0, allowHardPref)) return true;
      }
      return false;
    }

    function placeBestEffort(course, allowHardPref) {
      let sections = rankedSections(course, allowHardPref);
      if (!sections.length && !allowHardPref) sections = rankedSections(course, true);
      if (!sections.length) return;
      let best = null;
      let bestConflicts = Infinity;
      sections.forEach((sec) => {
        placements[course.id] = sec.seq;
        const count = findConflicts(placements).length;
        delete placements[course.id];
        if (count < bestConflicts) {
          bestConflicts = count;
          best = sec;
        }
      });
      const fallback = best || sections[0];
      if (fallback) placements[course.id] = fallback.seq;
    }

    if (!reviewRequired(false)) {
      if (!reviewRequired(true)) {
        clearRequired();
        placeableRequired.forEach((course) => placeBestEffort(course, true));
      }
    }

    function conflictsInvolving(courseId) {
      return findConflicts(placements).some((pair) => pair[0].course.id === courseId || pair[1].course.id === courseId);
    }

    function placeIfFits(course, allowHardPref) {
      const sections = rankedSections(course, allowHardPref);
      for (const sec of sections) {
        placements[course.id] = sec.seq;
        if (!conflictsInvolving(course.id)) return true;
        delete placements[course.id];
      }
      return false;
    }

    function dropConflictingGenElec() {
      Object.keys(placements).forEach((id) => {
        const course = getCourseById(id);
        if (!course) return;
        const optional = course.group === "gen_elec" || course.group === "rec_elec" || course.recommended;
        if (!optional) return;
        if (!conflictsInvolving(id)) return;
        if (course.group === "gen_elec") droppedGenElec.push(course.name);
        delete placements[id];
      });
    }

    function peSectionAllowed(course, sec, maxPrefLevel) {
      if (!sectionOnSelectedCampus(sec, prefs)) return false;
      if (isCollegePreferred(course, sec)) return true;
      return sectionPrefLevel(sec, prefs) <= maxPrefLevel;
    }

    function rankedPeSections(course, maxPrefLevel) {
      return (course.sections || [])
        .filter((sec) => peSectionAllowed(course, sec, maxPrefLevel))
        .sort((a, b) => {
          const levelDiff = sectionPrefLevel(a, prefs) - sectionPrefLevel(b, prefs);
          if (levelDiff) return levelDiff;
          return sectionScore(course, a, prefs, selectedClass) - sectionScore(course, b, prefs, selectedClass);
        });
    }

    function placePeAtLevel(pool, maxPrefLevel) {
      for (const course of pool) {
        const sections = rankedPeSections(course, maxPrefLevel);
        for (const sec of sections) {
          placements[course.id] = sec.seq;
          if (!conflictsInvolving(course.id)) return course;
          delete placements[course.id];
        }
      }
      return null;
    }

    let pePlaced = false;
    let peName = "";
    let peSeq = "";
    let pePrefLevel = 0;
    if (prefs && prefs.pe === "yes") {
      const peCampus = pe.filter((c) => !/体育保健/.test(c.name) && courseHasCampusSection(c, prefs));
      const pool = peCampus.filter((c) => (c.sections || []).length);
      const placedCourse = placePeAtLevel(pool, 0) || placePeAtLevel(pool, 1) || placePeAtLevel(pool, 2);
      if (placedCourse) {
        pePlaced = true;
        peName = placedCourse.name;
        peSeq = placements[placedCourse.id];
        pePrefLevel = sectionPrefLevel(getSection(placedCourse, peSeq), prefs);
      } else if (pool.length) {
        let best = null;
        pool.forEach((course) => {
          rankedPeSections(course, 2).forEach((sec) => {
            placements[course.id] = sec.seq;
            const count = findConflicts(placements).filter((pair) => pair[0].course.id === course.id || pair[1].course.id === course.id).length;
            delete placements[course.id];
            if (!best || count < best.count || (count === best.count && sectionPrefLevel(sec, prefs) < best.level)) {
              best = { course, sec, count, level: sectionPrefLevel(sec, prefs) };
            }
          });
        });
        if (best) {
          placements[best.course.id] = best.sec.seq;
          pePlaced = true;
          peName = best.course.name;
          peSeq = best.sec.seq;
          pePrefLevel = best.level;
        }
      }
    }
    let recPlaced = 0;
    recommended.forEach((course) => {
      if (placeIfFits(course, false)) recPlaced += 1;
    });
    dropConflictingGenElec();
    if (findConflicts(placements).length) {
      for (let pass = 0; pass < 2; pass++) {
        placeableRequired.forEach((course) => {
          placeBestEffort(course, false);
          if (!placements[course.id]) placeBestEffort(course, true);
        });
      }
      dropConflictingGenElec();
    }
    recPlaced = recommended.filter((course) => placements[course.id]).length;
    state.schemes[0].placements = placements;
    const requiredPlaced = required.filter((c) => placements[c.id]).length;
    const conflicts = conflictSlots(placements);
    const relaxedRequired = required.some((course) => {
      const seq = placements[course.id];
      if (!seq) return false;
      const sec = getSection(course, seq);
      return boundSessions(sec).some((sess) => slotBlockedByPref(sess, prefs, true));
    });
    genSummary = {
      requiredPlaced,
      requiredTotal: required.length,
      missingRequired,
      noCampusRequired,
      campus: prefs && prefs.campus,
      relaxed: relaxedRequired,
      relaxedRequired,
      peWanted: Boolean(prefs && prefs.pe === "yes"),
      pePlaced,
      peName,
      peSeq,
      pePrefLevel,
      recPlaced,
      recTotal: recommended.length,
      droppedGenElec,
      conflictCount: conflicts.length,
      total: Object.keys(placements).length,
      generatedPlacements: Object.assign({}, placements)
    };
    state.genSummary = genSummary;
    return genSummary;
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
    let creditCap = null;
    for (let r = 1; r < grid.length; r++) {
      const row = grid[r];
      const joined = row.join("");
      if (/全程总计/.test(joined) && idx.credits >= 0) {
        const cap = Number(row[idx.credits]);
        if (Number.isFinite(cap) && cap > 0) creditCap = cap;
      }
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
    return { courses, creditCap };
  }

  function parseInfoTable(doc) {
    const table = doc.querySelector("table.infoTable");
    const profile = { college: "", major: "", grade: "", creditCap: null };
    if (!table) return profile;
    const cells = Array.from(table.querySelectorAll("td,th")).map((cell) => cellText(cell));
    for (let i = 0; i < cells.length; i++) {
      const label = cells[i].replace(/\s+/g, "");
      const value = cells[i + 1] || "";
      if (/^院系[:：]?$/.test(label) || label === "院系:" || label === "院系：") profile.college = value;
      if (/专业/.test(label) && /专业方向|专业/.test(label)) profile.major = value;
      if (/^年级[:：]?$/.test(label) || label === "年级:" || label === "年级：") profile.grade = value;
      if (/要求学分/.test(label)) {
        const nums = String(value).split(/[^\d.]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0);
        if (nums.length) profile.creditCap = nums[0];
      }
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

  function looksLikePlan(html) {
    try { parsePlanHtml(html); return true; } catch { return false; }
  }

  function looksLikeCompl(html) {
    try { parseCompletionHtml(html); return true; } catch { return false; }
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
    const units = Array.from(new Set(candidateCourses().map((c) => c.unit).filter(Boolean)));
    select.innerHTML = '<option value="all">全部开课单位</option>' + units.map((u) => `<option value="${escapeHtml(u)}">${escapeHtml(u)}</option>`).join("");
    select.value = units.includes(current) ? current : "all";
  }

  function fillGroupFilter() {
    const rec = $("group-filter").querySelector('option[value="rec_elec"]');
    if (rec) rec.hidden = !(state.imported && state.college);
    if ($("group-filter").value === "rec_elec" && rec && rec.hidden) $("group-filter").value = "all";
  }

  function renderSchemes() {
    const wrap = $("scheme-tabs");
    wrap.innerHTML = state.schemes.map((s, i) => {
      const count = Object.keys(s.placements || {}).length;
      return `<button type="button" class="btn scheme-tab" role="tab" data-idx="${i}" aria-selected="${i === state.activeScheme}">${escapeHtml(s.name)}（${count}）</button>`;
    }).join("");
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
    $("btn-add-scheme").hidden = state.schemes.length >= 5;
    $("btn-rename-scheme").hidden = state.activeScheme === 0;
    $("btn-delete-scheme").hidden = state.activeScheme === 0;
    const hasPlacements = Object.keys(currentScheme().placements || {}).length > 0;
    $("btn-clear-scheme").hidden = !hasPlacements;
    $("btn-export").hidden = !hasPlacements;
    $("btn-export-json").hidden = !hasPlacements;
    $("btn-prefs").hidden = !state.imported;
    if (state.imported) {
      $("btn-prefs").textContent = state.prefs ? "偏好与重排方案一" : "设置偏好并生成方案一";
    }
  }

  function creditCap() {
    if (state.imported && state.creditCap) return state.creditCap;
    return (CATALOG && CATALOG.creditCapDefault) || 32;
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

  function mergedSessionText(sec) {
    const groups = new Map();
    boundSessions(sec).filter((s) => s.day && s.start).forEach((s) => {
      const key = s.day + "|" + s.start + "|" + s.end;
      if (!groups.has(key)) groups.set(key, []);
      if (s.weeks) groups.get(key).push(s.weeks);
    });
    if (!groups.size) return "手册未排时间";
    return Array.from(groups.entries()).map(([key, weeks]) => {
      const [day, start, end] = key.split("|");
      const weekText = weeks.length ? "（" + Array.from(new Set(weeks)).join("/") + "周）" : "";
      return "周" + DAYS[day] + start + "-" + end + "节" + weekText;
    }).join("；");
  }

  function sectionConflictName(course, sec) {
    const others = placedSessions(currentScheme().placements, course.id);
    for (const sess of boundSessions(sec)) {
      const hit = others.find((row) => sessionsConflict(sess, row.sess));
      if (hit) return hit.course.name;
    }
    return "";
  }

  function sortedSections(course) {
    const campusPref = state.prefs && state.prefs.campus;
    return (course.sections || []).slice().sort((a, b) => {
      const aCampus = campusOfSection(a);
      const bCampus = campusOfSection(b);
      const aHome = campusPref && aCampus === campusPref ? 0 : 1;
      const bHome = campusPref && bCampus === campusPref ? 0 : 1;
      if (aHome !== bHome) return aHome - bHome;
      const aHit = sectionConflictName(course, a) ? 1 : 0;
      const bHit = sectionConflictName(course, b) ? 1 : 0;
      return aHit - bHit;
    });
  }

  function defaultSeq(course) {
    const placed = currentScheme().placements[course.id];
    if (placed) return placed;
    if (state.preferredSeq[course.id]) return state.preferredSeq[course.id];
    const ranked = sortedSections(course);
    return (ranked[0] && ranked[0].seq) || "";
  }

  function renderCatalog() {
    fillUnitFilter();
    fillGroupFilter();
    const list = visibleCourses();
    $("catalog-title").textContent = state.imported ? "导入后的候选课程" : "手册全部课程";
    $("catalog-count").textContent = `共 ${list.length} 门` + (state.imported ? "" : "，未分类");
    $("group-filter-wrap").hidden = !state.imported;
    const box = $("catalog-list");
    const scheme = currentScheme();
    const shown = list.slice(0, catalogLimit);
    if (!list.length) {
      box.innerHTML = `<div class="empty-catalog"><p>没有符合当前筛选的课程。</p><button type="button" class="btn" id="btn-reset-filters">重置全部筛选</button></div>`;
      $("btn-reset-filters").onclick = resetFilters;
      return;
    }
    box.innerHTML = shown.map((course) => {
      const seq = defaultSeq(course);
      const options = sortedSections(course).map((sec) => {
        const teacher = (sec.teachers || []).join("、") || "教师未写";
        const campus = campusOfSection(sec) || "校区未写";
        const time = mergedSessionText(sec);
        const conflict = sectionConflictName(course, sec);
        const label = [sec.seq, campus, teacher, time].join("，") + (conflict ? "，与《" + conflict + "》冲突" : "");
        return `<option value="${escapeHtml(sec.seq)}" ${sec.seq === seq ? "selected" : ""}>${escapeHtml(label)}</option>`;
      }).join("");
      const groupClass = course.group || (course.required ? "req" : "");
      const placed = Boolean(scheme.placements[course.id]);
      const missing = Boolean(course.missingHandbook);
      return `<article class="course-card ${groupClass}${placed ? " is-placed" : ""}" draggable="${missing ? "false" : "true"}" data-course="${escapeHtml(course.id)}">
        <h3>${escapeHtml(course.name)}</h3>
        <div class="meta">${escapeHtml([course.unit || "", course.group ? groupLabel(course.group) : "", creditLabel(course)].filter(Boolean).join("，"))}</div>
        ${placed ? `<div class="placed-flag">已加入</div>` : ""}
        ${missing ? `<div class="meta">本学期选课手册未开课</div>` : `
        <div class="card-actions">
          <select data-seq-for="${escapeHtml(course.id)}">${options || "<option value=''>无教学班</option>"}</select>
          <button type="button" class="btn" data-add="${escapeHtml(course.id)}">${placed ? "移出课表" : "加入课表"}</button>
        </div>`}
      </article>`;
    }).join("") + (list.length > catalogLimit
      ? `<button type="button" class="btn" id="btn-more-courses">显示更多（剩余 ${list.length - catalogLimit} 门）</button>`
      : "");
    const more = $("btn-more-courses");
    if (more) more.onclick = () => { catalogLimit += 80; renderCatalog(); };

    box.querySelectorAll("[data-add]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (currentScheme().placements[btn.dataset.add]) removeCourse(btn.dataset.add);
        else addCourse(btn.dataset.add);
      });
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
        if (card.getAttribute("draggable") === "false") {
          ev.preventDefault();
          return;
        }
        dragCourseId = card.dataset.course;
        ev.dataTransfer.setData("text/plain", card.dataset.course);
        previewDrag(card.dataset.course);
      });
      card.addEventListener("dragend", clearDropPreview);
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

  function addCourse(courseId, seqOverride) {
    const course = getCourseById(courseId);
    if (!course) return;
    const sel = document.querySelector(`[data-seq-for="${courseId}"]`);
    const seq = seqOverride || (sel && sel.value) || defaultSeq(course);
    if (!seq) {
      toast("这门课没有可排的教学班");
      return;
    }
    currentScheme().placements[courseId] = seq;
    saveState();
    render();
  }

  function sectionHasLab(sec) {
    return boundSessions(sec).some((sess) => /组\s*\d+/.test(sess.room || "") || /实验/.test(sess.room || ""));
  }

  function removeCourse(courseId) {
    const scheme = currentScheme();
    const seq = scheme.placements[courseId];
    if (!seq) return;
    const course = getCourseById(courseId);
    const snapshot = { schemeIndex: state.activeScheme, courseId, seq };
    delete scheme.placements[courseId];
    saveState();
    render();
    const lab = course && sectionHasLab(getSection(course, seq));
    toast("已移出《" + ((course && course.name) || "课程") + "》" + (lab ? "（含绑定实验）" : ""), {
      label: "撤销",
      onClick: () => {
        state.activeScheme = snapshot.schemeIndex;
        currentScheme().placements[snapshot.courseId] = snapshot.seq;
        saveState();
        render();
      }
    });
  }

  function sessionSummary(sec) {
    const sessions = boundSessions(sec).filter((s) => s.day && s.start);
    if (!sessions.length) return { time: "手册未排时间", weeks: "", place: "" };
    const time = mergedSessionText(sec);
    const weeks = Array.from(new Set(sessions.map((s) => s.weeks).filter(Boolean))).join("/");
    const place = Array.from(new Set(sessions.map((s) => s.room || s.campus).filter(Boolean))).join("；");
    return { time, weeks, place };
  }

  function layoutDayBlocks(items) {
    const sorted = items.slice().sort((a, b) => a.start - b.start || a.end - b.end);
    const lanes = [];
    sorted.forEach((item) => {
      let lane = 0;
      while (lanes[lane] && lanes[lane] > item.start) lane += 1;
      item.lane = lane;
      lanes[lane] = item.end + 1;
    });
    const laneCount = Math.max(1, lanes.length);
    sorted.forEach((item) => { item.laneCount = laneCount; });
    return sorted;
  }

  function renderTimetable() {
    const grid = $("timetable");
    const scheme = currentScheme();
    const conflictIds = new Set(findConflicts(scheme.placements).flatMap((pair) => [pair[0].course.id, pair[1].course.id]));
    let html = `<div class="tt-h" style="grid-column:1;grid-row:1">节次</div>` + [1, 2, 3, 4, 5, 6, 7].map((d) => `<div class="tt-h" style="grid-column:${d + 1};grid-row:1">周${DAYS[d]}</div>`).join("");
    for (let p = 1; p <= 14; p++) {
      html += `<div class="tt-p" style="grid-column:1;grid-row:${p + 1}">${p}<br>${PERIODS[p - 1].start}</div>`;
      for (let d = 1; d <= 7; d++) {
        html += `<div class="tt-cell ${slotFilter && slotFilter.day === d && slotFilter.period === p ? "slot-active" : ""}" data-day="${d}" data-period="${p}" style="grid-column:${d + 1};grid-row:${p + 1}"></div>`;
      }
    }
    const byDay = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
    let maxLanes = 1;
    Object.entries(scheme.placements).forEach(([courseId, seq]) => {
      const course = getCourseById(courseId);
      if (!course) return;
      const sec = getSection(course, seq);
      const seen = new Set();
      boundSessions(sec).forEach((sess) => {
        if (!sess.day || !sess.start) return;
        const key = sess.day + "|" + sess.start + "|" + (sess.end || sess.start);
        if (seen.has(key)) return;
        seen.add(key);
        byDay[sess.day].push({ course, sec, sess, start: sess.start, end: sess.end || sess.start });
      });
    });
    for (let d = 1; d <= 7; d++) {
      const laid = layoutDayBlocks(byDay[d]);
      laid.forEach((item) => { maxLanes = Math.max(maxLanes, item.laneCount || 1); });
      laid.forEach((item) => {
        const info = sessionSummary(item.sec);
        const groupClass = item.course.group || (item.course.required ? "req" : "elec");
        const lab = sectionHasLab(item.sec) ? "含实验" : "";
        const width = 100 / item.laneCount;
        html += `<div class="block ${groupClass} ${conflictIds.has(item.course.id) ? "conflict" : ""}" draggable="true" data-block="${escapeHtml(item.course.id)}" title="${escapeHtml([item.course.name, item.sec.seq, (item.sec.teachers || []).join("、"), info.time, info.weeks, info.place].filter(Boolean).join("，"))}" style="grid-column:${d + 1};grid-row:${item.start + 1} / ${item.end + 2};width:calc(${width}% - 2px);margin-left:calc(${item.lane * width}% + 1px)">
          <button type="button" class="block-remove" data-remove="${escapeHtml(item.course.id)}" aria-label="移出${escapeHtml(item.course.name)}">×</button>
          <strong>${escapeHtml(item.course.name)}</strong><br>${escapeHtml(item.sec.seq)} ${escapeHtml((item.sec.teachers || []).join("、"))}<br>${escapeHtml("第" + item.start + (item.end !== item.start ? "–" + item.end : "") + "节")}${info.weeks ? " " + escapeHtml(info.weeks) + "周" : ""}${lab ? " " + lab : ""}
        </div>`;
      });
    }
    grid.innerHTML = html;
    grid.querySelectorAll(".tt-cell").forEach((cell) => {
      cell.addEventListener("click", () => {
        const day = Number(cell.dataset.day);
        const period = Number(cell.dataset.period);
        if (slotFilter && slotFilter.day === day && slotFilter.period === period) slotFilter = null;
        else slotFilter = { day, period };
        catalogLimit = 80;
        renderSlotFilter();
        renderCatalog();
        renderTimetable();
        $("catalog-list").scrollTop = 0;
      });
      cell.addEventListener("dragover", (ev) => {
        ev.preventDefault();
      });
      cell.addEventListener("drop", (ev) => {
        ev.preventDefault();
        const id = ev.dataTransfer.getData("text/plain") || dragCourseId;
        clearDropPreview();
        if (id) dropOnSlot(id, Number(cell.dataset.day), Number(cell.dataset.period));
      });
    });
    grid.querySelectorAll("[data-block]").forEach((el) => {
      el.addEventListener("click", (ev) => ev.stopPropagation());
      el.addEventListener("dragstart", (ev) => {
        ev.stopPropagation();
        dragCourseId = el.dataset.block;
        ev.dataTransfer.setData("text/plain", el.dataset.block);
        previewDrag(el.dataset.block);
      });
      el.addEventListener("dragend", clearDropPreview);
    });
    grid.querySelectorAll("[data-remove]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        removeCourse(btn.dataset.remove);
      });
    });
    renderUnscheduled();
    grid.style.minWidth = maxLanes > 1 ? (52 + 7 * 96 * maxLanes) + "px" : "";
    updateScrollHint();
  }

  function updateScrollHint() {
    const scroller = document.querySelector(".grid-scroll");
    const hint = $("grid-scroll-hint");
    if (!scroller || !hint) return;
    const overflow = scroller.scrollWidth > scroller.clientWidth + 2;
    hint.hidden = !overflow;
    hint.classList.toggle("is-visible", overflow);
  }

  function renderSlotFilter() {
    const box = $("slot-filter-text");
    if (!slotFilter) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    box.innerHTML = `<span>当前按周${DAYS[slotFilter.day]}第${slotFilter.period}节筛选</span><button type="button" class="btn" id="btn-clear-slot">清除时段筛选</button>`;
    $("btn-clear-slot").onclick = () => {
      slotFilter = null;
      catalogLimit = 80;
      renderSlotFilter();
      renderCatalog();
      renderTimetable();
    };
  }

  function renderUnscheduled() {
    const strip = $("unscheduled-strip");
    const scheme = currentScheme();
    const rows = [];
    Object.entries(scheme.placements).forEach(([courseId, seq]) => {
      const course = getCourseById(courseId);
      if (!course) return;
      const sec = getSection(course, seq);
      const timed = boundSessions(sec).some((s) => s.day && s.start);
      if (!timed || sec.unscheduled) rows.push({ course, sec });
    });
    if (!rows.length) {
      strip.hidden = true;
      strip.innerHTML = "";
      return;
    }
    strip.hidden = false;
    strip.innerHTML = `<strong>未排固定时间课程</strong><ul>` + rows.map((row) =>
      `<li class="unscheduled-item"><span>${escapeHtml(row.course.name)}，序号 ${escapeHtml(row.sec.seq)}，${escapeHtml((row.sec.teachers || []).join("、") || "教师未写")}</span><button type="button" class="btn" data-remove-uns="${escapeHtml(row.course.id)}">移出课表</button></li>`
    ).join("") + `</ul>`;
    strip.querySelectorAll("[data-remove-uns]").forEach((btn) => {
      btn.addEventListener("click", () => removeCourse(btn.dataset.removeUns));
    });
  }

  function previewDrag(courseId) {
    const course = getCourseById(courseId);
    if (!course) return;
    document.querySelectorAll(".tt-cell").forEach((cell) => {
      const slot = { day: Number(cell.dataset.day), period: Number(cell.dataset.period) };
      const covering = (course.sections || []).filter((sec) => sectionCoversSlot(sec, slot));
      cell.classList.remove("is-drop", "is-drop-bad");
      if (!covering.length) return;
      const conflict = covering.every((sec) => sectionConflictName(course, sec));
      cell.classList.add(conflict ? "is-drop-bad" : "is-drop");
    });
  }

  function clearDropPreview() {
    dragCourseId = "";
    document.querySelectorAll(".tt-cell").forEach((cell) => cell.classList.remove("is-drop", "is-drop-bad"));
  }

  function dropOnSlot(courseId, day, period) {
    const course = getCourseById(courseId);
    if (!course) return;
    const covering = sortedSections(course).filter((sec) => sectionCoversSlot(sec, { day, period }));
    if (!covering.length) {
      toast("该时段没有这门课的教学班");
      return;
    }
    const pick = covering.find((sec) => !sectionConflictName(course, sec)) || covering[0];
    addCourse(courseId, pick.seq);
  }

  function placementsEqual(a, b) {
    const left = a || {};
    const right = b || {};
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    if (leftKeys.length !== rightKeys.length) return false;
    return leftKeys.every((key, index) => key === rightKeys[index] && left[key] === right[key]);
  }

  function isPeCourse(course) {
    return Boolean(course && (course.group === "pe" || course.unit === "体育部"));
  }

  function liveScheme1Summary(generated) {
    const prefs = state.prefs;
    const placements = (state.schemes[0] && state.schemes[0].placements) || {};
    const courses = classifyImported();
    const requiredAll = courses.filter((c) => c.required && c.group !== "pe" && c.unit !== "体育部");
    const required = requiredAll.filter((c) => (c.sections || []).length);
    const missingRequired = requiredAll.filter((c) => c.missingHandbook || !(c.sections || []).length).map((c) => c.name);
    const unplacedRequired = required.filter((c) => !placements[c.id]);
    const noCampusRequired = unplacedRequired.filter((c) => !courseHasCampusSection(c, prefs)).map((c) => c.name);
    const unplacedOtherRequired = unplacedRequired.filter((c) => courseHasCampusSection(c, prefs)).map((c) => c.name);
    const recommended = courses.filter((c) => c.recommended || c.group === "rec_elec");
    const placedPe = Object.keys(placements).map((id) => getCourseById(id)).find((course) => isPeCourse(course) && placements[course.id]);
    const peSeq = placedPe ? placements[placedPe.id] : "";
    const peSec = placedPe ? getSection(placedPe, peSeq) : null;
    const relaxedRequired = required.some((course) => {
      const seq = placements[course.id];
      if (!seq) return false;
      const sec = getSection(course, seq);
      return boundSessions(sec).some((sess) => slotBlockedByPref(sess, prefs, true));
    });
    const crossCampus = [];
    Object.entries(placements).forEach(([id, seq]) => {
      const course = getCourseById(id);
      if (!course) return;
      const sec = getSection(course, seq);
      if (!sectionOnSelectedCampus(sec, prefs)) crossCampus.push(course.name);
    });
    const conflicts = conflictSlots(placements);
    return {
      requiredPlaced: required.filter((c) => placements[c.id]).length,
      requiredTotal: required.length,
      missingRequired,
      noCampusRequired,
      unplacedOtherRequired,
      campus: prefs && prefs.campus,
      relaxed: relaxedRequired,
      relaxedRequired,
      peWanted: Boolean(prefs && prefs.pe === "yes"),
      pePlaced: Boolean(placedPe),
      peName: placedPe ? placedPe.name : "",
      peSeq,
      pePrefLevel: peSec ? sectionPrefLevel(peSec, prefs) : 0,
      recPlaced: recommended.filter((course) => placements[course.id]).length,
      recTotal: recommended.length,
      droppedGenElec: (generated && generated.droppedGenElec) || [],
      conflictCount: conflicts.length,
      total: Object.keys(placements).length,
      crossCampus,
      live: true
    };
  }

  function schemeSummaryLines(summary, generatedView) {
    const lines = [
      generatedView
        ? `方案一已排出 ${summary.total} 门课，其中必修 ${summary.requiredPlaced} / ${summary.requiredTotal} 门。`
        : `当前方案一有 ${summary.total} 门课，其中必修 ${summary.requiredPlaced} / ${summary.requiredTotal} 门。`
    ];
    if (summary.missingRequired && summary.missingRequired.length) {
      lines.push("手册未找到开课、未能排入的必修：" + summary.missingRequired.join("、") + "。");
    }
    if (summary.noCampusRequired && summary.noCampusRequired.length) {
      const campusName = summary.campus || (state.prefs && state.prefs.campus) || "所选校区";
      lines.push("以下必修在" + campusName + "没有可排的班，" + (generatedView ? "未排入方案一：" : "当前未排入方案一：") + summary.noCampusRequired.join("、") + "。");
    }
    if (!generatedView && summary.unplacedOtherRequired && summary.unplacedOtherRequired.length) {
      lines.push("以下必修当前未排入方案一：" + summary.unplacedOtherRequired.join("、") + "。");
    }
    if (summary.relaxedRequired || summary.relaxed) lines.push("为排入必修，已放宽部分「不能排」时段偏好。");
    if (summary.peWanted) {
      if (summary.pePlaced) {
        lines.push((generatedView ? "已排入体育课" : "当前已排入体育课") + (summary.peName ? "：" + summary.peName : "") + (summary.peSeq ? "，序号 " + summary.peSeq : "") + "。");
      } else {
        lines.push(generatedView ? "本学期要选体育课，但没有找到可排入的体育班。" : "本学期要选体育课，但当前课表没有体育课。");
      }
      if (summary.pePlaced && summary.pePrefLevel === 2) {
        lines.push("没有不冲突且符合「不能排」偏好的体育班，已放宽体育课的「不能排」时段。");
      } else if (summary.pePlaced && summary.pePrefLevel === 1) {
        lines.push("没有不冲突且避开「尽量不排」时段的体育班，已排入仍占用该时段的体育课。");
      }
    }
    if (summary.recTotal) lines.push(`推荐选修排入 ${summary.recPlaced} / ${summary.recTotal} 门。`);
    if (generatedView && summary.droppedGenElec && summary.droppedGenElec.length) {
      lines.push("因与必修冲突，未排入通识选修：" + summary.droppedGenElec.join("、") + "。");
    }
    if (!generatedView && summary.crossCampus && summary.crossCampus.length) {
      lines.push("当前课表含自行安排的其他校区课程：" + summary.crossCampus.join("、") + "。");
    }
    if (summary.conflictCount) {
      lines.push(generatedView
        ? ("仍有 " + summary.conflictCount + " 处时间冲突。已复查排课，仍冲突的课已排出并在课表上标出。")
        : ("当前方案仍有 " + summary.conflictCount + " 处时间冲突，已在课表上标出。"));
    }
    return lines;
  }

  function renderGenSummary() {
    const box = $("gen-summary");
    const generated = genSummary || state.genSummary;
    if (!generated || state.activeScheme !== 0) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    const currentPlacements = (state.schemes[0] && state.schemes[0].placements) || {};
    const unchanged = generated.generatedPlacements
      ? placementsEqual(currentPlacements, generated.generatedPlacements)
      : generated.total === Object.keys(currentPlacements).length;
    const summary = unchanged ? generated : liveScheme1Summary(generated);
    const lines = schemeSummaryLines(summary, unchanged);
    if (!unchanged) {
      lines.push("生成时：方案一已排出 " + generated.total + " 门课，其中必修 " + generated.requiredPlaced + " / " + generated.requiredTotal + " 门。");
    }
    box.hidden = false;
    box.innerHTML = `<div>${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}</div><button type="button" class="btn" id="btn-close-summary">关闭说明</button>`;
    $("btn-close-summary").onclick = () => {
      genSummary = null;
      state.genSummary = null;
      saveState();
      renderGenSummary();
    };
  }

  function renderStats() {
    const scheme = currentScheme();
    const credits = creditStats(scheme.placements);
    const cap = creditCap();
    const creditText = credits.sum + " / " + cap + " 学分";
    $("stat-credits").textContent = creditText;
    const creditBar = $("stat-credits-bar");
    if (creditBar) {
      const ratio = Math.max(0, Math.min(1, credits.sum / cap));
      creditBar.style.transform = "scaleX(" + ratio + ")";
      creditBar.classList.toggle("is-over", credits.sum > cap);
    }
    const unknown = $("stat-credits-unknown");
    if (credits.unknown) {
      unknown.hidden = false;
      unknown.textContent = credits.unknown + " 门课程学分未能统计";
      unknown.title = "选课手册未写明该课学分，且当前导入材料未提供学分";
    } else {
      unknown.hidden = true;
      unknown.textContent = "";
    }
    $("stat-credits-note").textContent = state.imported && state.creditCap
      ? "只统计有学分的课程。学分上限以导入材料为准。"
      : "只统计有学分的课程。全校上限默认 32 学分，以学校规定为准。";
    $("stat-courses").textContent = Object.keys(scheme.placements).length + " 门";
    const slots = conflictSlots(scheme.placements);
    $("stat-conflicts").textContent = slots.length + " 处";
    $("conflict-banner").hidden = !slots.length;
    $("conflict-banner").innerHTML = slots.length
      ? `<strong>当前方案有 ${slots.length} 处时间冲突</strong><ul>` + slots.map((slot) => {
        const names = Array.from(slot.names).map((n) => "《" + escapeHtml(n) + "》").join("与");
        const period = slot.start === slot.end ? "第" + slot.start + "节" : "第" + slot.start + "–" + slot.end + "节";
        return `<li>周${DAYS[slot.day]} ${period}：${names}冲突 <button type="button" class="btn" data-locate-day="${slot.day}" data-locate-period="${slot.start}">定位换班</button></li>`;
      }).join("") + `</ul>`
      : "";
    $("conflict-banner").querySelectorAll("[data-locate-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        slotFilter = { day: Number(btn.dataset.locateDay), period: Number(btn.dataset.locatePeriod) };
        catalogLimit = 80;
        renderSlotFilter();
        renderCatalog();
        renderTimetable();
        $("catalog-list").scrollTop = 0;
      });
    });
    $("stat-import").textContent = state.imported ? "已导入" : "未导入";
    $("stat-conflicts").closest(".stat").classList.toggle("is-conflict", slots.length > 0);
    if (state.imported && state.profile) {
      $("stat-profile").textContent = [state.profile.college, state.profile.major, state.profile.grade, "第" + currentSemesterIndex() + "学期"].filter(Boolean).join("，");
    } else {
      $("stat-profile").textContent = "未导入时列出手册全部课程，不做分类。";
    }
    flashStat("stat-credits", creditText);
    flashStat("stat-courses", $("stat-courses").textContent);
    flashStat("stat-conflicts", $("stat-conflicts").textContent);
    flashStat("stat-import", $("stat-import").textContent);
  }

  function renderStageHint() {
    const hint = $("stage-hint");
    if (!state.imported) {
      hint.textContent = "点「导入材料」自动生成方案一，或直接在左侧选课手动排课。点击格子可按该时段反查课程，再点同一格收回。拖到有课的格子会按该时段选班。正课与实验保持绑定。";
      return;
    }
    if (state.activeScheme > 0) {
      hint.textContent = "当前为手动排课方案，调整偏好重排只会更新方案一。点击格子可按该时段反查课程，再点同一格收回。";
      return;
    }
    hint.textContent = "点击格子可按该时段反查课程，再点同一格收回。拖到有课的格子会按该时段选班。正课与实验保持绑定。";
  }

  function render() {
    renderSchemes();
    renderStats();
    renderCatalog();
    renderTimetable();
    renderSlotFilter();
    renderGenSummary();
    renderStageHint();
    document.querySelector(".catalog").classList.toggle("is-imported", state.imported);
  }

  function resetFilters() {
    searchQuery = "";
    $("search-input").value = "";
    $("unit-filter").value = "all";
    $("group-filter").value = "all";
    slotFilter = null;
    catalogLimit = 80;
    render();
  }

  function openNotice(force) {
    $("notice-body").innerHTML = NOTICE_HTML;
    showModal("notice-modal");
    if (force) state.noticeSeen = true;
  }

  function refreshImportReady() {
    $("btn-submit-import").disabled = !(pendingPlan && pendingCompl);
  }

  function fillCollegePicker(data, preferredName) {
    const sel = $("class-pick");
    const profile = (pendingCompl && pendingCompl.profile) || state.profile || {};
    sel.innerHTML = data.classes.map((c) => `<option value="${escapeHtml(c.className)}">${escapeHtml(c.className)}</option>`).join("");
    const match = data.classes.find((c) => {
      const blob = [c.className, c.college, c.major, c.gradeOrClass].join(" ");
      return (profile.major && blob.includes(profile.major)) || (profile.college && blob.includes(profile.college));
    });
    sel.value = preferredName || (match && match.className) || (data.classes[0] && data.classes[0].className) || "";
    $("class-pick-wrap").hidden = false;
  }

  function collegeReadout(data) {
    const cls = (data.classes || []).find((c) => c.className === $("class-pick").value) || data.classes[0];
    const sessions = (cls && cls.sessions) || [];
    const unread = ((cls && cls.unreadableCells) || data.unreadableCells || []).length;
    let text = "已识别 " + data.classes.length + " 个班级，当前班级共 " + sessions.length + " 门课。";
    if (unread) text += " 有 " + unread + " 个格子文字重叠或残缺，可展开下方备用方式整理。";
    return text;
  }

  async function onPlanFile(file) {
    $("plan-filename").textContent = file.name;
    try {
      const html = await readPageFile(file);
      if (!looksLikePlan(html) && looksLikeCompl(html)) {
        pendingPlan = null;
        setStatus("plan-status", "这个文件是计划完成情况，请放到下一个框。", "err");
        showError("培养方案框里放的是计划完成情况。请把培养方案放到第一个框，计划完成情况放到第二个框。");
        refreshImportReady();
        return;
      }
      pendingPlan = parsePlanHtml(html);
      setStatus("plan-status", "已识别培养方案课程表，共 " + pendingPlan.courses.length + " 门课程。", "ok");
    } catch (err) {
      pendingPlan = null;
      setStatus("plan-status", "未能识别", "err");
      $("btn-submit-import").disabled = true;
      showError("培养方案文件无法识别。请打开培养方案页面的「培养方案」标签，保存为 .mhtml 或 .html。");
    }
    refreshImportReady();
  }

  async function onComplFile(file) {
    $("compl-filename").textContent = file.name;
    try {
      const html = await readPageFile(file);
      if (!looksLikeCompl(html) && looksLikePlan(html)) {
        pendingCompl = null;
        setStatus("compl-status", "这个文件是培养方案，请放到上一个框。", "err");
        showError("计划完成情况框里放的是培养方案。请把培养方案放到第一个框，计划完成情况放到第二个框。");
        refreshImportReady();
        return;
      }
      pendingCompl = parseCompletionHtml(html);
      const profile = pendingCompl.profile || {};
      const bits = [profile.college, profile.major, profile.grade ? profile.grade + "级" : ""].filter(Boolean).join("，");
      setStatus("compl-status", "已识别：" + (bits || "计划完成情况") + "，已通过 " + pendingCompl.passedNames.length + " 门。", "ok");
    } catch (err) {
      pendingCompl = null;
      setStatus("compl-status", "未能识别", "err");
      showError("计划完成情况文件无法识别。请打开计划完成情况页面后，保存为 .mhtml 或 .html。");
    }
    refreshImportReady();
  }

  async function onCollegeFile(file) {
    $("college-filename").textContent = file.name;
    collegeCleared = false;
    try {
      pendingCollege = await parseCollegeFile(file);
      fillCollegePicker(pendingCollege, "");
      setStatus("college-status", collegeReadout(pendingCollege), "ok");
      $("btn-remove-college").hidden = false;
    } catch (err) {
      pendingCollege = null;
      $("class-pick-wrap").hidden = true;
      setStatus("college-status", "未能识别学院课表。可重新上传 PDF，或改用整理后的 JSON。", "err");
      showError("学院课表文件无法识别。请直接上传学院课表 PDF，或上传整理后的 JSON。");
    }
  }

  function prepareImportModal() {
    $("import-retain-note").hidden = !state.imported;
    collegeCleared = false;
    if (state.imported) {
      pendingPlan = pendingPlan || { courses: state.planCourses || [], creditCap: state.creditCap };
      pendingCompl = pendingCompl || { profile: state.profile || {}, passedNames: state.passedNames || [], rowCount: (state.passedNames || []).length };
      if (!pendingCollege && state.college) pendingCollege = state.college;
      if (pendingPlan) setStatus("plan-status", "已保留上次导入的培养方案，共 " + pendingPlan.courses.length + " 门课程。", "ok");
      if (pendingCompl) {
        const profile = pendingCompl.profile || {};
        const bits = [profile.college, profile.major, profile.grade ? profile.grade + "级" : ""].filter(Boolean).join("，");
        setStatus("compl-status", "已保留上次导入：" + (bits || "计划完成情况") + "，已通过 " + (pendingCompl.passedNames || []).length + " 门。", "ok");
      }
      if (pendingCollege) {
        fillCollegePicker(pendingCollege, state.selectedClassName);
        setStatus("college-status", collegeReadout(pendingCollege), "ok");
        $("btn-remove-college").hidden = false;
      }
    } else {
      $("btn-remove-college").hidden = !pendingCollege;
    }
    refreshImportReady();
  }

  function applyImport() {
    if (!pendingPlan || !pendingCompl) return;
    state.imported = true;
    state.planCourses = pendingPlan.courses;
    state.passedNames = pendingCompl.passedNames;
    state.profile = pendingCompl.profile;
    state.creditCap = pendingPlan.creditCap || (pendingCompl.profile && pendingCompl.profile.creditCap) || state.creditCap || null;
    if (collegeCleared) {
      state.college = null;
      state.selectedClassName = "";
    } else if (pendingCollege) {
      state.college = pendingCollege;
      state.selectedClassName = $("class-pick").value || (pendingCollege.classes[0] && pendingCollege.classes[0].className) || "";
    }
    saveState();
    importedCache = null;
    hideModal("import-modal");
    render();
    openPrefModal();
  }

  function fillPrefForm() {
    const prefs = state.prefs || { campus: "津南", pe: "yes", early: "allow", noon: "allow", night: "allow", weekend: "allow" };
    $("pref-campus").value = prefs.campus || "津南";
    $("pref-pe").value = prefs.pe || "yes";
    $("pref-early").value = prefs.early || "allow";
    $("pref-noon").value = prefs.noon || "allow";
    $("pref-night").value = prefs.night || "allow";
    $("pref-weekend").value = prefs.weekend || "allow";
    $("btn-save-pref").textContent = state.prefs ? "确认并重排方案一" : "确认并生成方案一";
    if (!state.prefs) {
      $("pref-lead").textContent = "确认偏好后才会生成方案一。之后可以改偏好，并用同一份导入数据重新生成。";
    } else if (state.activeScheme > 0) {
      $("pref-lead").textContent = "方案一已经生成过。确认后会重排方案一，不会改动当前打开的手动方案。重新生成前会再确认一次。";
    } else {
      $("pref-lead").textContent = "方案一已经生成过。下面是上次保存的偏好。确认后会重排方案一，此前排课会被覆盖。";
    }
  }

  function openPrefModal() {
    fillPrefForm();
    showModal("pref-modal");
  }

  function csvEscape(value) {
    const text = String(value == null ? "" : value);
    if (/[",\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function schemeHasCourses(scheme) {
    return Object.keys((scheme && scheme.placements) || {}).length > 0;
  }

  function exportCurrentScheme() {
    const scheme = currentScheme();
    if (!schemeHasCourses(scheme)) {
      toast("当前方案还没有课程，不能导出空表");
      return;
    }
    const lines = ["课程名称,选课序号,分类,学分,教师,上课时间,周次,校区,教室,开课单位"];
    Object.entries(scheme.placements).forEach(([id, seq]) => {
      const course = getCourseById(id);
      if (!course) return;
      const sec = getSection(course, seq) || {};
      const info = sessionSummary(sec);
      const credit = course.credits == null ? "选课手册未说明" : course.credits;
      lines.push([
        course.name,
        seq,
        groupLabel(course.group) || "",
        credit,
        (sec.teachers || []).join("、"),
        info.time,
        info.weeks,
        campusOfSection(sec),
        info.place,
        course.unit || ""
      ].map(csvEscape).join(","));
    });
    download(scheme.name + "-" + CATALOG.semesterCode + ".csv", "\uFEFF" + lines.join("\r\n"), "text/csv;charset=utf-8");
    toast("已导出「" + scheme.name + "」选课表");
  }

  function exportJson() {
    const scheme = currentScheme();
    if (!schemeHasCourses(scheme)) {
      toast("当前方案还没有课程，不能备份空方案");
      return;
    }
    const payload = {
      semester: CATALOG.semesterCode,
      schemeName: scheme.name,
      placements: scheme.placements
    };
    download(scheme.name + "-" + CATALOG.semesterCode + ".json", JSON.stringify(payload, null, 2), "application/json");
    toast("已备份「" + scheme.name + "」");
  }

  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function nextSchemeName() {
    const used = new Set(state.schemes.map((s) => s.name));
    return SCHEME_NAMES.find((name) => name !== "方案一" && !used.has(name)) || "";
  }

  function bindFilePickers() {
    document.querySelectorAll("[data-file-for]").forEach((btn) => {
      btn.addEventListener("click", () => $(btn.dataset.fileFor).click());
    });
  }

  function bindModals() {
    document.querySelectorAll(".modal").forEach((modal) => {
      modal.addEventListener("click", (ev) => {
        if (ev.target === modal) closeTopModal();
      });
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeTopModal();
    });
  }

  function bind() {
    $("export-help").innerHTML = EXPORT_HELP;
    $("college-prompt").value = COLLEGE_PROMPT;
    $("notice-body").innerHTML = NOTICE_HTML;
    fillUnitFilter();
    bindFilePickers();
    bindModals();
    $("btn-open-import").onclick = () => {
      prepareImportModal();
      showModal("import-modal");
    };
    $("btn-cancel-import").onclick = () => { hideModal("import-modal"); };
    $("btn-close-error").onclick = () => { hideModal("error-modal"); };
    $("btn-notice-footer").onclick = () => openNotice(false);
    $("btn-close-notice").onclick = () => {
      hideModal("notice-modal");
      state.noticeSeen = true;
      saveState();
    };
    $("btn-notice-import").onclick = () => {
      hideModal("notice-modal");
      state.noticeSeen = true;
      saveState();
      prepareImportModal();
      showModal("import-modal");
    };
    $("file-plan").onchange = (ev) => {
      const file = ev.target.files[0];
      ev.target.value = "";
      if (file) onPlanFile(file);
    };
    $("file-compl").onchange = (ev) => {
      const file = ev.target.files[0];
      ev.target.value = "";
      if (file) onComplFile(file);
    };
    $("file-college").onchange = (ev) => {
      const file = ev.target.files[0];
      ev.target.value = "";
      if (file) onCollegeFile(file);
    };
    $("class-pick").onchange = () => {
      if (pendingCollege) setStatus("college-status", collegeReadout(pendingCollege), "ok");
    };
    $("btn-remove-college").onclick = () => {
      pendingCollege = null;
      collegeCleared = true;
      $("class-pick-wrap").hidden = true;
      $("college-filename").textContent = "未选择文件";
      $("btn-remove-college").hidden = true;
      setStatus("college-status", "已移除学院课表。提交后将只按培养方案和计划完成情况排课。", "");
    };
    $("btn-copy-prompt").onclick = async () => {
      try {
        await navigator.clipboard.writeText(COLLEGE_PROMPT);
        toast("已复制提示词");
      } catch {
        $("college-prompt").select();
        toast("请手动复制提示词");
      }
    };
    $("btn-submit-import").onclick = applyImport;
    $("btn-prefs").onclick = () => {
      if (!state.imported) {
        toast("请先导入培养方案和计划完成情况");
        return;
      }
      openPrefModal();
    };
    $("btn-cancel-pref").onclick = () => {
      hideModal("pref-modal");
      render();
    };
    $("btn-save-pref").onclick = async () => {
      if (state.prefs) {
        const ok = await askConfirm("重新生成方案一", "重新生成会覆盖方案一此前的排课，是否继续？");
        if (!ok) return;
      }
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
      toast("方案一已生成，共 " + Object.keys(state.schemes[0].placements).length + " 门课");
    };
    $("search-input").oninput = (ev) => { searchQuery = ev.target.value; catalogLimit = 80; renderCatalog(); };
    $("unit-filter").onchange = () => { catalogLimit = 80; renderCatalog(); };
    $("group-filter").onchange = () => { catalogLimit = 80; renderCatalog(); };
    $("btn-add-scheme").onclick = () => {
      if (state.schemes.length >= 5) return;
      const name = nextSchemeName();
      if (!name) return;
      state.schemes.push({ id: "s" + Date.now(), name, placements: {} });
      state.activeScheme = state.schemes.length - 1;
      saveState();
      render();
      toast("已新增并打开「" + name + "」");
    };
    $("btn-rename-scheme").onclick = () => {
      if (state.activeScheme === 0) return;
      $("rename-input").value = currentScheme().name;
      $("rename-error").hidden = true;
      showModal("rename-modal");
      $("rename-input").focus();
    };
    $("btn-rename-cancel").onclick = () => hideModal("rename-modal");
    $("btn-rename-ok").onclick = () => {
      const name = $("rename-input").value.trim();
      if (name.length < 1 || name.length > 12) {
        $("rename-error").hidden = false;
        $("rename-error").textContent = "名称需为 1 至 12 个字。";
        return;
      }
      currentScheme().name = name;
      saveState();
      hideModal("rename-modal");
      render();
    };
    $("btn-delete-scheme").onclick = async () => {
      if (state.activeScheme === 0) return;
      const scheme = currentScheme();
      const count = Object.keys(scheme.placements || {}).length;
      const ok = await askConfirm("删除方案", "确定删除「" + scheme.name + "」（含 " + count + " 门课）？");
      if (!ok) return;
      state.schemes.splice(state.activeScheme, 1);
      state.activeScheme = 0;
      saveState();
      render();
    };
    $("btn-clear-scheme").onclick = async () => {
      const scheme = currentScheme();
      const count = Object.keys(scheme.placements || {}).length;
      if (!count) return;
      const ok = await askConfirm("清空当前方案", "确定清空「" + scheme.name + "」中的 " + count + " 门课？");
      if (!ok) return;
      scheme.placements = {};
      saveState();
      render();
    };
    $("btn-confirm-cancel").onclick = () => finishConfirm(false);
    $("btn-confirm-ok").onclick = () => finishConfirm(true);
    $("btn-export").onclick = exportCurrentScheme;
    $("btn-export-json").onclick = exportJson;
    $("btn-import-json").onclick = () => $("file-json").click();
    $("file-json").onchange = async (ev) => {
      const file = ev.target.files[0];
      ev.target.value = "";
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data.placements) throw new Error("json");
        const count = Object.keys(currentScheme().placements || {}).length;
        if (count) {
          const ok = await askConfirm("导入备份", "导入将替换「" + currentScheme().name + "」当前的 " + count + " 门课，是否继续？");
          if (!ok) return;
        }
        currentScheme().placements = data.placements;
        saveState();
        render();
        toast("已导入到「" + currentScheme().name + "」，共 " + Object.keys(data.placements).length + " 门课");
      } catch {
        showError("JSON 方案文件无法识别。");
      }
    };
    window.addEventListener("resize", updateScrollHint);
    if (!state.noticeSeen) openNotice(true);
    render();
  }

  if (!CATALOG || !CATALOG.courses) {
    document.body.innerHTML = "<p>课程目录未能加载。</p>";
    return;
  }
  bind();
})();
