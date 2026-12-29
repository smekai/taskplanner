// src/core/util/time.ts
var TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/;
var ZONED_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|([+-])([01]\d|2[0-3]):([0-5]\d))$/;
var MS_PER_MINUTE = 6e4;
function parseTimestamp(value) {
  const text = value?.trim() ?? "";
  const zoned = ZONED_ISO_RE.exec(text);
  if (zoned) return parseZonedIso(zoned);
  const match = TIMESTAMP_RE.exec(text);
  if (!match) return null;
  const captures = match.slice(1);
  const parts = captures.map((part) => Number(part ?? 0));
  return utcDate([
    captureAt(parts, 0),
    captureAt(parts, 1),
    captureAt(parts, 2),
    captureAt(parts, 3),
    captureAt(parts, 4),
    0
  ]);
}
function captureAt(parts, index) {
  return parts[index] ?? 0;
}
function parseZonedIso(match) {
  const captures = match.slice(1);
  const parts = captures.map((part) => Number(part ?? 0));
  const wallClock = utcDate([
    captureAt(parts, 0),
    captureAt(parts, 1),
    captureAt(parts, 2),
    captureAt(parts, 3),
    captureAt(parts, 4),
    captureAt(parts, 5)
  ]);
  if (!wallClock) return null;
  const offsetSign = match[7] === "-" ? -1 : 1;
  const offset = offsetSign * (captureAt(parts, 7) * 60 + captureAt(parts, 8));
  return new Date(wallClock.getTime() - offset * MS_PER_MINUTE);
}
function utcDate(parts) {
  const [year, month, ...rest] = parts;
  const date = new Date(Date.UTC(year, month - 1, ...rest));
  const readBack = [
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds()
  ];
  return readBack.every((value, index) => value === parts[index]) ? date : null;
}
function currentDate(now = /* @__PURE__ */ new Date()) {
  return now.toISOString().slice(0, 10);
}
function isWaiting(waitingUntil, now = /* @__PURE__ */ new Date()) {
  const until = parseTimestamp(waitingUntil);
  return until !== null && currentDate(until) > currentDate(now);
}

// src/core/util/cron.ts
var MINUTE = { min: 0, max: 59 };
var HOUR = { min: 0, max: 23 };
var DAY_OF_MONTH = { min: 1, max: 31 };
var MONTH = {
  min: 1,
  max: 12,
  names: ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
};
var DAY_OF_WEEK = {
  min: 0,
  max: 7,
  names: ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]
};
var FIELD_SPECS = [MINUTE, HOUR, DAY_OF_MONTH, MONTH, DAY_OF_WEEK];
var MACROS = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *"
};
var SEARCH_DAYS = 366 * 29;
var MS_PER_MINUTE2 = 6e4;
var MS_PER_HOUR = 36e5;
var MS_PER_DAY = 864e5;
function valueOf(token, spec) {
  if (/^\d+$/.test(token)) {
    const value = Number(token);
    return value >= spec.min && value <= spec.max ? value : void 0;
  }
  const index = spec.names?.indexOf(token.toUpperCase()) ?? -1;
  return index >= 0 ? index + (spec === MONTH ? 1 : 0) : void 0;
}
function boundsOf(range, isOpenEnded, spec) {
  if (range === "*") return { from: spec.min, to: spec.max };
  const [low = "", high, ...extra] = range.split("-");
  const from = valueOf(low, spec);
  if (from === void 0 || extra.length > 0) return void 0;
  if (high === void 0) return { from, to: isOpenEnded ? spec.max : from };
  const to = valueOf(high, spec);
  return to === void 0 || from > to ? void 0 : { from, to };
}
function valuesOf(item, spec) {
  const [, range, stepText] = /^([^/]+)(?:\/(\d+))?$/.exec(item) ?? [];
  const step = Number(stepText ?? 1);
  if (range === void 0 || step < 1) return void 0;
  const bounds = boundsOf(range, stepText !== void 0, spec);
  if (!bounds) return void 0;
  const values = [];
  for (let value = bounds.from; value <= bounds.to; value += step) values.push(value);
  return values;
}
function parseField(field, spec) {
  const allowed = new Array(spec.max + 1).fill(false);
  for (const item of (field ?? "").split(",")) {
    const values = valuesOf(item, spec);
    if (!values) return void 0;
    for (const value of values) allowed[value] = true;
  }
  return allowed;
}
function parsedFields(fields) {
  const [minutes, hours, daysOfMonth, months, daysOfWeek] = FIELD_SPECS.map(
    (spec, index) => parseField(fields[index], spec)
  );
  if (!minutes || !hours || !daysOfMonth || !months || !daysOfWeek) return void 0;
  return [minutes, hours, daysOfMonth, months, daysOfWeek];
}
function parseCron(expression) {
  const trimmed = expression?.trim() ?? "";
  const fields = (MACROS[trimmed.toLowerCase()] ?? trimmed).split(/\s+/);
  if (fields.length !== FIELD_SPECS.length) return void 0;
  const parsed = parsedFields(fields);
  if (!parsed) return void 0;
  const [minutes, hours, daysOfMonth, months, daysOfWeek] = parsed;
  if (daysOfWeek[7]) daysOfWeek[0] = true;
  return {
    minutes,
    hours,
    daysOfMonth,
    months,
    daysOfWeek,
    dayOfMonthRestricted: !fields[2]?.startsWith("*"),
    dayOfWeekRestricted: !fields[4]?.startsWith("*")
  };
}
function isValidCron(expression) {
  return parseCron(expression) !== void 0;
}
function dayMatches(schedule, day) {
  if (!schedule.months[day.getUTCMonth() + 1]) return false;
  const byMonthDay = schedule.daysOfMonth[day.getUTCDate()] === true;
  const byWeekDay = schedule.daysOfWeek[day.getUTCDay()] === true;
  if (schedule.dayOfMonthRestricted && schedule.dayOfWeekRestricted) return byMonthDay || byWeekDay;
  return byMonthDay && byWeekDay;
}
function lastAllowedAtOrBelow(allowed, limit) {
  for (let value = limit; value >= 0; value--) {
    if (allowed[value]) return value;
  }
  return void 0;
}
function lastFireOfDay({ hours, minutes }, latestHour, latestMinute) {
  const minuteNow = lastAllowedAtOrBelow(minutes, latestMinute);
  if (hours[latestHour] && minuteNow !== void 0) {
    return latestHour * MS_PER_HOUR + minuteNow * MS_PER_MINUTE2;
  }
  const hour = lastAllowedAtOrBelow(hours, latestHour - 1);
  const minute = lastAllowedAtOrBelow(minutes, 59);
  if (hour === void 0 || minute === void 0) return void 0;
  return hour * MS_PER_HOUR + minute * MS_PER_MINUTE2;
}
function previousFire(schedule, now) {
  const startOfToday = Math.floor(now.getTime() / MS_PER_DAY) * MS_PER_DAY;
  for (let back = 0; back <= SEARCH_DAYS; back++) {
    const dayStart = startOfToday - back * MS_PER_DAY;
    if (!dayMatches(schedule, new Date(dayStart))) continue;
    const fire = back === 0 ? lastFireOfDay(schedule, now.getUTCHours(), now.getUTCMinutes()) : lastFireOfDay(schedule, 23, 59);
    if (fire !== void 0) return new Date(dayStart + fire);
  }
  return void 0;
}
function scheduleFiredSince(tasks, since, now) {
  for (const task of tasks) {
    const schedule = parseCron(task.repeats);
    const fired = schedule ? previousFire(schedule, now) : void 0;
    if (fired !== void 0 && fired.getTime() > since.getTime()) return true;
  }
  return false;
}
function isDue(repeats, lastRun, now = /* @__PURE__ */ new Date()) {
  const schedule = parseCron(repeats);
  if (!schedule) return false;
  const fired = previousFire(schedule, now);
  if (!fired) return false;
  const last = parseTimestamp(lastRun);
  return last === null || fired.getTime() > last.getTime();
}

// src/core/model/state.ts
var STATE_NAMES = {
  backlog: "Backlog",
  next: "Next",
  inProgress: "In Progress",
  done: "Done",
  rejected: "Rejected",
  recurring: "Recurring"
};
var DEFAULT_STATES = [
  { name: STATE_NAMES.backlog, fileName: "BACKLOG.md", order: 0 },
  { name: STATE_NAMES.next, fileName: "NEXT.md", order: 1 },
  { name: STATE_NAMES.inProgress, fileName: "IN_PROGRESS.md", order: 2 },
  { name: STATE_NAMES.done, fileName: "DONE.md", order: 3 },
  { name: STATE_NAMES.rejected, fileName: "REJECTED.md", order: 4 },
  { name: STATE_NAMES.recurring, fileName: "RECURRING.md", order: 5 }
];
var RECURRING_STATE_NAME = STATE_NAMES.recurring;
var COMPLETED_STATE_NAMES = [STATE_NAMES.done, STATE_NAMES.rejected];
function isCompletedStateName(name) {
  return COMPLETED_STATE_NAMES.includes(name);
}
function isDueWork(task, stateName, now = /* @__PURE__ */ new Date()) {
  return !isCompletedStateName(stateName) && !isWaiting(task.waitingUntil, now) && isDue(task.repeats, task.lastRun, now);
}
var STATES_CLOSED_TO_RECURRING = [STATE_NAMES.inProgress, STATE_NAMES.done];
function placementRefusal(task, stateName) {
  if (stateName === RECURRING_STATE_NAME && !task.repeats) {
    return `A task in ${RECURRING_STATE_NAME} needs a schedule: set repeats, a cron expression in UTC such as "0 7 * * *".`;
  }
  if (task.repeats && STATES_CLOSED_TO_RECURRING.includes(stateName)) {
    return `A recurring task never goes to ${stateName}: record each run instead. To end it, remove its schedule first, or move it to ${STATE_NAMES.rejected}.`;
  }
  return void 0;
}
function takesNewTasks(stateName) {
  return !isCompletedStateName(stateName) && placementRefusal({}, stateName) === void 0;
}
var NEW_TASK_STATE_NAME = STATE_NAMES.backlog;

