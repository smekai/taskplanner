import * as fs from 'fs';
import * as path from 'path';
import type { TaskPlannerConfig } from '../model/config.js';
import { CONFIG_SCHEMA_VERSION, createDefaultConfig } from '../model/config.js';
import { RECURRING_STATE_NAME, STATE_NAMES } from '../model/state.js';
import { writeFileAtomic } from '../store/atomicWrite.js';
import { withBoardLock } from '../store/boardLock.js';
import { errorMessage } from '../util/errors.js';
import { withoutBom } from '../util/text.js';
import { normalizeStates } from './configStates.js';

const RECURRING_SCHEMA_VERSION = 4;
const UNVERSIONED_SCHEMA_VERSION = 1;
const RECURRING_FILE_NAME = 'RECURRING.md';

export interface ConfigDiagnostic {
  message: string;
}

export interface LoadOptions {
  persistMigration?: boolean;
}

type Report = (message: string) => void;

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((item) => typeof item === 'string');

const isValidVersion = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

const FIELDS: Record<string, (value: unknown) => boolean> = {
  version: isValidVersion,
  taskplannerVersion: (v) => typeof v === 'string',
  idPrefix: (v) => typeof v === 'string' && v.length > 0,
  nextId: (v) => typeof v === 'number' && Number.isInteger(v) && v >= 1,
  priorities: (v) => isStringArray(v) && v.length > 0,
  tags: isStringArray,
  insertPosition: (v) => v === 'top' || v === 'bottom',
  aiPlanRequired: (v) => typeof v === 'boolean',
  readmeAttribution: (v) => typeof v === 'boolean',
  mcpConfig: (v) => v === 'written' || v === 'declined',
  archiveDoneAfterDays: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTaskPlannerConfig(value: unknown): value is TaskPlannerConfig {
  if (!isRecord(value)) return false;
  return hasConfigIdentity(value) && hasConfigFlags(value);
}

function hasConfigIdentity(value: Record<string, unknown>): boolean {
  return (
    typeof value['version'] === 'number' &&
    typeof value['taskplannerVersion'] === 'string' &&
    typeof value['idPrefix'] === 'string' &&
    typeof value['nextId'] === 'number' &&
    Array.isArray(value['states'])
  );
}

function hasConfigFlags(value: Record<string, unknown>): boolean {
  return (
    Array.isArray(value['priorities']) &&
    Array.isArray(value['tags']) &&
    (value['insertPosition'] === 'top' || value['insertPosition'] === 'bottom') &&
    typeof value['aiPlanRequired'] === 'boolean' &&
    typeof value['readmeAttribution'] === 'boolean'
  );
}

function validFields(parsed: Record<string, unknown>, report: Report): Record<string, unknown> {
  const defaults: Record<string, unknown> = { ...createDefaultConfig() };
  return Object.fromEntries(
    Object.entries(FIELDS).map(([key, isValid]) => {
      if (key in parsed && isValid(parsed[key])) return [key, parsed[key]];
      if (key in parsed) {
        report(`"${key}" in config.json is not valid; using ${JSON.stringify(defaults[key])}.`);
      }
      return [key, defaults[key]];
    }),
  );
}

export class ConfigManager {
  private config: TaskPlannerConfig;
  private readonly configPath: string;
  private diagnostics: ConfigDiagnostic[] = [];
  private unreadableRaw: string | null = null;

  constructor(private readonly tasksDir: string) {
    this.configPath = path.join(tasksDir, 'config.json');
    this.config = createDefaultConfig();
  }

  getDiagnostics(): readonly ConfigDiagnostic[] {
    return this.diagnostics;
  }

  isConfigUnreadable(): boolean {
    return this.unreadableRaw !== null;
  }

  load(options: LoadOptions = {}): TaskPlannerConfig {
    this.reloadFromDisk();
    const isMigrated = this.migrateConfig();
    if (isMigrated && (options.persistMigration ?? true)) this.change({});
    return this.config;
  }

  change(settings: Partial<TaskPlannerConfig>): void {
    withBoardLock(this.tasksDir, () => {
      const current = this.load({ persistMigration: false });
      this.update(settings);
      try {
        this.save();
      } catch (error) {
        this.config = current;
        throw error;
      }
    });
  }

  reloadFromDisk(): void {
    this.diagnostics = [];
    this.config = this.readFromDisk();
  }

  private readFromDisk(): TaskPlannerConfig {
    this.unreadableRaw = null;
    if (!fs.existsSync(this.configPath)) return createDefaultConfig();

    const report: Report = (message) => this.diagnostics.push({ message });
    const parsed = this.parseConfigFile(report);
    const isUnversioned = Object.keys(parsed).length > 0 && !isValidVersion(parsed['version']);
    const config = {
      ...parsed,
      ...validFields(parsed, report),
      ...(isUnversioned ? { version: UNVERSIONED_SCHEMA_VERSION } : {}),
      states:
        parsed['states'] === undefined
          ? createDefaultConfig().states
          : normalizeStates(parsed['states'], report),
    };
    return isTaskPlannerConfig(config) ? config : createDefaultConfig();
  }

  private parseConfigFile(report: Report): Record<string, unknown> {
    const raw = fs.readFileSync(this.configPath, 'utf-8');
    try {
      const value: unknown = JSON.parse(withoutBom(raw));
      if (isRecord(value)) return value;
      report('config.json is not a JSON object; using defaults.');
    } catch (error) {
      report(`config.json could not be parsed (${errorMessage(error)}); using defaults.`);
    }
    this.unreadableRaw = raw;
    return {};
  }

  private quarantineUnreadable(): boolean {
    const raw = this.unreadableRaw;
    this.unreadableRaw = null;
    if (raw === null) return true;

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(this.tasksDir, `config.invalid-${stamp}.json`);
    try {
      fs.writeFileSync(backupPath, raw, 'utf-8');
      this.diagnostics.push({
        message: `The unreadable config.json was preserved as ${path.basename(backupPath)} before defaults were written.`,
      });
      return true;
    } catch {
      this.diagnostics.push({
        message:
          'config.json could not be parsed and no backup could be written; it was left as is.',
      });
      this.unreadableRaw = raw;
      return false;
    }
  }

  private addRejectedState(): boolean {
    if (this.config.states.some((s) => s.name === STATE_NAMES.rejected)) return false;
    this.config.states.push({ name: STATE_NAMES.rejected, fileName: 'REJECTED.md', order: 4 });
    return true;
  }

  private addRecurringState(): boolean {
    if (this.config.version >= RECURRING_SCHEMA_VERSION) return false;
    const states = this.config.states;
    // WHY: Windows and macOS file systems ignore case, so recurring.md and RECURRING.md are one file.
    if (
      states.some(
        (s) =>
          s.name.toLowerCase() === RECURRING_STATE_NAME.toLowerCase() ||
          s.fileName.toLowerCase() === RECURRING_FILE_NAME.toLowerCase(),
      )
    ) {
      return false;
    }
    const order = Math.max(-1, ...states.map((s) => s.order)) + 1;
    states.push({ name: RECURRING_STATE_NAME, fileName: RECURRING_FILE_NAME, order });
    return true;
  }

  private dropLegacySortBy(): boolean {
    if (!('sortBy' in this.config)) return false;
    Reflect.deleteProperty(this.config, 'sortBy');
    return true;
  }

  private recordSchemaVersion(): boolean {
    if (this.config.version >= CONFIG_SCHEMA_VERSION) return false;
    this.config.version = CONFIG_SCHEMA_VERSION;
    return true;
  }

  private migrateConfig(): boolean {
    const steps = [
      this.addRejectedState(),
      this.addRecurringState(),
      this.dropLegacySortBy(),
      this.recordSchemaVersion(),
    ];
    return steps.some(Boolean);
  }

  save(): void {
    withBoardLock(this.tasksDir, () => {
      if (!this.quarantineUnreadable()) return;
      writeFileAtomic(this.configPath, JSON.stringify(this.config, null, 2) + '\n');
    });
  }

  get(): TaskPlannerConfig {
    return this.config;
  }

  getTasksDir(): string {
    return this.tasksDir;
  }

  update(partial: Partial<TaskPlannerConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  getNextId(): string {
    const id = `${this.config.idPrefix}-${String(this.config.nextId).padStart(3, '0')}`;
    this.config.nextId++;
    this.save();
    return id;
  }

  reconcileNextId(floor: number): boolean {
    if (this.config.nextId < floor) {
      this.config.nextId = floor;
      this.save();
      return true;
    }
    return false;
  }
}
