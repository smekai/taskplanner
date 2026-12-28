import * as fs from 'fs';
import * as path from 'path';
import { CONFIG_SCHEMA_VERSION, TaskPlannerConfig, createDefaultConfig } from '../model/config.js';
import { RECURRING_STATE_NAME, STATE_NAMES } from '../model/state.js';
import { writeFileAtomic } from '../store/atomicWrite.js';
import { withBoardLock } from '../store/boardLock.js';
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

export class ConfigManager {
  private config: TaskPlannerConfig;
  private configPath: string;
  private diagnostics: ConfigDiagnostic[] = [];
  private unreadableRaw: string | null = null;

  constructor(private tasksDir: string) {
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
    let parsed: Record<string, unknown> = {};
    try {
      const raw = fs.readFileSync(this.configPath, 'utf-8');
      const value: unknown = JSON.parse(withoutBom(raw));
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        this.unreadableRaw = raw;
        report('config.json is not a JSON object; using defaults.');
      } else {
        parsed = value as Record<string, unknown>;
      }
    } catch (error) {
      this.unreadableRaw = fs.readFileSync(this.configPath, 'utf-8');
      report(`config.json could not be parsed (${(error as Error).message}); using defaults.`);
    }

    const defaults = createDefaultConfig() as unknown as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...parsed };

    for (const [key, isValid] of Object.entries(FIELDS)) {
      if (!(key in parsed)) {
        merged[key] = defaults[key];
      } else if (isValid(parsed[key])) {
        merged[key] = parsed[key];
      } else {
        report(`"${key}" in config.json is not valid; using ${JSON.stringify(defaults[key])}.`);
        merged[key] = defaults[key];
      }
    }
    const readableButUnversioned =
      Object.keys(parsed).length > 0 && !isValidVersion(parsed.version);
    if (readableButUnversioned) merged.version = UNVERSIONED_SCHEMA_VERSION;
    merged.states =
      parsed.states !== undefined ? normalizeStates(parsed.states, report) : defaults.states;

    return merged as unknown as TaskPlannerConfig;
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
    const taken = (value: string, wanted: string) => value.toLowerCase() === wanted.toLowerCase();
    if (
      states.some(
        (s) => taken(s.name, RECURRING_STATE_NAME) || taken(s.fileName, RECURRING_FILE_NAME),
      )
    ) {
      return false;
    }
    const order = Math.max(-1, ...states.map((s) => s.order)) + 1;
    states.push({ name: RECURRING_STATE_NAME, fileName: RECURRING_FILE_NAME, order });
    return true;
  }

  private dropLegacySortBy(): boolean {
    const legacy = this.config as TaskPlannerConfig & { sortBy?: unknown };
    if (legacy.sortBy === undefined) return false;
    delete legacy.sortBy;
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