// views/claude/mod/src/boardModel.ts
var IN_PROGRESS_STATE = STATE_NAMES.inProgress;
var NEXT_STATE = STATE_NAMES.next;
var BACKLOG_STATE = STATE_NAMES.backlog;
var COMPLETED_STATES = COMPLETED_STATE_NAMES;
var BOARD_FILE_PATTERN = /^(.+\.md|config\.json)$/;
var MISSING_BOARD_TEXT = "No .tasks/ board in this folder or above it.";
var DEFAULT_TAB_ORDER = [IN_PROGRESS_STATE, NEXT_STATE, BACKLOG_STATE];
var TASKPLANNER_WRITE_TOOL = /__taskplanner_(create|move|update|record_run)$/;
var TASK_ID_IN_TEXT = /\b([A-Z][A-Z0-9]*-\d+)\b/;
var PRIORITIES = ["P0", "P1", "P2", "P3", "P4"];
var DEFAULT_NEW_PRIORITY = "P2";
var OWN_PLUGIN_ID = /^taskplanner(@[^@\s]+)?$/;
var FILE_EDIT_TOOLS = /* @__PURE__ */ new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
var TASKS_DIR_SEGMENT = /(^|[\\/])\.tasks[\\/]/;
var PERMISSION_REFUSAL = /refused|permission|classifier|haven't granted/i;
function resultText(result) {
  return result.content.filter((block) => block.type === "text" && typeof block.text === "string").map((block) => block.text).join("\n").trim();
}
function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function stringField(record, key) {
  const value = record[key];
  return typeof value === "string" ? value.trim() : "";
}
function taskBody(task) {
  const sections = [];
  const description = stringField(task, "description");
  if (description) sections.push(description);
  const plan = stringField(task, "plan");
  if (plan) sections.push(`### Plan

${plan}`);
  const runs = Array.isArray(task["runs"]) ? task["runs"].filter((run) => typeof run === "string") : [];
  if (runs.length > 0) sections.push(`### Runs

${runs.map((run) => `- ${run}`).join("\n")}`);
  return sections.join("\n\n");
}
function taskMarkdown(task) {
  const meta = [
    `**Priority:** ${stringField(task, "priority")}`,
    `**State:** ${stringField(task, "state")}`
  ];
  const tags = Array.isArray(task["tags"]) ? task["tags"].filter((tag) => typeof tag === "string") : [];
  if (tags.length > 0) meta.push(`**Tags:** ${tags.join(", ")}`);
  for (const [key, label] of [
    ["epic", "Epic"],
    ["assignee", "Assignee"],
    ["waitingUntil", "Waiting until"],
    ["repeats", "Repeats (UTC)"],
    ["lastRun", "Last run"],
    ["updatedAt", "Updated"]
  ]) {
    const value = stringField(task, key);
    if (value) meta.push(`**${label}:** ${value}`);
  }
  const sections = [
    `## ${stringField(task, "id")}: ${stringField(task, "title")}`,
    meta.join(" \xB7 ")
  ];
  const body = taskBody(task);
  if (body) sections.push(body);
  return sections.join("\n\n");
}
function boardDigestText(board) {
  const counts = board.states.map((state2) => `${state2.name} ${state2.totalCount}`).join(" \xB7 ");
  const lines = [counts];
  for (const name of [IN_PROGRESS_STATE, NEXT_STATE]) {
    for (const task of stateNamed(board, name)?.tasks ?? []) {
      lines.push(`- ${name}: ${task.id} ${task.priority} ${task.title}`);
    }
  }
  return lines.join("\n");
}
function stateNamed(board, name) {
  return board.states.find((state2) => state2.name === name);
}
function pickTab(board, current) {
  if (current && stateNamed(board, current)) return current;
  const withTasks = DEFAULT_TAB_ORDER.find(
    (name) => (stateNamed(board, name)?.totalCount ?? 0) > 0
  );
  if (withTasks) return withTasks;
  const present = DEFAULT_TAB_ORDER.find((name) => stateNamed(board, name));
  return present ?? board.states[0]?.name ?? null;
}
function isCompletedState(name) {
  return name !== null && COMPLETED_STATES.includes(name);
}
function moveTargets(board, task) {
  return board.states.map((state2) => state2.name).filter((name) => name !== task.state && !placementRefusal(task, name));
}
function stateKeyPart(board, name) {
  const part = slug(name);
  const sharesSlug = board.states.filter((state2) => slug(state2.name) === part).length > 1;
  if (part && !sharesSlug) return part;
  return `${part}_${board.states.findIndex((state2) => state2.name === name)}`;
}
function moveKey(board, target) {
  return `move-${stateKeyPart(board, target)}`;
}
var NEW_TITLE_KEY = "new-title";
var NEW_PRIORITY_KEY = "new-priority";
var NEW_STATE_KEY = "new-state";
function tabKey(board, state2) {
  return `tab-${stateKeyPart(board, state2)}`;
}
function taskKey(id) {
  return `task-${id}`;
}
var FIXED_PRESSES = /* @__PURE__ */ new Map([
  ["show-all", { kind: "showAll" }],
  ["back", { kind: "back" }],
  ["start", { kind: "start" }],
  ["edit", { kind: "edit" }],
  ["refresh", { kind: "refresh" }],
  ["retry", { kind: "refresh" }],
  ["new-task", { kind: "newTask" }],
  ["cancel-new", { kind: "cancelNew" }],
  ["create-task", { kind: "create" }],
  ["set-up", { kind: "setUp" }],
  ["taskplanner-set-up", { kind: "setUp" }],
  ["taskplanner-board", { kind: "openPane" }],
  ["taskplanner-start", { kind: "startFocus" }],
  ["taskplanner-set-up-dismiss", { kind: "askDismiss" }],
  ["taskplanner-set-up-hide", { kind: "confirmDismiss" }],
  ["taskplanner-set-up-keep", { kind: "cancelDismiss" }]
]);
function pressAction(key, board, openTask) {
  const fixed = FIXED_PRESSES.get(key);
  if (fixed) return fixed;
  if (!board) return null;
  const tab = board.states.find((state2) => tabKey(board, state2.name) === key);
  if (tab) return { kind: "tab", state: tab.name };
  const holder = board.states.find((state2) => state2.tasks.some((task) => taskKey(task.id) === key));
  if (holder) return { kind: "open", id: key.slice(taskKey("").length), state: holder.name };
  const target = openTask ? moveTargetForKey(board, openTask, key) : null;
  return target ? { kind: "move", target } : null;
}
function moveTargetForKey(board, task, key) {
  return moveTargets(board, task).find((target) => moveKey(board, target) === key) ?? null;
}
function shouldRefreshAfterTool(tool, input) {
  if (TASKPLANNER_WRITE_TOOL.test(tool)) return true;
  if (!FILE_EDIT_TOOLS.has(tool)) return false;
  const target = input["file_path"] ?? input["notebook_path"];
  return typeof target === "string" && TASKS_DIR_SEGMENT.test(target);
}
var TEXT_SCALE_VERSION = [2, 1, 299];
function supportsTextScale(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) return false;
  const parts = match.slice(1).map(Number);
  for (const [index, wanted] of TEXT_SCALE_VERSION.entries()) {
    const part = parts[index] ?? 0;
    if (part !== wanted) return part > wanted;
  }
  return true;
}
function isOwnPlugin(name) {
  return OWN_PLUGIN_ID.test(name);
}
function ancestorDirs(start) {
  const dirs = [];
  let current = start.replace(/[\\/]+$/, "") || start;
  for (; ; ) {
    dirs.push(current);
    const cut = current.search(/[\\/][^\\/]*$/);
    if (cut < 0) break;
    const parent = current.slice(0, cut === 0 ? 1 : cut);
    if (parent === current) break;
    current = parent;
  }
  return dirs;
}
function describeError(message) {
  if (PERMISSION_REFUSAL.test(message)) {
    return {
      title: "Claude Code did not allow the change.",
      detail: `Allow the TaskPlanner move and create tools for this project, then try again. ${message}`
    };
  }
  return { title: "Something went wrong with the board.", detail: message };
}
function newTaskStates(board) {
  return (board?.states.map((state2) => state2.name) ?? []).filter(takesNewTasks);
}
function startDraft(board) {
  const states = newTaskStates(board);
  const state2 = states.includes(BACKLOG_STATE) ? BACKLOG_STATE : states[0] ?? BACKLOG_STATE;
  return { title: "", priority: DEFAULT_NEW_PRIORITY, state: state2 };
}
function taskIdIn(value) {
  if (!value || typeof value !== "object") return null;
  if (!("task" in value)) return null;
  const task = value.task;
  if (!task || typeof task !== "object" || !("id" in task)) return null;
  return typeof task.id === "string" ? task.id : null;
}
function createdTaskId(result) {
  const structuredId = taskIdIn(result.structuredContent);
  if (structuredId) return structuredId;
  const text = resultText(result);
  try {
    const parsedId = taskIdIn(JSON.parse(text));
    if (parsedId) return parsedId;
  } catch {
    return TASK_ID_IN_TEXT.exec(text)?.[1] ?? null;
  }
  return TASK_ID_IN_TEXT.exec(text)?.[1] ?? null;
}
function editPrompt(task) {
  return `Update ${task.id} (${task.title}): `;
}
function boardSignature(files) {
  return [...files].sort((a, b) => a.name.localeCompare(b.name)).map((file) => `${file.name}:${file.size}:${file.mtimeMs}`).join("|");
}
function joinPath(root, ...parts) {
  return [root.replace(/[\\/]+$/, ""), ...parts].join("/");
}
var SETUP_PROMPT = "Set up TaskPlanner in this repository with the initialize-taskplanner skill.";
function setUpDismissedKey(folder) {
  return `setupDismissed:${folder}`;
}
var SETUP_BAND_TOOL = {
  name: "setup_band",
  description: 'Show or hide the TaskPlanner "no board here" setup band above the prompt in the current folder. Use when the user asks to hide, dismiss, bring back or show the TaskPlanner setup band, banner or hint. Hiding lasts across sessions in this folder; showing undoes it.',
  inputSchema: {
    type: "object",
    properties: {
      show: {
        type: "boolean",
        description: "true shows the band again in this folder, false hides it for good"
      }
    },
    required: ["show"],
    additionalProperties: false
  }
};
function setUpBandToolText(show2, folder, hasBoard) {
  const done = show2 ? `The TaskPlanner setup band shows again in ${folder}.` : `The TaskPlanner setup band is hidden in ${folder} for good; ask to show it again any time.`;
  return hasBoard ? `${done} This folder already has a board, so the band shows tasks instead of setup.` : done;
}
function startPrompt(task) {
  if (task.repeats) {
    return `Run recurring task ${task.id} (${task.title}) now, then record the result with taskplanner_record_run. Do not move it to Done.`;
  }
  const verb = task.state === IN_PROGRESS_STATE ? "Continue" : "Work on";
  return `${verb} ${task.id} (${task.title}) following the TaskPlanner workflow.`;
}
function boardDueCount(board) {
  return Object.values(board.dueCounts).reduce((total, count) => total + count, 0);
}
function truncate(text, width) {
  if (width <= 1) return text.slice(0, Math.max(0, width));
  return text.length <= width ? text : `${text.slice(0, width - 1)}\u2026`;
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

// src/core/config/configStates.ts
function hasText(value, key) {
  if (!(key in value)) return false;
  const text = Reflect.get(value, key);
  if (typeof text !== "string") return false;
  return text.length > 0;
}
function isUsableState(value) {
  if (!value || typeof value !== "object") return false;
  if (!hasText(value, "name") || !hasText(value, "fileName")) return false;
  return "order" in value && typeof value.order === "number" && Number.isFinite(value.order);
}
function normalizeStates(value, report) {
  if (!Array.isArray(value)) {
    report(`"states" must be an array of {name, fileName, order}; using the default board.`);
    return [...DEFAULT_STATES];
  }
  const normalized = [];
  for (const entry of value) {
    if (isUsableState(entry)) {
      normalized.push({ name: entry.name, fileName: entry.fileName, order: entry.order });
      continue;
    }
    let name;
    if (typeof entry === "string") name = entry;
    else if (!entry || typeof entry !== "object" || !("name" in entry)) name = void 0;
    else name = entry.name;
    const known = DEFAULT_STATES.find((s) => s.name === name);
    if (known) {
      report(`State "${known.name}" was malformed in config.json; restored from the defaults.`);
      normalized.push({ ...known });
      continue;
    }
    report(
      `Unusable entry in "states": ${JSON.stringify(entry)}. Using the default board instead.`
    );
    return [...DEFAULT_STATES];
  }
  if (normalized.length === 0) {
    report(`"states" was empty; using the default board.`);
    return [...DEFAULT_STATES];
  }
  return normalized;
}

// src/core/filter/taskFilter.ts
var DEFAULT_LIMIT = 50;
function taskToViewItem(task, stateName, now) {
  return {
    id: task.id,
    title: task.title,
    priority: task.priority,
    tags: [...task.tags],
    ...task.epic === void 0 ? {} : { epic: task.epic },
    ...task.assignee === void 0 ? {} : { assignee: task.assignee },
    ...task.updatedAt === void 0 ? {} : { updatedAt: task.updatedAt },
    ...task.repeats === void 0 ? {} : { repeats: task.repeats },
    ...task.lastRun === void 0 ? {} : { lastRun: task.lastRun },
    due: isDueWork(task, stateName, now),
    description: task.description
  };
}
function matchesQuery(task, query) {
  const q = query.toLowerCase();
  return task.id.toLowerCase().includes(q) || task.title.toLowerCase().includes(q) || (task.assignee?.toLowerCase().includes(q) ?? false) || (task.updatedAt?.toLowerCase().includes(q) ?? false) || task.tags.some((tag) => tag.toLowerCase().includes(q));
}
var PRIORITY_ORDER = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 };
function compareById(a, b) {
  return a.id.localeCompare(b.id);
}
var COMPARE_BY = {
  priority: (a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9) || compareById(a, b),
  name: (a, b) => a.title.localeCompare(b.title) || compareById(a, b),
  id: compareById,
  file: () => 0
};
function sortTasks(tasks, sortBy) {
  return [...tasks].sort(COMPARE_BY[sortBy]);
}
function pageOf(name, entries, options) {
  const { shownWhole, sortBy = "priority", now = /* @__PURE__ */ new Date() } = options;
  const limit = shownWhole?.has(name) ? null : options.limit;
  const compare = COMPARE_BY[sortBy];
  const sorted = [...entries].sort((a, b) => compare(a.task, b.task));
  const shown = limit === null ? sorted : sorted.slice(0, limit ?? DEFAULT_LIMIT);
  return {
    tasks: shown.map(({ task, stateName }) => taskToViewItem(task, stateName, now)),
    totalCount: sorted.length,
    hasMore: shown.length < sorted.length
  };
}
function entriesIn(tasksByState, { name }, { query, tag } = {}) {
  return (tasksByState.get(name) ?? []).filter((task) => !query || matchesQuery(task, query)).filter((task) => !tag || task.tags.includes(tag)).map((task) => ({ task, stateName: name }));
}
function filterAndPaginate(tasksByState, states, options = {}) {
  const { filter } = options;
  return {
    states: states.filter((state2) => !filter?.status || filter.status === state2.name).map((state2) => ({
      name: state2.name,
      ...pageOf(state2.name, entriesIn(tasksByState, state2, filter), options)
    })),
    ...filter === void 0 ? {} : { filter }
  };
}
var COLLAPSED_STATES = /* @__PURE__ */ new Set([
  STATE_NAMES.backlog,
  STATE_NAMES.done,
  STATE_NAMES.rejected
]);

