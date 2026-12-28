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
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0] = match.slice(1).map((part) => Number(part ?? 0));
  return utcDate(year, month, day, hour, minute, 0);
}
function parseZonedIso(match) {
  const [
    year = 0,
    month = 0,
    day = 0,
    hour = 0,
    minute = 0,
    second = 0,
    ,
    offsetHours = 0,
    offsetMinutes = 0
  ] = match.slice(1).map((part) => Number(part ?? 0));
  const wallClock = utcDate(year, month, day, hour, minute, second);
  if (!wallClock) return null;
  const offsetSign = match[7] === "-" ? -1 : 1;
  const offset = offsetSign * (offsetHours * 60 + offsetMinutes);
  return new Date(wallClock.getTime() - offset * MS_PER_MINUTE);
}
function utcDate(year, month, day, hour, minute, second) {
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const survivesRoundTrip = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day && date.getUTCHours() === hour && date.getUTCMinutes() === minute && date.getUTCSeconds() === second;
  return survivesRoundTrip ? date : null;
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
var MS_PER_DAY = 864e5;
function valueOf(token, spec) {
  if (/^\d+$/.test(token)) {
    const value = Number(token);
    return value >= spec.min && value <= spec.max ? value : void 0;
  }
  const index = spec.names?.indexOf(token.toUpperCase()) ?? -1;
  return index >= 0 ? index + (spec === MONTH ? 1 : 0) : void 0;
}
function parseField(field, spec) {
  const allowed = new Array(spec.max + 1).fill(false);
  for (const item of field.split(",")) {
    const match = /^([^/]+)(?:\/(\d+))?$/.exec(item);
    if (!match) return void 0;
    const [, range, stepText] = match;
    if (range === void 0) return void 0;
    const step = stepText === void 0 ? 1 : Number(stepText);
    if (step < 1) return void 0;
    let from;
    let to;
    if (range === "*") {
      from = spec.min;
      to = spec.max;
    } else {
      const [low = "", high, ...extra] = range.split("-");
      if (extra.length > 0) return void 0;
      from = valueOf(low, spec);
      to = high !== void 0 ? valueOf(high, spec) : stepText ? spec.max : from;
    }
    if (from === void 0 || to === void 0 || from > to) return void 0;
    for (let value = from; value <= to; value += step) allowed[value] = true;
  }
  return allowed;
}
function parseCron(expression) {
  const trimmed = expression?.trim() ?? "";
  const source = MACROS[trimmed.toLowerCase()] ?? trimmed;
  const [minuteField, hourField, dayField, monthField, weekdayField, ...extra] = source.split(/\s+/);
  if (weekdayField === void 0 || extra.length > 0) return void 0;
  const minutes = parseField(minuteField ?? "", MINUTE);
  const hours = parseField(hourField ?? "", HOUR);
  const daysOfMonth = parseField(dayField ?? "", DAY_OF_MONTH);
  const months = parseField(monthField ?? "", MONTH);
  const daysOfWeek = parseField(weekdayField, DAY_OF_WEEK);
  if (!minutes || !hours || !daysOfMonth || !months || !daysOfWeek) return void 0;
  if (daysOfWeek[7]) daysOfWeek[0] = true;
  return {
    minutes,
    hours,
    daysOfMonth,
    months,
    daysOfWeek,
    dayOfMonthRestricted: !dayField?.startsWith("*"),
    dayOfWeekRestricted: !weekdayField.startsWith("*")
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
function previousFire(schedule, now) {
  const flooredNow = Math.floor(now.getTime() / MS_PER_MINUTE2) * MS_PER_MINUTE2;
  const startOfToday = Math.floor(flooredNow / MS_PER_DAY) * MS_PER_DAY;
  for (let back = 0; back <= SEARCH_DAYS; back++) {
    const dayStart = startOfToday - back * MS_PER_DAY;
    if (!dayMatches(schedule, new Date(dayStart))) continue;
    const today = back === 0;
    const limit = new Date(flooredNow);
    let hour = lastAllowedAtOrBelow(schedule.hours, today ? limit.getUTCHours() : 23);
    while (hour !== void 0) {
      const minuteLimit = today && hour === limit.getUTCHours() ? limit.getUTCMinutes() : 59;
      const minute = lastAllowedAtOrBelow(schedule.minutes, minuteLimit);
      if (minute !== void 0) {
        return new Date(dayStart + hour * 36e5 + minute * MS_PER_MINUTE2);
      }
      hour = lastAllowedAtOrBelow(schedule.hours, hour - 1);
    }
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
function tagsOf(task) {
  return Array.isArray(task.tags) ? task.tags.filter((tag) => typeof tag === "string") : [];
}
function runsOf(task) {
  return Array.isArray(task.runs) ? task.runs.filter((run) => typeof run === "string") : [];
}
function taskBody(task) {
  const sections = [];
  const description = stringField(task, "description");
  if (description) sections.push(description);
  const plan = stringField(task, "plan");
  if (plan) sections.push(`### Plan

${plan}`);
  const runs = runsOf(task);
  if (runs.length > 0) sections.push(`### Runs

${runs.map((run) => `- ${run}`).join("\n")}`);
  return sections.join("\n\n");
}
function taskMarkdown(task) {
  const meta = [
    `**Priority:** ${stringField(task, "priority")}`,
    `**State:** ${stringField(task, "state")}`
  ];
  const tags = tagsOf(task);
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
function boardDigestText(board2) {
  const counts = board2.states.map((state) => `${state.name} ${state.totalCount}`).join(" \xB7 ");
  const lines = [counts];
  for (const name of [IN_PROGRESS_STATE, NEXT_STATE]) {
    for (const task of stateNamed(board2, name)?.tasks ?? []) {
      lines.push(`- ${name}: ${task.id} ${task.priority} ${task.title}`);
    }
  }
  return lines.join("\n");
}
function stateNamed(board2, name) {
  return board2.states.find((state) => state.name === name);
}
function pickTab(board2, current) {
  if (current && stateNamed(board2, current)) return current;
  const withTasks = DEFAULT_TAB_ORDER.find(
    (name) => (stateNamed(board2, name)?.totalCount ?? 0) > 0
  );
  if (withTasks) return withTasks;
  const present = DEFAULT_TAB_ORDER.find((name) => stateNamed(board2, name));
  return present ?? board2.states[0]?.name ?? null;
}
function isCompletedState(name) {
  return name !== null && COMPLETED_STATES.includes(name);
}
function moveTargets(board2, task) {
  return board2.states.map((state) => state.name).filter((name) => name !== task.state && !placementRefusal(task, name));
}
function stateKeyPart(board2, name) {
  const part = slug(name);
  const sharesSlug = board2.states.filter((state) => slug(state.name) === part).length > 1;
  if (part && !sharesSlug) return part;
  return `${part}_${board2.states.findIndex((state) => state.name === name)}`;
}
function moveKey(board2, target) {
  return `move-${stateKeyPart(board2, target)}`;
}
var NEW_TITLE_KEY = "new-title";
var NEW_PRIORITY_KEY = "new-priority";
var NEW_STATE_KEY = "new-state";
function tabKey(board2, state) {
  return `tab-${stateKeyPart(board2, state)}`;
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
function pressAction(key, board2, openTask2) {
  const fixed = FIXED_PRESSES.get(key);
  if (fixed) return fixed;
  if (!board2) return null;
  const tab = board2.states.find((state) => tabKey(board2, state.name) === key);
  if (tab) return { kind: "tab", state: tab.name };
  const holder = board2.states.find((state) => state.tasks.some((task) => taskKey(task.id) === key));
  if (holder) return { kind: "open", id: key.slice(taskKey("").length), state: holder.name };
  const target = openTask2 ? moveTargetForKey(board2, openTask2, key) : null;
  return target ? { kind: "move", target } : null;
}
function moveTargetForKey(board2, task, key) {
  return moveTargets(board2, task).find((target) => moveKey(board2, target) === key) ?? null;
}
function shouldRefreshAfterTool(tool, input) {
  if (TASKPLANNER_WRITE_TOOL.test(tool)) return true;
  if (!FILE_EDIT_TOOLS.has(tool)) return false;
  const target = input.file_path ?? input.notebook_path;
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
function newTaskStates(board2) {
  return (board2?.states.map((state) => state.name) ?? []).filter(takesNewTasks);
}
function startDraft(board2) {
  const states = newTaskStates(board2);
  const state = states.includes(BACKLOG_STATE) ? BACKLOG_STATE : states[0] ?? BACKLOG_STATE;
  return { title: "", priority: DEFAULT_NEW_PRIORITY, state };
}
function createdTaskId(result) {
  const structured = result.structuredContent;
  if (typeof structured?.task?.id === "string") return structured.task.id;
  const text = resultText(result);
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed.task?.id === "string") return parsed.task.id;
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
function setUpBandToolText(show, folder, hasBoard) {
  const done = show ? `The TaskPlanner setup band shows again in ${folder}.` : `The TaskPlanner setup band is hidden in ${folder} for good; ask to show it again any time.`;
  return hasBoard ? `${done} This folder already has a board, so the band shows tasks instead of setup.` : done;
}
function startPrompt(task) {
  if (task.repeats) {
    return `Run recurring task ${task.id} (${task.title}) now, then record the result with taskplanner_record_run. Do not move it to Done.`;
  }
  const verb = task.state === IN_PROGRESS_STATE ? "Continue" : "Work on";
  return `${verb} ${task.id} (${task.title}) following the TaskPlanner workflow.`;
}
function boardDueCount(board2) {
  return Object.values(board2.dueCounts).reduce((total, count) => total + count, 0);
}
function truncate(text, width) {
  if (width <= 1) return text.slice(0, Math.max(0, width));
  return text.length <= width ? text : `${text.slice(0, width - 1)}\u2026`;
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

// src/core/config/configStates.ts
function isUsableState(value) {
  if (!value || typeof value !== "object") return false;
  const state = value;
  return typeof state.name === "string" && state.name.length > 0 && typeof state.fileName === "string" && state.fileName.length > 0 && typeof state.order === "number" && Number.isFinite(state.order);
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
    const name = typeof entry === "string" ? entry : entry?.name;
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
function applyLimit(items, totalCount, limit) {
  if (limit === null) {
    return { sliced: items, hasMore: false };
  }
  return { sliced: items.slice(0, limit), hasMore: totalCount > limit };
}
function taskToViewItem(task, stateName, now) {
  return {
    id: task.id,
    title: task.title,
    priority: task.priority,
    tags: [...task.tags],
    epic: task.epic,
    assignee: task.assignee,
    updatedAt: task.updatedAt,
    repeats: task.repeats,
    lastRun: task.lastRun,
    due: isDueWork(task, stateName, now),
    description: task.description
  };
}
function matchesQuery(task, query) {
  const q = query.toLowerCase();
  return task.id.toLowerCase().includes(q) || task.title.toLowerCase().includes(q) || (task.assignee?.toLowerCase().includes(q) ?? false) || (task.updatedAt?.toLowerCase().includes(q) ?? false) || task.tags.some((tag) => tag.toLowerCase().includes(q));
}
function matchesTag(task, tag) {
  return task.tags.includes(tag);
}
var PRIORITY_ORDER = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 };
function compareById(a, b) {
  return a.id.localeCompare(b.id);
}
function sortTasks(tasks, sortBy) {
  if (sortBy === "file") {
    return [...tasks];
  }
  const sorted = [...tasks];
  sorted.sort((a, b) => {
    switch (sortBy) {
      case "priority": {
        const diff = (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9);
        return diff !== 0 ? diff : compareById(a, b);
      }
      case "name": {
        const diff = a.title.localeCompare(b.title);
        return diff !== 0 ? diff : compareById(a, b);
      }
      case "id":
        return compareById(a, b);
      default:
        return 0;
    }
  });
  return sorted;
}
function filterAndPaginate(tasksByState, states, options = {}) {
  const {
    filter,
    limit = DEFAULT_LIMIT,
    sortBy = "priority",
    stateDisplayCounts,
    now = /* @__PURE__ */ new Date()
  } = options;
  const result = [];
  for (const state of states) {
    if (filter?.status && filter.status !== state.name) {
      continue;
    }
    let tasks = tasksByState.get(state.name) ?? [];
    if (filter?.query) {
      tasks = tasks.filter((t) => matchesQuery(t, filter.query));
    }
    if (filter?.tag) {
      tasks = tasks.filter((t) => matchesTag(t, filter.tag));
    }
    tasks = sortTasks(tasks, sortBy);
    const hasContentFilter = Boolean(filter?.query?.trim()) || Boolean(filter?.tag);
    const totalCount = hasContentFilter ? tasks.length : stateDisplayCounts?.get(state.name) ?? tasks.length;
    const { sliced, hasMore } = applyLimit(tasks, totalCount, limit);
    result.push({
      name: state.name,
      tasks: sliced.map((task) => taskToViewItem(task, state.name, now)),
      totalCount,
      hasMore
    });
  }
  return { states: result, filter };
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
function runEntryOrNull(line) {
  const [, task, run] = line.match(LOG_LINE_RE) ?? [];
  return task && run ? entryFromRunLine(task, run) : null;
}
function parseRunLog(text) {
  const entries = [];
  const brokenLines = [];
  for (const [index, line] of withoutBom(text).split(/\r?\n/).entries()) {
    if (!line.trim() || line.startsWith("#")) continue;
    const entry = runEntryOrNull(line);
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
function timeOf(entry) {
  return parseTimestamp(entry.at)?.getTime() ?? 0;
}
function runsMissingFrom(log, entries) {
  return entries.filter(
    (entry) => !log.get(entry.task)?.some((logged) => runLineOf(logged) === runLineOf(entry))
  );
}
function withLoggedRuns(task, log) {
  const logged = log.get(task.id);
  if (!logged) return task;
  const newestFirst = [...runsMissingFrom(log, markdownRuns(task)), ...logged].sort((a, b) => timeOf(a) - timeOf(b)).slice(-MAX_RUNS).reverse();
  return {
    ...task,
    lastRun: newestFirst.find((entry) => entry.at)?.at,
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
    if (value !== void 0) return { field, value: value.trim() };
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
function splitSections(content) {
  const spans = lineSpans(content);
  const sections = [];
  const sliceOf = (from, to) => content.slice(spans[from]?.start ?? content.length, spans[to - 1]?.end ?? content.length);
  let at = 0;
  let textFrom = 0;
  const flushText = (to) => {
    if (to > textFrom) {
      sections.push({ kind: "text", raw: sliceOf(textFrom, to), line: textFrom + 1 });
    }
  };
  while (at < spans.length) {
    const id = taskHeadingIdOf(spans[at]?.text ?? "");
    if (id === void 0) {
      at++;
      continue;
    }
    flushText(at);
    const end = sectionEnd(spans, at);
    sections.push({ kind: "task", id, raw: sliceOf(at, end), line: at + 1 });
    at = end;
    textFrom = end;
  }
  flushText(spans.length);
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
function tagsOf2(raw) {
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
function keepsRunHistory(collected) {
  return collected.fields.repeats !== void 0 || collected.fields.lastRun !== void 0;
}
function readBody(lines, collected) {
  const [first, ...rest] = lines;
  let body = "description";
  for (const line of first?.trim() === "" ? rest : lines) {
    if (isSectionSeparatorLine(line)) return;
    if (isPlanHeadingLine(line)) {
      body = "plan";
    } else if (isRunsHeadingLine(line) && keepsRunHistory(collected)) {
      body = "runs";
    } else if (body === "runs") {
      const entry = runEntryOf(line);
      if (entry !== void 0) collected.runs.push(entry);
    } else {
      collected[body].push(line);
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
  const plan = collected.plan.join("\n").trim();
  const task = {
    id: heading.id,
    title: heading.title,
    description: collected.description.join("\n").trim(),
    priority: priorityOf(fields.priority, fieldLines.priority, errors, warnings),
    tags: tagsOf2(fields.tags),
    epic: fields.epic,
    assignee: fields.assignee,
    updatedAt: fields.updatedAt,
    waitingUntil: fields.waitingUntil,
    ...fields.repeats !== void 0 ? { repeats: fields.repeats } : {},
    ...fields.lastRun !== void 0 ? { lastRun: fields.lastRun } : {},
    ...plan ? { plan } : {},
    ...collected.runs.length > 0 ? { runs: collected.runs } : {},
    ...Object.keys(collected.attributes).length > 0 ? { attributes: collected.attributes } : {}
  };
  return { task, errors, warnings };
}

// src/core/parser/taskParser.ts
function brokenHeadings(section) {
  const lines = section.raw.split(LINE_BREAK);
  const starts = lines.map((line, index) => looksLikeTaskHeading(line) ? index : -1).filter((index) => index !== -1);
  return starts.map((start, nth) => ({
    line: section.line + start,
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
  for (const section of splitSections(content)) {
    if (section.kind === "text") {
      errors.push(...brokenHeadings(section));
      segments.push({ kind: "text", raw: section.raw });
      continue;
    }
    const parsed = parseTaskSection(section.raw, section.line);
    errors.push(...parsed.errors);
    warnings.push(...parsed.warnings);
    if (parsed.task) {
      tasks.push(parsed.task);
      segments.push({ kind: "task", task: parsed.task, raw: section.raw });
      continue;
    }
    errors.push(...brokenHeadings(section));
    segments.push({ kind: "text", raw: section.raw });
  }
  return { tasks, errors, warnings, segments };
}
function headingIds(rawContent) {
  return withoutBom(rawContent).split(LINE_BREAK).map(taskHeadingIdOf).filter((id) => id !== void 0);
}
function countTaskHeadings(rawContent) {
  return headingIds(rawContent).length;
}

// views/claude/mod/src/boardReader.ts
var BOARD_TASK_LIMIT = 50;
var FOCUS_ORDER = [IN_PROGRESS_STATE, NEXT_STATE, BACKLOG_STATE];
function withoutBom2(text) {
  return text.charCodeAt(0) === 65279 ? text.slice(1) : text;
}
function readConfigStates(configText) {
  let parsed;
  try {
    parsed = JSON.parse(withoutBom2(configText));
  } catch {
    throw new Error(".tasks/config.json is not valid JSON.");
  }
  const states = parsed?.states;
  return states === void 0 ? [...DEFAULT_STATES] : normalizeStates(states, () => void 0);
}
function indexTask(index, entry) {
  const copies = index.get(entry.task.id);
  if (copies) copies.push(entry);
  else index.set(entry.task.id, [entry]);
}
function buildBoard(states, fileTexts, options, workspaceRoot) {
  const tasksByState = /* @__PURE__ */ new Map();
  const displayCounts = /* @__PURE__ */ new Map();
  const tasks = /* @__PURE__ */ new Map();
  const deferredStates = [];
  const { log } = parseRunLog(fileTexts.get(RUN_LOG_FILE) ?? "");
  let issueCount2 = 0;
  for (const state of states) {
    const text = fileTexts.get(state.fileName) ?? "";
    if (isCompletedState(state.name) && !options.loadCompleted) {
      tasksByState.set(state.name, []);
      displayCounts.set(state.name, countTaskHeadings(text));
      deferredStates.push(state.name);
      continue;
    }
    const parsed = parseTasks(text);
    const stateTasks = parsed.tasks.map((task) => withLoggedRuns(task, log));
    issueCount2 += parsed.errors.length;
    tasksByState.set(state.name, stateTasks);
    displayCounts.set(state.name, stateTasks.length);
    for (const task of stateTasks) indexTask(tasks, { task, state: state.name });
  }
  const viewStates = states.flatMap(
    (state) => filterAndPaginate(tasksByState, [state], {
      limit: options.expandedStates.has(state.name) ? null : BOARD_TASK_LIMIT,
      sortBy: isCompletedState(state.name) ? "file" : "priority",
      stateDisplayCounts: displayCounts,
      now: options.now
    }).states
  );
  const focusCandidates2 = FOCUS_ORDER.flatMap(
    (name) => sortTasks(tasksByState.get(name) ?? [], "priority").map((task) => ({ task, state: name }))
  );
  const dueCounts = Object.fromEntries(
    states.map((state) => [
      state.name,
      (tasksByState.get(state.name) ?? []).filter(
        (task) => isDueWork(task, state.name, options.now)
      ).length
    ])
  );
  return {
    snapshot: { states: viewStates, workspaceRoot, deferredStates, dueCounts },
    tasks,
    focusCandidates: focusCandidates2,
    issueCount: issueCount2
  };
}
function findTask(index, id, state) {
  const copies = index.get(id) ?? [];
  if (state === void 0) return copies[0] ?? null;
  return copies.find((copy) => copy.state === state) ?? null;
}
function focusTask(candidates, now = /* @__PURE__ */ new Date()) {
  return candidates.find(
    ({ task, state }) => state === IN_PROGRESS_STATE || !isWaiting(task.waitingUntil, now)
  ) ?? null;
}
function taskDetailOf({ task, state }) {
  const record = { ...task, state };
  return {
    id: task.id,
    title: task.title,
    state,
    priority: task.priority,
    tags: [...task.tags],
    repeats: task.repeats,
    text: taskMarkdown(record),
    body: taskBody(record)
  };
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
    default:
      return { size: "caption", dimColor: true };
  }
}
function digitHotkey(index) {
  return index < MAX_DIGIT_HOTKEYS ? { hotkey: String(index + 1) } : {};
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
function scheduleChip(style, task) {
  return task.due ? style.el.Text({ ...textStyle(style, "chip"), color: "warning", children: ["due"] }) : caption(style, `\u{1F501} ${task.repeats} UTC`);
}
function tabLabel(board2, state) {
  const due = board2.dueCounts[state.name] ?? 0;
  const label = `${state.name} ${state.totalCount}`;
  return due > 0 ? `${label} \xB7 ${due} due` : label;
}
function caption(style, text) {
  return style.el.Text({ ...textStyle(style, "caption"), wrap: "wrap", children: [text] });
}
function countsLine(board2) {
  return board2.states.map((state) => `${state.totalCount} ${state.name.toLowerCase()}`).join(" \xB7 ");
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
  const summary = model.isLoading ? "Refreshing\u2026" : model.board ? countsLine(model.board) : "Markdown tasks in .tasks/";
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
      caption(style, summary)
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
function tabs(style, board2, active) {
  return style.el.Box({
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: style.isRich ? 1 : 2,
    rowGap: style.isRich ? 1 : 0,
    marginTop: 1,
    children: board2.states.map(
      (state, index) => style.el.Button({
        key: tabKey(board2, state.name),
        label: tabLabel(board2, state),
        ...digitHotkey(index),
        ...chrome(style),
        ...style.isRich ? { variant: state.name === active ? "primary" : "secondary" } : {},
        dimColor: state.name !== active,
        onPress: ignore
      })
    )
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
  if (task.repeats) meta.push(scheduleChip(style, task));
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
function listView(style, model, board2) {
  const state = stateNamed(board2, model.tab);
  const rows = [];
  if (!state) {
    rows.push(caption(style, "This board has no states."));
  } else if (state.tasks.length === 0 && board2.deferredStates?.includes(state.name)) {
    rows.push(caption(style, `Loading ${state.name}\u2026`));
  } else if (state.tasks.length === 0) {
    rows.push(caption(style, `No tasks in ${state.name}.`));
  } else {
    rows.push(
      ...state.tasks.map(
        (task) => style.isRich ? card(style, task) : plainRow(style, task, model.columns)
      )
    );
    if (state.hasMore) {
      rows.push(
        style.el.Box({
          flexDirection: "row",
          columnGap: 2,
          children: [
            caption(style, `Showing ${state.tasks.length} of ${state.totalCount}.`),
            style.el.Button({
              key: "show-all",
              label: `Show all ${state.totalCount}`,
              ...chrome(style),
              onPress: ignore
            })
          ]
        })
      );
    }
  }
  return [
    tabs(style, board2, model.tab),
    style.el.Box({
      flexDirection: "column",
      rowGap: style.isRich ? 1 : 0,
      marginTop: 1,
      children: rows
    })
  ];
}
function detailHeading(style, detail2) {
  if (!style.isRich) return [];
  const chips = [
    style.el.Text({ ...textStyle(style, "id"), children: [detail2.id] }),
    priorityChip(style, detail2.priority),
    caption(style, detail2.state)
  ];
  if (detail2.tags.length > 0) chips.push(caption(style, detail2.tags.join(", ")));
  return [
    style.el.Text({ ...textStyle(style, "heading"), wrap: "wrap", children: [detail2.title] }),
    style.el.Box({ flexDirection: "row", columnGap: 1, children: chips })
  ];
}
function moveButtons(style, board2, detail2) {
  return moveTargets(board2, detail2).map(
    (target, index) => style.el.Button({
      key: moveKey(board2, target),
      label: target,
      ...digitHotkey(index),
      ...chrome(style),
      onPress: ignore
    })
  );
}
function detailView(style, board2, detail2, canAct) {
  const commands = [
    style.el.Button({
      key: "back",
      label: "Back",
      hotkey: "b",
      plain: true,
      onPress: ignore
    })
  ];
  if (canAct && !isCompletedState(detail2.state)) {
    commands.push(
      style.el.Button({
        key: "start",
        label: "Start with Claude",
        hotkey: "s",
        ...chrome(style),
        ...style.isRich ? { variant: "primary" } : {},
        onPress: ignore
      })
    );
  }
  if (canAct) {
    commands.push(
      style.el.Button({
        key: "edit",
        label: "Edit with Claude",
        hotkey: "e",
        ...chrome(style),
        onPress: ignore
      })
    );
  }
  const moves = board2 && canAct ? moveButtons(style, board2, detail2) : [];
  const moveSection = moves.length === 0 ? [] : [
    style.el.Box({
      flexDirection: "column",
      children: [
        caption(style, `Move to another state (now ${detail2.state}):`),
        style.el.Box({
          flexDirection: "row",
          flexWrap: "wrap",
          columnGap: style.isRich ? 1 : 2,
          rowGap: style.isRich ? 1 : 0,
          children: moves
        })
      ]
    })
  ];
  const body = style.isRich ? detail2.body : detail2.text;
  return [
    style.el.Box({
      flexDirection: "column",
      rowGap: style.isRich ? 1 : 0,
      marginTop: 1,
      children: [
        style.el.Box({ flexDirection: "row", flexWrap: "wrap", columnGap: 2, children: commands }),
        ...detailHeading(style, detail2),
        ...moveSection
      ]
    }),
    style.el.Box({
      flexDirection: "column",
      marginTop: 1,
      children: body ? [style.el.Markdown({ key: "task-markdown", text: body })] : [caption(style, "No description yet.")]
    })
  ];
}
function bodyOf(style, model) {
  if (model.isMissingBoard) {
    return [
      style.el.Text({ children: ["No .tasks/ board in this folder or above it."] }),
      caption(style, "Claude can create one here and add the TaskPlanner instructions."),
      style.el.Button({
        key: "set-up",
        label: "Set up TaskPlanner",
        ...chrome(style),
        ...style.isRich ? { variant: "primary" } : {},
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
function draftView(style, board2, draft2) {
  const states = newTaskStates(board2);
  return [
    style.el.Box({
      flexDirection: "column",
      rowGap: style.isRich ? 1 : 0,
      marginTop: 1,
      children: [
        style.el.Text({ ...textStyle(style, "heading"), children: ["New task"] }),
        style.el.Input({
          key: NEW_TITLE_KEY,
          label: "Title",
          placeholder: "What needs doing?",
          value: draft2.title,
          submitLabel: "create",
          autoFocus: true,
          onInput: ignore,
          onSubmit: ignore
        }),
        style.el.Select({
          key: NEW_PRIORITY_KEY,
          label: "Priority",
          options: PRIORITIES.map((priority) => ({ value: priority, label: priority })),
          value: draft2.priority,
          onSelect: ignore
        }),
        style.el.Select({
          key: NEW_STATE_KEY,
          label: "State",
          options: states.map((state) => ({ value: state, label: state })),
          value: draft2.state,
          onSelect: ignore
        }),
        caption(
          style,
          "The server assigns the ID. Add the description afterwards with Edit with Claude."
        ),
        style.el.Box({
          flexDirection: "row",
          columnGap: 2,
          children: [
            style.el.Button({
              key: "create-task",
              label: "Create",
              ...chrome(style),
              ...style.isRich ? { variant: "primary" } : {},
              onPress: ignore
            }),
            style.el.Button({
              key: "cancel-new",
              label: "Cancel",
              ...chrome(style),
              onPress: ignore
            })
          ]
        })
      ]
    })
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
function renderBand(el, task, columns, below) {
  const isActive = task.state === IN_PROGRESS_STATE;
  const buttons = [];
  if (!isActive) {
    buttons.push(
      el.Button({ key: "taskplanner-start", label: "Start", plain: true, onPress: ignore })
    );
  }
  buttons.push(
    el.Button({ key: "taskplanner-board", label: "Board", plain: true, onPress: ignore })
  );
  const due = task.recurringDue > 0 ? ` \xB7 ${task.recurringDue} recurring due` : "";
  return bandRow(
    el,
    `${isActive ? "\u25B6" : `${task.state} \xB7`} ${task.id} \xB7 ${task.title}${due}`,
    buttons,
    columns,
    below
  );
}
function renderDueBand(el, recurringDue, columns, below) {
  const board2 = el.Button({
    key: "taskplanner-board",
    label: "Board",
    plain: true,
    onPress: ignore
  });
  return bandRow(el, `Recurring \xB7 ${recurringDue} due`, [board2], columns, below);
}
function renderSetUpBand(el, columns, below, state) {
  if (state.isConfirmingDismiss) {
    const hide = el.Button({
      key: "taskplanner-set-up-hide",
      label: "Hide",
      plain: true,
      onPress: ignore
    });
    const keep = el.Button({
      key: "taskplanner-set-up-keep",
      label: "Cancel",
      plain: true,
      onPress: ignore
    });
    return bandRow(
      el,
      "Never show this here again? Ask Claude to bring it back.",
      [hide, keep],
      columns,
      below
    );
  }
  const setUp = el.Button({
    key: "taskplanner-set-up",
    label: "Set up",
    plain: true,
    onPress: ignore
  });
  const dismiss = el.Button({
    key: "taskplanner-set-up-dismiss",
    label: "Hide",
    plain: true,
    role: "dismiss",
    onPress: ignore
  });
  const text = state.failure ? `TaskPlanner \xB7 could not hide: ${state.failure}` : "TaskPlanner \xB7 no board here";
  return bandRow(el, text, [setUp, dismiss], columns, below);
}
function bandRow(el, text, buttons, columns, below) {
  const label = truncate(
    text,
    Math.max(MIN_LABEL_WIDTH, columns - BAND_BUTTON_ROOM * buttons.length)
  );
  return el.Box({
    flexDirection: "column",
    children: [
      below,
      el.Box({
        flexDirection: "row",
        columnGap: 1,
        children: [el.Text({ dimColor: true, children: [label] }), ...buttons]
      })
    ]
  });
}

// views/claude/mod/src/register.ts
var PANE_ID = "taskplanner";
var PANE_TITLE = "TaskPlanner";
var SERVER_KEY = "taskplanner";
var POLL_INTERVAL_MS = 5e3;
var SCHEDULE_CHECK_INTERVAL_MS = 6e4;
var MISSING_BOARD_TEXT = "No .tasks/ board in this folder or above it.";
var serverName = null;
var boardRoot = null;
var boardSearchFrom = null;
var board = null;
var taskIndex = /* @__PURE__ */ new Map();
var focusCandidates = [];
var issueCount = 0;
var activeTab = null;
var detail = null;
var pendingDetail = null;
var errorText = null;
var isLoading = false;
var isMissingBoard = false;
var setUpFolder = null;
var isSetUpDismissed = false;
var isConfirmingSetUpDismiss = false;
var setUpBandTool = null;
var setUpFailure = null;
var lastSignature = null;
var lastInput = null;
var builtAt = /* @__PURE__ */ new Date(0);
var pollTimer = null;
var scheduleTimer = null;
var refreshRun = null;
var needsRefresh = false;
var hasTextScale = false;
var draft = null;
var notice = null;
var expandedStates = /* @__PURE__ */ new Set();
async function connectServer($) {
  if (serverName) return serverName;
  const connection = await $.mcp.connect(SERVER_KEY);
  if (!connection.isConnected) throw new Error(connection.message);
  serverName = connection.server;
  return connection.server;
}
async function hasBoardAt($, dir) {
  return $.fs.exists(joinPath(dir, ".tasks", "config.json"));
}
async function findBoardRoot($, starts) {
  for (const start of starts) {
    for (const dir of ancestorDirs(start)) {
      if (await hasBoardAt($, dir)) return dir;
    }
  }
  return null;
}
async function locateBoard($) {
  const starts = [await $.session.cwd(), await $.session.root()];
  const searchFrom = starts.join("|");
  if (searchFrom === boardSearchFrom && boardRoot && await hasBoardAt($, boardRoot)) {
    return boardRoot;
  }
  boardSearchFrom = searchFrom;
  const found = await findBoardRoot($, starts);
  if (found !== boardRoot) {
    forgetBoard();
    expandedStates.clear();
  }
  boardRoot = found;
  return found;
}
async function serverAndRoot($) {
  const server = await connectServer($);
  const workspace_root = board?.workspaceRoot ?? boardRoot ?? await $.session.root();
  return { server, workspace_root };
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
  const files = [];
  for (const entry of entries) {
    if (entry.kind !== "file" || !BOARD_FILE_PATTERN.test(entry.name)) continue;
    const stat = await $.fs.stat(joinPath(tasksDir, entry.name));
    files.push({ name: entry.name, size: stat.size, mtimeMs: stat.mtimeMs });
  }
  const runLogPath = joinPath(tasksDir, RUN_LOG_FILE);
  if (await $.fs.exists(runLogPath)) {
    const stat = await $.fs.stat(runLogPath);
    files.push({ name: RUN_LOG_FILE, size: stat.size, mtimeMs: stat.mtimeMs });
  }
  return boardSignature(files);
}
function forgetBoard() {
  board = null;
  taskIndex = /* @__PURE__ */ new Map();
  focusCandidates = [];
  issueCount = 0;
  detail = null;
  pendingDetail = null;
  lastSignature = null;
  lastInput = null;
}
function detailFor(id, state) {
  const indexed = findTask(taskIndex, id, state);
  return indexed ? taskDetailOf(indexed) : null;
}
function reopenDetail() {
  if (pendingDetail) {
    const created = detailFor(pendingDetail.id, pendingDetail.state);
    if (created) {
      detail = created;
      pendingDetail = null;
    }
  } else if (detail) {
    detail = detailFor(detail.id, detail.state);
  }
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
  if (folder !== setUpFolder) {
    isSetUpDismissed = await isSetUpDismissedAt($, folder);
    isConfirmingSetUpDismiss = false;
    setUpFailure = null;
    setUpFolder = folder;
  }
  isMissingBoard = true;
  forgetBoard();
}
async function setSetUpHidden($, isHidden) {
  const folder = await $.session.root();
  const key = setUpDismissedKey(folder);
  if (isHidden) await $.store.set(key, true);
  else await $.store.delete(key);
  setUpFolder = folder;
  isSetUpDismissed = isHidden;
  isConfirmingSetUpDismiss = false;
  setUpFailure = null;
  $.ui.invalidate("ui.render");
  return folder;
}
async function answerSetUpBandTool($, e) {
  if (typeof e.show !== "boolean") return { deny: "`show` must be true or false." };
  try {
    const folder = await setSetUpHidden($, !e.show);
    return { result: setUpBandToolText(e.show, folder, !isMissingBoard) };
  } catch (error) {
    return { deny: errorMessage(error) };
  }
}
function applyBoard(input, now) {
  const loadCompleted = isCompletedState(activeTab) || detail !== null || pendingDetail !== null;
  const options = { loadCompleted, expandedStates, now };
  const read = buildBoard(input.states, input.texts, options, input.root);
  board = read.snapshot;
  taskIndex = read.tasks;
  focusCandidates = read.focusCandidates;
  issueCount = read.issueCount;
  activeTab = pickTab(board, activeTab);
  lastInput = input;
  builtAt = now;
  reopenDetail();
}
async function loadBoard($) {
  const root = await locateBoard($);
  if (!root) {
    await markMissingBoard($);
    return;
  }
  isMissingBoard = false;
  const tasksDir = joinPath(root, ".tasks");
  const signature = await readSignature($, tasksDir);
  const states = readConfigStates(await $.fs.read(joinPath(tasksDir, "config.json")));
  const texts = /* @__PURE__ */ new Map();
  for (const state of states) {
    texts.set(state.fileName, await readTextOrEmpty($, joinPath(tasksDir, state.fileName)));
  }
  texts.set(RUN_LOG_FILE, await readTextOrEmpty($, joinPath(tasksDir, RUN_LOG_FILE)));
  applyBoard({ states, texts, root }, new Date(await $.clock.now()));
  lastSignature = signature;
}
async function runRefresh($) {
  isLoading = true;
  $.ui.invalidate("ui.render");
  try {
    do {
      needsRefresh = false;
      try {
        await loadBoard($);
        errorText = null;
      } catch (error) {
        errorText = errorMessage(error);
      }
    } while (needsRefresh);
  } finally {
    isLoading = false;
    refreshRun = null;
    $.ui.invalidate("ui.render");
  }
}
function refreshBoard($) {
  if (refreshRun) {
    needsRefresh = true;
    return refreshRun;
  }
  refreshRun = runRefresh($);
  return refreshRun;
}
async function syncIfChanged($) {
  try {
    const root = await locateBoard($);
    if (!root) {
      if (!isMissingBoard || board) {
        await markMissingBoard($);
        $.ui.invalidate("ui.render");
      }
      return;
    }
    if (board && await readSignature($, joinPath(root, ".tasks")) === lastSignature) {
      await refreshDueFlags($);
      return;
    }
  } catch (error) {
    errorText = errorMessage(error);
    $.ui.invalidate("ui.render");
    return;
  }
  await refreshBoard($);
}
async function refreshDueFlags($) {
  const now = new Date(await $.clock.now());
  const tasks = [...taskIndex.values()].flat().map(({ task }) => task);
  if (!lastInput || !scheduleFiredSince(tasks, builtAt, now)) return;
  applyBoard(lastInput, now);
  $.ui.invalidate("ui.render");
}
function startScheduleChecks($) {
  if (scheduleTimer) return;
  scheduleTimer = $.clock.every(SCHEDULE_CHECK_INTERVAL_MS, () => {
    void refreshDueFlags($);
  });
}
function startPolling($) {
  if (pollTimer) return;
  pollTimer = $.clock.every(POLL_INTERVAL_MS, () => {
    void syncIfChanged($);
  });
}
function stopPolling() {
  pollTimer?.cancel();
  pollTimer = null;
}
async function openPane($) {
  await $.ui.open({ id: PANE_ID, title: PANE_TITLE, focus: true, closeOnEscape: true });
  startPolling($);
  await refreshBoard($);
}
async function resumeAfterLoad($) {
  const panes = await $.ui.panes();
  if (panes.some((pane) => pane.id === PANE_ID)) startPolling($);
  startScheduleChecks($);
  await syncIfChanged($);
}
async function selectTab($, state) {
  notice = null;
  activeTab = state;
  detail = null;
  $.ui.invalidate("ui.render");
  if (board?.deferredStates?.includes(state)) await refreshBoard($);
}
async function showAll($, state) {
  expandedStates.add(state);
  await refreshBoard($);
}
function openTask($, id, state) {
  notice = null;
  detail = detailFor(id, state);
  errorText = detail ? null : `${id} is no longer on the board.`;
  $.ui.invalidate("ui.render");
}
async function moveTask($, id, target) {
  try {
    const { server, workspace_root } = await serverAndRoot($);
    const result = await $.mcp.call(server, "taskplanner_move", {
      workspace_root,
      task_id: id,
      target_state: target
    });
    if (result.isError) throw new Error(resultText(result));
  } catch (error) {
    errorText = errorMessage(error);
    $.ui.invalidate("ui.render");
    return;
  }
  if (detail) detail = { ...detail, state: target };
  await refreshBoard($);
}
async function createTask($) {
  if (!draft) return;
  const title = draft.title.trim();
  if (!title) {
    notice = "Give the task a title first.";
    $.ui.invalidate("ui.render");
    return;
  }
  const { priority, state } = draft;
  try {
    const { server, workspace_root } = await serverAndRoot($);
    const result = await $.mcp.call(server, "taskplanner_create", {
      workspace_root,
      title,
      priority,
      state
    });
    if (result.isError) throw new Error(resultText(result));
    const id = createdTaskId(result);
    draft = null;
    activeTab = state;
    notice = id ? `Created ${id} in ${state}.` : `Created the task in ${state}.`;
    pendingDetail = id ? { id, state } : null;
    await refreshBoard($);
  } catch (error) {
    errorText = errorMessage(error);
  }
  $.ui.invalidate("ui.render");
}
async function editTask($, task) {
  const text = editPrompt(task);
  const filled = await $.prompt.fill({ text });
  notice = filled.isFilled ? "Describe the change in the prompt below and press Enter." : `Ask Claude: "${text}\u2026"`;
  $.ui.invalidate("ui.render");
}
async function boardDigest($) {
  await refreshBoard($);
  if (isMissingBoard) return MISSING_BOARD_TEXT;
  if (!board) return `TaskPlanner: ${errorText ?? "the board could not be read."}`;
  return boardDigestText(board);
}
async function runBoardCommand($) {
  const surfaces = await $.session.surfaces();
  if (surfaces.length === 0) return { text: await boardDigest($) };
  await openPane($);
  return {};
}
async function startSession($) {
  await $.command.register({
    name: "taskboard",
    description: "Open the TaskPlanner board pane",
    immediate: true
  }).catch((error) => {
    errorText = errorMessage(error);
  });
  setUpBandTool = await $.tool.register(SETUP_BAND_TOOL).then(({ tool }) => tool).catch(() => null);
  hasTextScale = await $.session.version().then(({ version }) => supportsTextScale(version)).catch(() => false);
  void resumeAfterLoad($);
}
function paneModel(e) {
  return {
    board,
    tab: activeTab,
    detail,
    draft,
    notice,
    error: errorText,
    issueCount,
    isLoading,
    isMissingBoard,
    columns: e.props.bodyColumns,
    surface: e.surface,
    hasTextScale
  };
}
function closeDetail($) {
  detail = null;
  notice = null;
  $.ui.invalidate("ui.render");
}
async function startTask($, task) {
  await $.prompt.submit({ text: startPrompt(task), asUser: true });
}
async function submitSetUp($) {
  await $.prompt.submit({ text: SETUP_PROMPT, asUser: true });
}
function openDraft($) {
  draft = startDraft(board);
  detail = null;
  notice = null;
  $.ui.invalidate("ui.render");
}
function cancelDraft($) {
  draft = null;
  $.ui.invalidate("ui.render");
}
function setDraftTitle(title) {
  if (draft) draft = { ...draft, title };
}
function updateDraft($, change) {
  if (draft) draft = { ...draft, ...change };
  $.ui.invalidate("ui.render");
}
function askSetUpDismiss($) {
  isConfirmingSetUpDismiss = true;
  setUpFailure = null;
  $.ui.invalidate("ui.render");
}
async function confirmSetUpDismiss($) {
  try {
    await setSetUpHidden($, true);
  } catch (error) {
    isConfirmingSetUpDismiss = false;
    setUpFailure = errorMessage(error);
    $.ui.invalidate("ui.render");
  }
}
function cancelSetUpDismiss($) {
  isConfirmingSetUpDismiss = false;
  $.ui.invalidate("ui.render");
}
async function startFocusTask($) {
  const focus = focusTask(focusCandidates);
  if (focus) await startTask($, taskDetailOf(focus));
}
async function renderAbovePrompt($, e, next) {
  if (e.props.hasSurvey) return next(e);
  if (isMissingBoard) {
    if (isSetUpDismissed) return next(e);
    const elements2 = $.ui.resolve(e);
    const below2 = await next(e);
    const state = { isConfirmingDismiss: isConfirmingSetUpDismiss, failure: setUpFailure };
    return renderSetUpBand(elements2, e.props.bodyColumns, below2, state);
  }
  const focus = focusTask(focusCandidates);
  const recurringDue = board ? boardDueCount(board) : 0;
  if (!focus && recurringDue === 0) return next(e);
  const elements = $.ui.resolve(e);
  const below = await next(e);
  if (!focus) return renderDueBand(elements, recurringDue, e.props.bodyColumns, below);
  const band = { id: focus.task.id, title: focus.task.title, state: focus.state, recurringDue };
  return renderBand(elements, band, e.props.bodyColumns, below);
}
async function onSessionStart($, e, next) {
  await startSession($);
  return next(e);
}
function onRenderPane($, e) {
  return renderPane($.ui.resolve(e), paneModel(e));
}
async function runPress($, action) {
  switch (action.kind) {
    case "tab":
      return void selectTab($, action.state);
    case "open":
      return openTask($, action.id, action.state);
    case "move":
      return detail ? moveTask($, detail.id, action.target) : void 0;
    case "showAll":
      return activeTab ? void showAll($, activeTab) : void 0;
    case "back":
      return closeDetail($);
    case "start":
      return detail ? void startTask($, detail) : void 0;
    case "edit":
      return detail ? void editTask($, detail) : void 0;
    case "refresh":
      return void refreshBoard($);
    case "newTask":
      return openDraft($);
    case "cancelNew":
      return cancelDraft($);
    case "create":
      return createTask($);
    case "setUp":
      return void submitSetUp($);
    case "openPane":
      return void openPane($);
    case "startFocus":
      return void startFocusTask($);
    case "askDismiss":
      return askSetUpDismiss($);
    case "confirmDismiss":
      return void confirmSetUpDismiss($);
    case "cancelDismiss":
      return cancelSetUpDismiss($);
    default:
      return assertNever(action);
  }
}
function assertNever(value) {
  throw new Error(`Unhandled press: ${JSON.stringify(value)}`);
}
async function onPress($, e, next) {
  if (!isOwnPlugin(e.plugin)) return next(e);
  const action = pressAction(e.element, board, detail);
  if (!action) return next(e);
  await runPress($, action);
  return { element: e.element };
}
async function onInput($, e, next) {
  if (!isOwnPlugin(e.plugin) || e.element !== NEW_TITLE_KEY || !draft) return next(e);
  setDraftTitle(e.value);
  if (e.kind === "submit") await createTask($);
  return { element: e.element, value: e.value };
}
async function onSelect($, e, next) {
  if (!isOwnPlugin(e.plugin)) return next(e);
  if (e.element === NEW_PRIORITY_KEY) updateDraft($, { priority: e.value });
  else if (e.element === NEW_STATE_KEY) updateDraft($, { state: e.value });
  else return next(e);
  return { element: e.element, value: e.value };
}
async function onToolCall($, e, next) {
  if (setUpBandTool !== null && e.tool === setUpBandTool) return answerSetUpBandTool($, e);
  const result = await next(e);
  if (shouldRefreshAfterTool(e.tool, e)) void refreshBoard($);
  return result;
}
async function onPaneClose($, e, next) {
  const result = await next(e);
  if (e.id === PANE_ID) {
    detail = null;
    expandedStates.clear();
    stopPolling();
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
