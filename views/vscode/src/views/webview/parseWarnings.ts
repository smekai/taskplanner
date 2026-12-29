import type { ConfigManager } from '../../../../../src/core/config/configManager.js';
import type { TaskStore } from '../../../../../src/core/store/taskStore.js';
import { openTaskFileAtLine } from './openTaskFile.js';
import { parseWarningBanner } from './parseWarningBanner.js';

export class ParseWarnings {
  private isDismissed = false;
  private shownKey = '';

  constructor(
    private readonly taskStore: TaskStore,
    private readonly configManager: ConfigManager,
  ) {}

  banner(): string {
    const warnings = this.taskStore.getWarnings();
    const key = JSON.stringify(warnings);
    if (key !== this.shownKey) {
      this.shownKey = key;
      this.isDismissed = false;
    }
    return this.isDismissed ? '' : parseWarningBanner(warnings);
  }

  dismiss(): void {
    this.isDismissed = true;
  }

  open(fileName: string, line: number): void {
    openTaskFileAtLine(this.configManager.getTasksDir(), fileName, line);
  }
}