// src/core/util/text.ts
var BOM = "\uFEFF";
function withoutBom(text) {
  return text.startsWith(BOM) ? text.slice(1) : text;
}

// src/core/parser/runLog.ts
var RUN_LOG_FILE = "local/RUNS.md";
var MAX_RUNS = 50;
var RUN_SEPARATOR = " \u2014 ";
var LOG_LINE_RE = /^[-*] +(\S+) — (.*\S)\s*$/;
function groupByTask(entries) {
  const log = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    const runs = log.get(entry.task);
    if (runs) runs.push(entry);
    else log.set(entry.task, [entry]);
  }
  return log;
}
function parseRunLog(text) {
  const entries = [];
  const brokenLines = [];
  for (const [index, line] of withoutBom(text).split(/\r?\n/).entries()) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [, task, run] = line.match(LOG_LINE_RE) ?? [];
    const entry = task && run ? entryFromRunLine(task, run) : null;
    if (entry) entries.push(entry);
    else brokenLines.push(index + 1);
  }
  const [firstBroken] = brokenLines;
  const warnings = firstBroken === void 0 ? [] : [
    {
      line: firstBroken,
      message: `${brokenLines.length} line(s) are not run records and are ignored; expected "- TASK-001 \u2014 YYYY-MM-DD HH:mm \u2014 result".`
    }
  ];
  return { log: groupByTask(entries), warnings };
}
function runLineOf({ at, result }) {
  return [at, result].filter(Boolean).join(RUN_SEPARATOR);
}
function entryFromRunLine(task, line) {
  const [at = "", ...result] = line.split(RUN_SEPARATOR);
  if (!parseTimestamp(at)) return { task, result: line };
  return result.length > 0 ? { task, at, result: result.join(RUN_SEPARATOR) } : { task, at };
}
function markdownRuns(task) {
  const entries = [...task.runs ?? []].reverse().map((line) => entryFromRunLine(task.id, line));
  const { lastRun } = task;
  if (!lastRun || entries.some(({ at }) => at === lastRun)) return entries;
  return [...entries, entryFromRunLine(task.id, lastRun)];
}
function runsMissingFrom(log, entries) {
  return entries.filter(
    (entry) => !log.get(entry.task)?.some((logged) => runLineOf(logged) === runLineOf(entry))
  );
}
function withLoggedRuns(task, log) {
  const logged = log.get(task.id);
  if (!logged) return task;
  const newestFirst = [...runsMissingFrom(log, markdownRuns(task)), ...logged].sort((a, b) => (parseTimestamp(a.at)?.getTime() ?? 0) - (parseTimestamp(b.at)?.getTime() ?? 0)).slice(-MAX_RUNS).reverse();
  const lastRun = newestFirst.find((entry) => entry.at)?.at;
  return {
    ...task,
    ...lastRun === void 0 ? {} : { lastRun },
    runs: newestFirst.map(runLineOf)
  };
}

