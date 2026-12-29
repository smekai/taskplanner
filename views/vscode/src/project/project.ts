import type { ConfigManager } from '../../../../src/core/config/configManager.js';
import type { FileStore } from '../../../../src/core/store/fileStore.js';
import type { TaskStore } from '../../../../src/core/store/taskStore.js';

export interface Project {
  workspaceRoot: string;
  tasksDir: string;
  installedVersion: string;
  configManager: ConfigManager;
  fileStore: FileStore;
  taskStore: TaskStore;
}