// src/core/model/task.ts
var Priority = /* @__PURE__ */ ((Priority2) => {
  Priority2["P0"] = "P0";
  Priority2["P1"] = "P1";
  Priority2["P2"] = "P2";
  Priority2["P3"] = "P3";
  Priority2["P4"] = "P4";
  return Priority2;
})(Priority || {});

// src/core/parser/grammar.ts
var LINE_BREAK = /\r?\n/;
var TASK_HEADING_RE = /^## ([A-Z]+-\d+):\s*(\S.*)$/;
var SEPARATOR_RE = /^---\s*$/;
var PLAN_HEADING_RE = /^### Plan\s*$/;
var RUNS_HEADING_RE = /^### Runs\s*$/;
var RUN_ITEM_RE = /^\s*[-*]\s+/;
var ATTRIBUTE_RE = /^\*\*(.+?):\*\*\s*(.*)$/;
var SEPARATOR_BEFORE_NEXT_FIELD = /\s\|\s(?=\*\*)/;
var BUILT_IN_FIELD_RES = {
  priority: /^\*\*Priority:\*\*\s*(\S*)/,
  tags: /^\*\*Tags?:\*\*\s*(.+)/,
  epic: /^\*\*Epic:\*\*\s*(.+)/,
  assignee: /^\*\*Assignee:\*\*\s*(.+)/,
  updatedAt: /^\*\*Updated:\*\*\s*(.+)/,
  waitingUntil: /^\*\*Waiting until:\*\*\s*(.+)/,
  repeats: /^\*\*Repeats:\*\*\s*(.+)/,
  lastRun: /^\*\*Last run:\*\*\s*(.+)/
};
function isBuiltInField(field) {
  return field in BUILT_IN_FIELD_RES;
}
function taskHeadingOf(line) {
  const [, id, title] = line.match(TASK_HEADING_RE) ?? [];
  return id !== void 0 && title !== void 0 ? { id, title: title.trim() } : void 0;
}
function taskHeadingIdOf(line) {
  return taskHeadingOf(line)?.id;
}
function looksLikeTaskHeading(line) {
  return /^##\s/.test(line) && !/^###/.test(line);
}
function isSectionSeparatorLine(line) {
  return SEPARATOR_RE.test(line);
}
function isPlanHeadingLine(line) {
  return PLAN_HEADING_RE.test(line);
}
function isRunsHeadingLine(line) {
  return RUNS_HEADING_RE.test(line);
}
function runEntryOf(line) {
  const entry = line.replace(RUN_ITEM_RE, "").trim();
  return entry.length > 0 ? entry : void 0;
}
function builtInFieldOf(segment) {
  for (const [field, pattern] of Object.entries(BUILT_IN_FIELD_RES)) {
    const [, value] = segment.match(pattern) ?? [];
    if (value !== void 0 && isBuiltInField(field)) return { field, value: value.trim() };
  }
  return void 0;
}
function attributeOf(segment) {
  const [, key, value] = segment.match(ATTRIBUTE_RE) ?? [];
  return key !== void 0 && value !== void 0 ? { key: key.trim(), value: value.trim() } : void 0;
}
function splitFieldGroup(line) {
  return line.split(SEPARATOR_BEFORE_NEXT_FIELD).map((segment) => segment.trim());
}
var PRIORITY_VALUES = Object.values(Priority);
function parsePriority(value) {
  const normalized = value.trim().toUpperCase();
  return PRIORITY_VALUES.find((priority) => priority === normalized);
}

// src/core/parser/fileSections.ts
function lineSpans(content) {
  const spans = [];
  let start = 0;
  while (start < content.length) {
    const brk = content.indexOf("\n", start);
    const stop = brk === -1 ? content.length : brk;
    spans.push({
      text: content.slice(start, stop).replace(/\r$/, ""),
      start,
      end: brk === -1 ? content.length : brk + 1
    });
    if (brk === -1) break;
    start = brk + 1;
  }
  return spans;
}
function sectionEnd(spans, from) {
  for (let i = from; i < spans.length; i++) {
    const text = spans[i]?.text ?? "";
    if (isSectionSeparatorLine(text)) return i + 1;
    if (i > from && taskHeadingIdOf(text) !== void 0) return i;
  }
  return spans.length;
}
function textSection(content, spans, from, to) {
  return {
    kind: "text",
    raw: content.slice(spans[from]?.start ?? content.length, spans[to - 1]?.end ?? content.length),
    line: from + 1
  };
}
function taskSection(content, spans, from, to) {
  return {
    kind: "task",
    raw: content.slice(spans[from]?.start ?? content.length, spans[to - 1]?.end ?? content.length),
    line: from + 1
  };
}
function splitSections(content) {
  const spans = lineSpans(content);
  const sections = [];
  let at = 0;
  let textFrom = 0;
  while (at < spans.length) {
    const id = taskHeadingIdOf(spans[at]?.text ?? "");
    if (id === void 0) {
      at++;
      continue;
    }
    if (at > textFrom) sections.push(textSection(content, spans, textFrom, at));
    const end = sectionEnd(spans, at);
    sections.push({ ...taskSection(content, spans, at, end), id });
    at = end;
    textFrom = end;
  }
  if (spans.length > textFrom) sections.push(textSection(content, spans, textFrom, spans.length));
  return sections;
}

// src/core/parser/taskSection.ts
var MISSING_PRIORITY = "P4" /* P4 */;
function assign(collected, segment) {
  const builtIn = builtInFieldOf(segment);
  if (builtIn) {
    collected.fields[builtIn.field] = builtIn.value;
    return true;
  }
  const attribute = attributeOf(segment);
  if (attribute) {
    collected.attributes[attribute.key] = attribute.value;
    return true;
  }
  return false;
}
function readFieldOrFieldGroup(collected, line) {
  const segments = splitFieldGroup(line);
  let matched = false;
  for (const segment of segments) {
    if (assign(collected, segment)) matched = true;
  }
  return matched;
}
function tagsOf(raw) {
  if (raw === void 0) return [];
  return raw.split(",").map((tag) => tag.trim()).filter(Boolean);
}
function priorityOf(raw, line, errors, warnings) {
  if (raw === void 0) {
    warnings.push({ line, message: `No **Priority:** line; read as ${MISSING_PRIORITY}.` });
    return MISSING_PRIORITY;
  }
  const parsed = parsePriority(raw);
  if (parsed) return parsed;
  const valid = PRIORITY_VALUES.join(", ");
  const message = raw.length === 0 ? `**Priority:** has no value; expected one of ${valid}.` : `**Priority:** "${raw}" is not a priority; expected one of ${valid}.`;
  errors.push({ line, message });
  return MISSING_PRIORITY;
}
function readMetadata(lines, collected, startLine) {
  const fieldLines = { priority: startLine, repeats: startLine };
  for (const [index, line] of lines.entries()) {
    if (isSectionSeparatorLine(line) || !readFieldOrFieldGroup(collected, line)) {
      return { bodyFrom: index, fieldLines };
    }
    const lineNumber = startLine + index + 1;
    if (collected.fields.priority !== void 0 && fieldLines.priority === startLine) {
      fieldLines.priority = lineNumber;
    }
    if (collected.fields.repeats !== void 0 && fieldLines.repeats === startLine) {
      fieldLines.repeats = lineNumber;
    }
  }
  return { bodyFrom: lines.length, fieldLines };
}
function bodyStartedBy(line, collected) {
  if (isPlanHeadingLine(line)) return "plan";
  return isRunsHeadingLine(line) && (collected.fields.repeats !== void 0 || collected.fields.lastRun !== void 0) ? "runs" : void 0;
}
function readBody(lines, collected) {
  const [first, ...rest] = lines;
  let body = "description";
  for (const line of first?.trim() === "" ? rest : lines) {
    if (isSectionSeparatorLine(line)) return;
    const started = bodyStartedBy(line, collected);
    if (started) body = started;
    else if (body !== "runs") collected[body].push(line);
    else {
      const entry = runEntryOf(line);
      if (entry !== void 0) collected[body].push(entry);
    }
  }
}
function scheduleWarning(repeats, line) {
  if (repeats === void 0 || isValidCron(repeats)) return [];
  return [
    {
      line,
      message: `**Repeats:** "${repeats}" is not a cron schedule, so the task is never due; expected 5 fields in UTC such as "0 7 * * *", or @daily.`
    }
  ];
}
function parseTaskSection(raw, startLine) {
  const errors = [];
  const [headingLine = "", ...bodyLines] = raw.split(LINE_BREAK);
  const heading = taskHeadingOf(headingLine);
  if (!heading) {
    return { errors, warnings: [] };
  }
  const collected = {
    fields: {},
    attributes: {},
    description: [],
    plan: [],
    runs: []
  };
  const { bodyFrom, fieldLines } = readMetadata(bodyLines, collected, startLine);
  readBody(bodyLines.slice(bodyFrom), collected);
  const { fields } = collected;
  const warnings = scheduleWarning(fields.repeats, fieldLines.repeats);
  const task = taskFromSection(heading, collected, fieldLines, { errors, warnings });
  return { task, errors, warnings };
}
function taskFromSection(heading, collected, fieldLines, issues) {
  const { fields } = collected;
  const plan = collected.plan.join("\n").trim();
  return {
    id: heading.id,
    title: heading.title,
    description: collected.description.join("\n").trim(),
    priority: priorityOf(fields.priority, fieldLines.priority, issues.errors, issues.warnings),
    tags: tagsOf(fields.tags),
    ...optionalText("epic", fields.epic),
    ...optionalText("assignee", fields.assignee),
    ...optionalText("updatedAt", fields.updatedAt),
    ...optionalText("waitingUntil", fields.waitingUntil),
    ...optionalText("repeats", fields.repeats),
    ...optionalText("lastRun", fields.lastRun),
    ...plan ? { plan } : {},
    ...collected.runs.length > 0 ? { runs: collected.runs } : {},
    ...Object.keys(collected.attributes).length > 0 ? { attributes: collected.attributes } : {}
  };
}
function optionalText(key, value) {
  return value === void 0 ? {} : { [key]: value };
}

// src/core/parser/taskParser.ts
function brokenHeadings(section2) {
  const lines = section2.raw.split(LINE_BREAK);
  const starts = lines.map((line, index) => looksLikeTaskHeading(line) ? index : -1).filter((index) => index !== -1);
  return starts.map((start, nth) => ({
    line: section2.line + start,
    message: `"${(lines[start] ?? "").trim()}" is not a task heading, so this section was not read as a task. Use "## PREFIX-000: Title" with an uppercase prefix, digits, and a title.`,
    raw: lines.slice(start, starts[nth + 1] ?? lines.length).join("\n")
  }));
}
function parseTasks(rawContent) {
  const content = withoutBom(rawContent);
  const tasks = [];
  const errors = [];
  const warnings = [];
  const segments = [];
  if (rawContent.startsWith(BOM)) {
    segments.push({ kind: "text", raw: BOM });
  }
  for (const section2 of splitSections(content)) {
    if (section2.kind === "text") {
      errors.push(...brokenHeadings(section2));
      segments.push({ kind: "text", raw: section2.raw });
      continue;
    }
    const parsed = parseTaskSection(section2.raw, section2.line);
    errors.push(...parsed.errors);
    warnings.push(...parsed.warnings);
    if (parsed.task) {
      tasks.push(parsed.task);
      segments.push({ kind: "task", task: parsed.task, raw: section2.raw });
      continue;
    }
    errors.push(...brokenHeadings(section2));
    segments.push({ kind: "text", raw: section2.raw });
  }
  return { tasks, errors, warnings, segments };
}

// views/claude/mod/src/boardReader.ts
var BOARD_TASK_LIMIT = 50;
var FOCUS_ORDER = [IN_PROGRESS_STATE, NEXT_STATE, BACKLOG_STATE];
function readConfigStates(configText) {
  let parsed;
  try {
    parsed = JSON.parse(configText.charCodeAt(0) === 65279 ? configText.slice(1) : configText);
  } catch {
    throw new Error(".tasks/config.json is not valid JSON.");
  }
  const states = !parsed || typeof parsed !== "object" || !("states" in parsed) ? void 0 : parsed.states;
  return states === void 0 ? [...DEFAULT_STATES] : normalizeStates(states, () => void 0);
}
function buildBoard(states, fileTexts, options, workspaceRoot) {
  const tasksByState = /* @__PURE__ */ new Map();
  const tasks = /* @__PURE__ */ new Map();
  const { log } = parseRunLog(fileTexts.get(RUN_LOG_FILE) ?? "");
  let issueCount = 0;
  for (const state2 of states) {
    const text = fileTexts.get(state2.fileName) ?? "";
    const parsed = parseTasks(text);
    const stateTasks = parsed.tasks.map((task) => withLoggedRuns(task, log));
    issueCount += parsed.errors.length;
    tasksByState.set(state2.name, stateTasks);
    for (const task of stateTasks) {
      const entry = { task, state: state2.name };
      const copies = tasks.get(entry.task.id);
      if (copies) copies.push(entry);
      else tasks.set(entry.task.id, [entry]);
    }
  }
  const viewStates = states.flatMap(
    (state2) => filterAndPaginate(tasksByState, [state2], {
      limit: options.expandedStates.has(state2.name) ? null : BOARD_TASK_LIMIT,
      sortBy: isCompletedState(state2.name) ? "file" : "priority",
      now: options.now
    }).states
  );
  const focusCandidates = FOCUS_ORDER.flatMap(
    (name) => sortTasks(tasksByState.get(name) ?? [], "priority").map((task) => ({ task, state: name }))
  );
  const dueCounts = Object.fromEntries(
    states.map((state2) => [
      state2.name,
      (tasksByState.get(state2.name) ?? []).filter(
        (task) => isDueWork(task, state2.name, options.now)
      ).length
    ])
  );
  return {
    snapshot: { states: viewStates, workspaceRoot, dueCounts },
    tasks,
    focusCandidates,
    issueCount
  };
}
function findTask(index, id, state2) {
  const copies = index.get(id) ?? [];
  if (state2 === void 0) return copies[0] ?? null;
  return copies.find((copy) => copy.state === state2) ?? null;
}
function focusTask(candidates, now = /* @__PURE__ */ new Date()) {
  return candidates.find(
    ({ task, state: state2 }) => state2 === IN_PROGRESS_STATE || !isWaiting(task.waitingUntil, now)
  ) ?? null;
}
function taskDetailOf({ task, state: state2 }) {
  const record = { ...task, state: state2 };
  return {
    id: task.id,
    title: task.title,
    state: state2,
    priority: task.priority,
    tags: [...task.tags],
    ...task.repeats === void 0 ? {} : { repeats: task.repeats },
    text: taskMarkdown(record),
    body: taskBody(record)
  };
}

// views/claude/mod/src/paneState.ts
var NO_BOARD = {
  board: null,
  tasks: /* @__PURE__ */ new Map(),
  focusCandidates: [],
  issueCount: 0,
  input: null,
  builtAt: /* @__PURE__ */ new Date(0),
  signature: null
};
var INITIAL_STATE = {
  ...NO_BOARD,
  boardRoot: null,
  searchedFrom: null,
  isMissingBoard: false,
  isLoading: false,
  error: null,
  tab: null,
  shownWhole: /* @__PURE__ */ new Set(),
  detail: null,
  awaitedDetail: null,
  draft: null,
  notice: null,
  setUp: { folder: null, isDismissed: false, isConfirmingDismiss: false, failure: null }
};
function boardLocated(state2, boardRoot, searchedFrom) {
  const isSameBoard = boardRoot === state2.boardRoot;
  const kept = isSameBoard ? state2 : {
    ...{ ...state2, ...NO_BOARD, detail: null, awaitedDetail: null },
    shownWhole: /* @__PURE__ */ new Set()
  };
  return { ...kept, boardRoot, searchedFrom };
}
function boardMissing(state2, folder, isDismissed) {
  const isSameFolder = folder === state2.setUp.folder;
  return {
    ...{ ...state2, ...NO_BOARD, detail: null, awaitedDetail: null },
    isMissingBoard: true,
    setUp: isSameFolder ? state2.setUp : { ...INITIAL_STATE.setUp, folder, isDismissed }
  };
}
function boardRead(state2, input, now) {
  const options = { expandedStates: state2.shownWhole, now };
  const { snapshot, ...read } = buildBoard(input.states, input.texts, options, input.root);
  return withCurrentDetail({
    ...state2,
    ...read,
    board: snapshot,
    tab: pickTab(snapshot, state2.tab),
    input,
    builtAt: now
  });
}
function withCurrentDetail(state2) {
  const { awaitedDetail, detail } = state2;
  if (awaitedDetail) {
    const arrived = detailOf(state2, awaitedDetail);
    return arrived ? { ...state2, detail: arrived, awaitedDetail: null } : state2;
  }
  return detail ? { ...state2, detail: detailOf(state2, detail) } : state2;
}
function detailOf({ tasks }, { id, state: state2 }) {
  const found = findTask(tasks, id, state2);
  return found ? taskDetailOf(found) : null;
}
function failed(state2, error) {
  return { ...state2, error };
}
function tabSelected(state2, tab) {
  return { ...state2, tab, detail: null, notice: null };
}
function shownInFull(state2, stateName) {
  return { ...state2, shownWhole: /* @__PURE__ */ new Set([...state2.shownWhole, stateName]) };
}
function taskOpened(state2, task) {
  const detail = detailOf(state2, task);
  const error = detail ? null : `${task.id} is no longer on the board.`;
  return { ...state2, detail, error, notice: null };
}
function taskClosed(state2) {
  return { ...state2, detail: null, notice: null };
}
function taskMoved(state2, target) {
  return state2.detail ? { ...state2, detail: { ...state2.detail, state: target } } : state2;
}
function paneClosed(state2) {
  return { ...state2, detail: null, shownWhole: /* @__PURE__ */ new Set() };
}
function draftStarted(state2) {
  return { ...taskClosed(state2), draft: startDraft(state2.board) };
}
function draftChanged(state2, change) {
  return state2.draft ? { ...state2, draft: { ...state2.draft, ...change } } : state2;
}
function draftDropped(state2) {
  return { ...state2, draft: null };
}
function draftCreated(state2, stateName, id) {
  return {
    ...draftDropped(state2),
    tab: stateName,
    notice: `Created ${id ?? "the task"} in ${stateName}.`,
    awaitedDetail: id ? { id, state: stateName } : null
  };
}
function noticed(state2, notice) {
  return { ...state2, notice };
}
function setUpHidden(state2, folder, isDismissed) {
  return { ...state2, setUp: { ...INITIAL_STATE.setUp, folder, isDismissed } };
}
function dismissAsked(state2) {
  return { ...state2, setUp: { ...state2.setUp, isConfirmingDismiss: true, failure: null } };
}
function dismissCancelled(state2) {
  return { ...state2, setUp: { ...state2.setUp, isConfirmingDismiss: false } };
}
function dismissFailed(state2, failure) {
  return { ...state2, setUp: { ...state2.setUp, isConfirmingDismiss: false, failure } };
}

// views/claude/mod/src/paneView.ts
function ignore() {
}
var MAX_DIGIT_HOTKEYS = 9;
var MIN_LABEL_WIDTH = 12;
var BAND_BUTTON_ROOM = 8;
var PRIORITY_COLORS = {
  P0: "error",
  P1: "warning",
  P2: "suggestion",
  P3: "subtle",
  P4: "inactive"
};
function textStyle(style, role) {
  if (!style.hasTextScale) {
    if (role === "title" || role === "heading" || role === "chip") return { bold: true };
    return { dimColor: true };
  }
  switch (role) {
    case "title":
      return { size: "title", weight: "semibold" };
    case "heading":
      return { size: "heading", weight: "semibold" };
    case "chip":
      return { size: "caption", weight: "semibold" };
    case "id":
      return { size: "caption", mono: true, dimColor: true };
    case "caption":
      return { size: "caption", dimColor: true };
  }
}
function chrome(style) {
  return style.isRich ? {} : { plain: true };
}
function priorityChip(style, priority) {
  return style.el.Text({
    ...textStyle(style, "chip"),
    color: PRIORITY_COLORS[priority] ?? "subtle",
    children: [priority]
  });
}
function caption(style, text) {
  return style.el.Text({ ...textStyle(style, "caption"), wrap: "wrap", children: [text] });
}
function canWrite(model) {
  return model.surface !== "mobile" && model.board !== null && !model.isMissingBoard;
}
function headerButtons(style, model) {
  const buttons = [
    style.el.Button({
      key: "refresh",
      label: "Refresh",
      hotkey: "r",
      plain: true,
      onPress: ignore
    })
  ];
  if (canWrite(model) && !model.draft) {
    buttons.unshift(
      style.el.Button({
        key: "new-task",
        label: style.isRich ? "+ New task" : "New task",
        hotkey: "n",
        plain: true,
        onPress: ignore
      })
    );
  }
  return buttons;
}
function headerSummary({ isLoading, board }) {
  if (isLoading) return "Refreshing\u2026";
  return board ? board.states.map((state2) => `${state2.totalCount} ${state2.name.toLowerCase()}`).join(" \xB7 ") : "Markdown tasks in .tasks/";
}
function header(style, model) {
  const buttons = headerButtons(style, model);
  if (!style.isRich) {
    const status = model.isLoading ? " \xB7 loading\u2026" : "";
    return style.el.Box({
      flexDirection: "row",
      columnGap: 2,
      children: [style.el.Text({ bold: true, children: [`TaskPlanner${status}`] }), ...buttons]
    });
  }
  return style.el.Box({
    flexDirection: "column",
    children: [
      style.el.Box({
        flexDirection: "row",
        columnGap: 2,
        children: [
          style.el.Text({ ...textStyle(style, "title"), children: ["TaskPlanner"] }),
          ...buttons
        ]
      }),
      caption(style, headerSummary(model))
    ]
  });
}
function errorBlock(style, message) {
  const summary = describeError(message);
  return style.el.Box({
    flexDirection: "column",
    marginTop: 1,
    children: [
      style.el.Text({ color: "error", bold: true, children: [summary.title] }),
      caption(style, summary.detail),
      style.el.Button({ key: "retry", label: "Retry", ...chrome(style), onPress: ignore })
    ]
  });
}
function tabs(style, board, active) {
  return style.el.Box({
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: style.isRich ? 1 : 2,
    rowGap: style.isRich ? 1 : 0,
    marginTop: 1,
    children: board.states.map((state2, index) => {
      const due = board.dueCounts[state2.name] ?? 0;
      const text = `${state2.name} ${state2.totalCount}`;
      return style.el.Button({
        key: tabKey(board, state2.name),
        label: due > 0 ? `${text} \xB7 ${due} due` : text,
        ...index < MAX_DIGIT_HOTKEYS ? { hotkey: String(index + 1) } : {},
        ...chrome(style),
        ...style.isRich ? { variant: state2.name === active ? "primary" : "secondary" } : {},
        dimColor: state2.name !== active,
        onPress: ignore
      });
    })
  });
}
function plainRow(style, task, columns) {
  const label = `${task.id} ${task.priority}${task.due ? " due" : ""} ${task.title}`;
  return style.el.Button({
    key: taskKey(task.id),
    label: truncate(label, Math.max(MIN_LABEL_WIDTH, columns)),
    plain: true,
    onPress: ignore
  });
}
function card(style, task) {
  const meta = [
    style.el.Text({ ...textStyle(style, "id"), children: [task.id] }),
    priorityChip(style, task.priority)
  ];
  if (task.repeats)
    meta.push(
      task.due ? style.el.Text({ ...textStyle(style, "chip"), color: "warning", children: ["due"] }) : caption(style, `\u{1F501} ${task.repeats} UTC`)
    );
  if (task.tags.length > 0) meta.push(caption(style, task.tags.join(", ")));
  if (task.assignee) meta.push(caption(style, `@${task.assignee}`));
  return style.el.Box({
    key: `card-${task.id}`,
    flexDirection: "column",
    borderStyle: "round",
    paddingX: 1,
    children: [
      style.el.Box({ flexDirection: "row", columnGap: 1, children: meta }),
      style.el.Button({
        key: taskKey(task.id),
        label: task.title,
        plain: true,
        onPress: ignore
      })
    ]
  });
}
function section(style, children) {
  return style.el.Box({
    flexDirection: "column",
    rowGap: style.isRich ? 1 : 0,
    marginTop: 1,
    children
  });
}
function primary(style) {
  return style.isRich ? { variant: "primary" } : {};
}
function showAllRow(style, { tasks, totalCount }) {
  return style.el.Box({
    flexDirection: "row",
    columnGap: 2,
    children: [
      caption(style, `Showing ${tasks.length} of ${totalCount}.`),
      style.el.Button({
        key: "show-all",
        label: `Show all ${totalCount}`,
        ...chrome(style),
        onPress: ignore
      })
    ]
  });
}
function taskRows(style, state2, columns) {
  if (!state2) return [caption(style, "This board has no states.")];
  if (state2.tasks.length === 0) return [caption(style, `No tasks in ${state2.name}.`)];
  const rows = state2.tasks.map(
    (task) => style.isRich ? card(style, task) : plainRow(style, task, columns)
  );
  return state2.hasMore ? [...rows, showAllRow(style, state2)] : rows;
}
function listView(style, model, board) {
  return [
    tabs(style, board, model.tab),
    section(style, taskRows(style, stateNamed(board, model.tab), model.columns))
  ];
}
function detailHeading(style, detail) {
  if (!style.isRich) return [];
  const chips = [
    style.el.Text({ ...textStyle(style, "id"), children: [detail.id] }),
    priorityChip(style, detail.priority),
    caption(style, detail.state)
  ];
  if (detail.tags.length > 0) chips.push(caption(style, detail.tags.join(", ")));
  return [
    style.el.Text({ ...textStyle(style, "heading"), wrap: "wrap", children: [detail.title] }),
    style.el.Box({ flexDirection: "row", columnGap: 1, children: chips })
  ];
}
function moveButtons(style, board, detail) {
  return moveTargets(board, detail).map(
    (target, index) => style.el.Button({
      key: moveKey(board, target),
      label: target,
      ...index < MAX_DIGIT_HOTKEYS ? { hotkey: String(index + 1) } : {},
      ...chrome(style),
      onPress: ignore
    })
  );
}
function detailCommands(style, detail, canAct) {
  const { Button } = style.el;
  const back = Button({ key: "back", label: "Back", hotkey: "b", plain: true, onPress: ignore });
  if (!canAct) return [back];
  const start = Button({
    key: "start",
    label: "Start with Claude",
    hotkey: "s",
    ...chrome(style),
    ...primary(style),
    onPress: ignore
  });
  const edit = Button({
    key: "edit",
    label: "Edit with Claude",
    hotkey: "e",
    ...chrome(style),
    onPress: ignore
  });
  return isCompletedState(detail.state) ? [back, edit] : [back, start, edit];
}
function moveSection(style, board, detail) {
  const buttons = moveButtons(style, board, detail);
  if (buttons.length === 0) return [];
  return [
    style.el.Box({
      flexDirection: "column",
      children: [
        caption(style, `Move to another state (now ${detail.state}):`),
        style.el.Box({
          flexDirection: "row",
          flexWrap: "wrap",
          columnGap: style.isRich ? 1 : 2,
          rowGap: style.isRich ? 1 : 0,
          children: buttons
        })
      ]
    })
  ];
}
function detailText(style, detail) {
  const text = style.isRich ? detail.body : detail.text;
  return text ? style.el.Markdown({ key: "task-markdown", text }) : caption(style, "No description yet.");
}
function detailView(style, board, detail, canAct) {
  return [
    section(style, [
      style.el.Box({
        flexDirection: "row",
        flexWrap: "wrap",
        columnGap: 2,
        children: detailCommands(style, detail, canAct)
      }),
      ...detailHeading(style, detail),
      ...board && canAct ? moveSection(style, board, detail) : []
    ]),
    style.el.Box({
      flexDirection: "column",
      marginTop: 1,
      children: [detailText(style, detail)]
    })
  ];
}
function bodyOf(style, model) {
  if (model.isMissingBoard) {
    return [
      style.el.Text({ children: [MISSING_BOARD_TEXT] }),
      caption(style, "Claude can create one here and add the TaskPlanner instructions."),
      style.el.Button({
        key: "set-up",
        label: "Set up TaskPlanner",
        ...chrome(style),
        ...primary(style),
        onPress: ignore
      })
    ];
  }
  if (model.draft && model.board && canWrite(model)) {
    return draftView(style, model.board, model.draft);
  }
  if (model.detail) {
    return detailView(style, model.board, model.detail, canWrite(model));
  }
  if (!model.board) return [caption(style, "Loading the board\u2026")];
  return listView(style, model, model.board);
}
function choice(key, label, values) {
  return {
    key,
    label,
    options: values.map((value) => ({ value, label: value })),
    onSelect: ignore
  };
}
function draftButtons(style) {
  const { Box, Button } = style.el;
  const look = chrome(style);
  return Box({
    flexDirection: "row",
    columnGap: 2,
    children: [
      Button({ key: "create-task", label: "Create", ...look, ...primary(style), onPress: ignore }),
      Button({ key: "cancel-new", label: "Cancel", ...look, onPress: ignore })
    ]
  });
}
function draftView(style, board, draft) {
  const { Text, Input, Select } = style.el;
  return [
    section(style, [
      Text({ ...textStyle(style, "heading"), children: ["New task"] }),
      Input({
        key: NEW_TITLE_KEY,
        label: "Title",
        placeholder: "What needs doing?",
        value: draft.title,
        submitLabel: "create",
        autoFocus: true,
        onInput: ignore,
        onSubmit: ignore
      }),
      Select({ ...choice(NEW_PRIORITY_KEY, "Priority", PRIORITIES), value: draft.priority }),
      Select({ ...choice(NEW_STATE_KEY, "State", newTaskStates(board)), value: draft.state }),
      caption(
        style,
        "The server assigns the ID. Add the description afterwards with Edit with Claude."
      ),
      draftButtons(style)
    ])
  ];
}
function renderPane(el, model) {
  const style = {
    el,
    isRich: model.surface === "desktop",
    hasTextScale: model.surface === "desktop" && model.hasTextScale
  };
  const children = [header(style, model)];
  if (model.notice) children.push(caption(style, model.notice));
  if (model.error) children.push(errorBlock(style, model.error));
  if (model.issueCount > 0) {
    children.push(
      caption(
        style,
        `${model.issueCount} part(s) of the board did not parse; ask Claude to check .tasks/.`
      )
    );
  }
  children.push(...bodyOf(style, model));
  return el.Box({ flexDirection: "column", children });
}
function bandButton(place, key, label) {
  return place.el.Button({ key: `taskplanner-${key}`, label, plain: true, onPress: ignore });
}
function renderBand(place, task) {
  const isActive = task.state === IN_PROGRESS_STATE;
  const mark = isActive ? "\u25B6" : `${task.state} \xB7`;
  const due = task.recurringDue > 0 ? ` \xB7 ${task.recurringDue} recurring due` : "";
  const board = bandButton(place, "board", "Board");
  const buttons = isActive ? [board] : [bandButton(place, "start", "Start"), board];
  return bandRow(place, `${mark} ${task.id} \xB7 ${task.title}${due}`, buttons);
}
function renderDueBand(place, recurringDue) {
  const text = `Recurring \xB7 ${recurringDue} due`;
  return bandRow(place, text, [bandButton(place, "board", "Board")]);
}
function renderSetUpBand(place, { isConfirmingDismiss, failure }) {
  if (isConfirmingDismiss) {
    return bandRow(place, "Never show this here again? Ask Claude to bring it back.", [
      bandButton(place, "set-up-hide", "Hide"),
      bandButton(place, "set-up-keep", "Cancel")
    ]);
  }
  const dismiss = place.el.Button({
    key: "taskplanner-set-up-dismiss",
    label: "Hide",
    plain: true,
    role: "dismiss",
    onPress: ignore
  });
  const text = failure ? `TaskPlanner \xB7 could not hide: ${failure}` : "TaskPlanner \xB7 no board here";
  return bandRow(place, text, [bandButton(place, "set-up", "Set up"), dismiss]);
}
function bandRow({ el, columns, below }, text, buttons) {
  const width = Math.max(MIN_LABEL_WIDTH, columns - BAND_BUTTON_ROOM * buttons.length);
  const label = el.Text({ dimColor: true, children: [truncate(text, width)] });
  return el.Box({
    flexDirection: "column",
    children: [
      below,
      el.Box({ flexDirection: "row", columnGap: 1, children: [label, ...buttons] })
    ]
  });
}

// views/claude/mod/src/register.ts
var PANE_ID = "taskplanner";
var PANE_TITLE = "TaskPlanner";
var SERVER_KEY = "taskplanner";
var POLL_INTERVAL_MS = 5e3;
var SCHEDULE_CHECK_INTERVAL_MS = 6e4;
var session = {
  serverName: null,
  setUpBandTool: null,
  hasTextScale: false,
  pollTimer: null,
  scheduleTimer: null,
  refresh: null,
  needsRefresh: false
};
var state = INITIAL_STATE;
function show($, next) {
  state = next;
  $.ui.invalidate("ui.render");
}
async function connectServer($) {
  if (session.serverName) return session.serverName;
  const connection = await $.mcp.connect(SERVER_KEY);
  if (!connection.isConnected) throw new Error(connection.message);
  session.serverName = connection.server;
  return connection.server;
}
async function locateBoard($) {
  const starts = [await $.session.cwd(), await $.session.root()];
  const searchedFrom = starts.join("|");
  const { boardRoot } = state;
  if (searchedFrom === state.searchedFrom && boardRoot && await $.fs.exists(joinPath(boardRoot, ".tasks", "config.json"))) {
    return boardRoot;
  }
  let found = null;
  for (const dir of starts.flatMap(ancestorDirs)) {
    if (await $.fs.exists(joinPath(dir, ".tasks", "config.json"))) {
      found = dir;
      break;
    }
  }
  state = boardLocated(state, found, searchedFrom);
  return found;
}
async function readTextOrEmpty($, path) {
  try {
    return await $.fs.read(path);
  } catch {
    return "";
  }
}
async function readSignature($, tasksDir) {
  const entries = await $.fs.list(tasksDir);
  const names = entries.filter(({ kind, name }) => kind === "file" && BOARD_FILE_PATTERN.test(name)).map(({ name }) => name);
  if (await $.fs.exists(joinPath(tasksDir, RUN_LOG_FILE))) names.push(RUN_LOG_FILE);
  const files = [];
  for (const name of names) {
    const { size, mtimeMs } = await $.fs.stat(joinPath(tasksDir, name));
    files.push({ name, size, mtimeMs });
  }
  return boardSignature(files);
}
async function isSetUpDismissedAt($, folder) {
  try {
    return await $.store.get(setUpDismissedKey(folder)) === true;
  } catch {
    return false;
  }
}
async function markMissingBoard($) {
  const folder = await $.session.root();
  const { setUp } = state;
  const isDismissed = folder === setUp.folder ? setUp.isDismissed : await isSetUpDismissedAt($, folder);
  state = boardMissing(state, folder, isDismissed);
}
async function setSetUpHidden($, isHidden) {
  const folder = await $.session.root();
  const key = setUpDismissedKey(folder);
  if (isHidden) await $.store.set(key, true);
  else await $.store.delete(key);
  show($, setUpHidden(state, folder, isHidden));
  return folder;
}
async function answerSetUpBandTool($, e) {
  if (typeof e["show"] !== "boolean") return { deny: "`show` must be true or false." };
  try {
    const folder = await setSetUpHidden($, !e["show"]);
    return { result: setUpBandToolText(e["show"], folder, !state.isMissingBoard) };
  } catch (error) {
    return { deny: errorMessage(error) };
  }
}
async function loadBoard($) {
  const root = await locateBoard($);
  if (!root) {
    await markMissingBoard($);
    return;
  }
  state = { ...state, isMissingBoard: false };
  const tasksDir = joinPath(root, ".tasks");
  const signature = await readSignature($, tasksDir);
  const states = readConfigStates(await $.fs.read(joinPath(tasksDir, "config.json")));
  const texts = /* @__PURE__ */ new Map();
  for (const fileName of [...states.map((s) => s.fileName), RUN_LOG_FILE]) {
    texts.set(fileName, await readTextOrEmpty($, joinPath(tasksDir, fileName)));
  }
  const now = new Date(await $.clock.now());
  state = { ...boardRead(state, { states, texts, root }, now), signature };
}
async function loadOrFail($) {
  try {
    await loadBoard($);
    state = { ...state, error: null };
  } catch (error) {
    state = failed(state, errorMessage(error));
  }
}
function refreshWasRequested() {
  const requested = session.needsRefresh;
  if (!requested) return false;
  if (session.refresh !== null) return true;
  return true;
}
async function runRefresh($) {
  show($, { ...state, isLoading: true });
  session.needsRefresh = false;
  await loadOrFail($);
  while (refreshWasRequested()) {
    session.needsRefresh = false;
    await loadOrFail($);
  }
  session.refresh = null;
  show($, { ...state, isLoading: false });
}
function refreshBoard($) {
  if (session.refresh) session.needsRefresh = true;
  else session.refresh = runRefresh($);
  return session.refresh;
}
async function syncIfChanged($) {
  try {
    if (await isCurrent($)) return;
  } catch (error) {
    show($, failed(state, errorMessage(error)));
    return;
  }
  await refreshBoard($);
}
async function isCurrent($) {
  const root = await locateBoard($);
  if (!root) {
    if (!state.isMissingBoard || state.board) {
      await markMissingBoard($);
      $.ui.invalidate("ui.render");
    }
    return true;
  }
  if (!state.board) return false;
  if (await readSignature($, joinPath(root, ".tasks")) !== state.signature) return false;
  await refreshDueFlags($);
  return true;
}
async function refreshDueFlags($) {
  const now = new Date(await $.clock.now());
  const { input, tasks, builtAt } = state;
  const all = [...tasks.values()].flat().map(({ task }) => task);
  if (input && scheduleFiredSince(all, builtAt, now)) show($, boardRead(state, input, now));
}
async function resumeAfterLoad($) {
  const panes = await $.ui.panes();
  if (panes.some((pane) => pane.id === PANE_ID)) {
    session.pollTimer ??= $.clock.every(POLL_INTERVAL_MS, () => {
      void syncIfChanged($);
    });
  }
  session.scheduleTimer ??= $.clock.every(SCHEDULE_CHECK_INTERVAL_MS, () => {
    void refreshDueFlags($);
  });
  await syncIfChanged($);
}
async function moveOpenTask($, target) {
  if (!state.detail) return;
  const { id } = state.detail;
  try {
    const server = await connectServer($);
    const known = state.board?.workspaceRoot ?? state.boardRoot;
    const workspace_root = known ?? await $.session.root();
    const result = await $.mcp.call(server, "taskplanner_move", {
      workspace_root,
      task_id: id,
      target_state: target
    });
    if (result.isError) throw new Error(resultText(result));
  } catch (error) {
    show($, failed(state, errorMessage(error)));
    return;
  }
  state = taskMoved(state, target);
  await refreshBoard($);
}
async function createTask($) {
  if (!state.draft) return;
  const { priority, state: stateName } = state.draft;
  const title = state.draft.title.trim();
  if (!title) {
    show($, noticed(state, "Give the task a title first."));
    return;
  }
  try {
    const server = await connectServer($);
    const known = state.board?.workspaceRoot ?? state.boardRoot;
    const workspace_root = known ?? await $.session.root();
    const result = await $.mcp.call(server, "taskplanner_create", {
      workspace_root,
      title,
      priority,
      state: stateName
    });
    if (result.isError) throw new Error(resultText(result));
    state = draftCreated(state, stateName, createdTaskId(result));
    await refreshBoard($);
  } catch (error) {
    state = failed(state, errorMessage(error));
  }
  $.ui.invalidate("ui.render");
}
async function editOpenTask($) {
  if (!state.detail) return;
  const text = editPrompt(state.detail);
  const { isFilled } = await $.prompt.fill({ text });
  const notice = isFilled ? "Describe the change in the prompt below and press Enter." : `Ask Claude: "${text}\u2026"`;
  show($, noticed(state, notice));
}
async function boardDigest($) {
  await refreshBoard($);
  if (state.isMissingBoard) return MISSING_BOARD_TEXT;
  if (!state.board) return `TaskPlanner: ${state.error ?? "the board could not be read."}`;
  return boardDigestText(state.board);
}
async function runBoardCommand($) {
  const surfaces = await $.session.surfaces();
  if (surfaces.length === 0) return { text: await boardDigest($) };
  await $.ui.open({ id: PANE_ID, title: PANE_TITLE, focus: true, closeOnEscape: true });
  session.pollTimer ??= $.clock.every(POLL_INTERVAL_MS, () => {
    void syncIfChanged($);
  });
  await refreshBoard($);
  return {};
}
async function startSession($) {
  await $.command.register({
    name: "taskboard",
    description: "Open the TaskPlanner board pane",
    immediate: true
  }).catch((error) => {
    state = failed(state, errorMessage(error));
  });
  session.setUpBandTool = await $.tool.register(SETUP_BAND_TOOL).then(({ tool }) => tool).catch(() => null);
  session.hasTextScale = await $.session.version().then(({ version }) => supportsTextScale(version)).catch(() => false);
  void resumeAfterLoad($);
}
function paneModel({ props, surface }) {
  return {
    ...state,
    columns: props.bodyColumns,
    surface,
    hasTextScale: session.hasTextScale
  };
}
async function confirmSetUpDismiss($) {
  try {
    await setSetUpHidden($, true);
  } catch (error) {
    show($, dismissFailed(state, errorMessage(error)));
  }
}
async function renderSetUpOffer($, e, next) {
  if (state.setUp.isDismissed) return next(e);
  const elements = $.ui.resolve(e);
  const below = await next(e);
  return renderSetUpBand({ el: elements, columns: e.props.bodyColumns, below }, state.setUp);
}
async function renderAbovePrompt($, e, next) {
  if (e.props.hasSurvey) return next(e);
  if (state.isMissingBoard) return renderSetUpOffer($, e, next);
  const focus = focusTask(state.focusCandidates);
  const recurringDue = state.board ? boardDueCount(state.board) : 0;
  if (!focus && recurringDue === 0) return next(e);
  const elements = $.ui.resolve(e);
  const place = { el: elements, columns: e.props.bodyColumns, below: await next(e) };
  if (!focus) return renderDueBand(place, recurringDue);
  const { task, state: stateName } = focus;
  return renderBand(place, { id: task.id, title: task.title, state: stateName, recurringDue });
}
async function onSessionStart($, e, next) {
  await startSession($);
  return next(e);
}
function onRenderPane($, e) {
  return renderPane($.ui.resolve(e), paneModel(e));
}
async function pressShowAll($) {
  if (!state.tab) return;
  const tab = state.tab;
  state = shownInFull(state, tab);
  await refreshBoard($);
}
async function pressStartFocus($) {
  const focus = focusTask(state.focusCandidates);
  if (!focus) return;
  const task = taskDetailOf(focus);
  await $.prompt.submit({ text: startPrompt(task), asUser: true });
}
async function runPress($, action) {
  switch (action.kind) {
    case "tab":
      return show($, tabSelected(state, action.state));
    case "open":
      return show($, taskOpened(state, action));
    case "move":
      return moveOpenTask($, action.target);
    case "showAll":
      return pressShowAll($);
    case "back":
      return show($, taskClosed(state));
    case "start":
      if (state.detail)
        return void $.prompt.submit({ text: startPrompt(state.detail), asUser: true });
      return;
    case "edit":
      return void editOpenTask($);
    case "refresh":
      return void refreshBoard($);
    case "newTask":
      return show($, draftStarted(state));
    case "cancelNew":
      return show($, draftDropped(state));
    case "create":
      return createTask($);
    case "setUp":
      return void $.prompt.submit({ text: SETUP_PROMPT, asUser: true });
    case "openPane":
      await $.ui.open({ id: PANE_ID, title: PANE_TITLE, focus: true, closeOnEscape: true });
      session.pollTimer ??= $.clock.every(POLL_INTERVAL_MS, () => {
        void syncIfChanged($);
      });
      return void refreshBoard($);
    case "startFocus":
      return pressStartFocus($);
    case "askDismiss":
      return show($, dismissAsked(state));
    case "confirmDismiss":
      return void confirmSetUpDismiss($);
    case "cancelDismiss":
      return show($, dismissCancelled(state));
    default:
      throw new Error(`Unhandled press: ${JSON.stringify(action)}`);
  }
}
async function onPress($, e, next) {
  if (!isOwnPlugin(e.plugin)) return next(e);
  const action = pressAction(e.element, state.board, state.detail);
  if (!action) return next(e);
  await runPress($, action);
  return { element: e.element };
}
async function onInput($, e, next) {
  if (!isOwnPlugin(e.plugin) || e.element !== NEW_TITLE_KEY || !state.draft) return next(e);
  state = draftChanged(state, { title: e.value });
  if (e.kind === "submit") await createTask($);
  return { element: e.element, value: e.value };
}
async function onSelect($, e, next) {
  if (!isOwnPlugin(e.plugin)) return next(e);
  if (e.element === NEW_PRIORITY_KEY) show($, draftChanged(state, { priority: e.value }));
  else if (e.element === NEW_STATE_KEY) show($, draftChanged(state, { state: e.value }));
  else return next(e);
  return { element: e.element, value: e.value };
}
async function onToolCall($, e, next) {
  if (session.setUpBandTool !== null && e.tool === session.setUpBandTool)
    return answerSetUpBandTool($, e);
  const result = await next(e);
  if (shouldRefreshAfterTool(e.tool, e)) void refreshBoard($);
  return result;
}
async function onPaneClose($, e, next) {
  const result = await next(e);
  if (e.id === PANE_ID) {
    state = paneClosed(state);
    session.pollTimer?.cancel();
    session.pollTimer = null;
  }
  return result;
}
async function onTurnComplete($, e, next) {
  const result = await next(e);
  void syncIfChanged($);
  return result;
}
function passThrough($, e, next) {
  return next(e);
}
function register(on) {
  on("session.start", onSessionStart);
  on("command.run", { command: "taskboard" }, runBoardCommand);
  on("command.run", { command: "taskplanner:board" }, runBoardCommand).catch(passThrough);
  on("ui.render", { component: "Pane", requestId: "taskplanner" }, onRenderPane);
  on("ui.render", { component: "AbovePrompt" }, renderAbovePrompt);
  on("ui.press", onPress).catch(passThrough);
  on("ui.input", onInput).catch(passThrough);
  on("ui.select", onSelect).catch(passThrough);
  on("tool.call", onToolCall).catch(passThrough);
  on("ui.close", onPaneClose).catch(passThrough);
  on("turn.complete", onTurnComplete).catch(passThrough);
}
export {
  register
};
