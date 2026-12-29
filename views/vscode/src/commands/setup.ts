import * as vscode from 'vscode';
import * as fs from 'fs';
import { TaskPlannerConfig } from '../../../../src/core/model/config.js';
import { TaskListSortBy } from '../../../../src/core/filter/taskFilter.js';
import { CODEX_CONFIG_FILE, MCP_CONFIG_FILE } from '../ai/aiInstructions.js';
import { SORT_LABELS, getSortBy, setSortBy } from '../config/extensionConfig.js';
import { Project } from '../project/project.js';
import { synchronizeTaskPlannerProject } from '../project/projectSync.js';
import { writeCodexConfigNow, writeMcpConfigNow } from './mcpConfigPrompt.js';

interface SetupItem extends vscode.QuickPickItem {
  run: () => unknown;
}

const SORT_DESCRIPTIONS: Record<TaskListSortBy, string> = {
  priority: 'Sort by priority (P0 first), then by ID',
  name: 'Sort alphabetically by task title',
  id: 'Sort by task ID',
  file: 'Order as in markdown (for drag-reorder in the task list)',
};

export function registerSetupCommand(context: vscode.ExtensionContext, project: Project): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('taskplanner.setup', async () => {
      if (!vscode.workspace.workspaceFolders?.[0]) {
        vscode.window.showErrorMessage('No workspace folder open.');
        return;
      }
      const picked = await vscode.window.showQuickPick(setupItems(project), {
        placeHolder: 'TaskPlanner Setup',
      });
      await picked?.run();
    }),
  );
}

function setupItems(project: Project): SetupItem[] {
  const config = project.configManager.get();
  const isInitialized = fs.existsSync(project.tasksDir);
  const initAi: SetupItem = {
    label: '$(hubot) Initialize AI Instructions',
    description: 'Create/update AGENTS.md, CLAUDE.md, and .cursorrules',
    run: () => vscode.commands.executeCommand('taskplanner.initAi'),
  };
  return [
    ...(isInitialized ? [initAi, ...boardItems(project, config)] : [INIT_PROJECT, initAi]),
    ...toggleItems(project, config),
    ...preferenceItems(),
  ];
}

const INIT_PROJECT: SetupItem = {
  label: '$(folder-opened) Initialize Project',
  description: 'Create .tasks/ folder with task board files',
  run: () => vscode.commands.executeCommand('taskplanner.init'),
};

function boardItems(project: Project, { archiveDoneAfterDays }: TaskPlannerConfig): SetupItem[] {
  return [
    {
      label: '$(archive) Archive completed tasks',
      description: archiveDoneAfterDays
        ? `Move Done tasks older than ${archiveDoneAfterDays} days into .tasks/archive/`
        : 'Set archiveDoneAfterDays in .tasks/config.json first',
      run: () => archiveDone(project),
    },
    {
      label: `$(plug) Write ${MCP_CONFIG_FILE}`,
      description: 'Let hosts that read this file reach the TaskPlanner MCP tools',
      run: () => writeMcpConfigNow(project.workspaceRoot, project.configManager),
    },
    {
      label: `$(plug) Write ${CODEX_CONFIG_FILE}`,
      description:
        'Let Codex reach the TaskPlanner MCP tools; not needed with the plugin from the TaskPlanner repository',
      run: () => writeCodexConfigNow(project.workspaceRoot),
    },
  ];
}

function toggleItems(
  project: Project,
  { aiPlanRequired, readmeAttribution }: TaskPlannerConfig,
): SetupItem[] {
  return [
    {
      label: toggleLabel('AI Planning', aiPlanRequired),
      description: aiPlanRequired
        ? 'AI agents must write a plan before coding (click to disable)'
        : 'AI agents skip the planning step (click to enable)',
      run: () => setPlanning(project, !aiPlanRequired),
    },
    {
      label: toggleLabel('README Attribution', readmeAttribution),
      description: readmeAttribution
        ? 'Add voluntary TaskPlanner attribution during managed updates (click to disable)'
        : 'Do not add TaskPlanner attribution during managed updates (click to enable)',
      run: () => setAttribution(project, !readmeAttribution),
    },
  ];
}

function toggleLabel(name: string, isEnabled: boolean | undefined): string {
  return isEnabled ? `$(check) ${name}: Enabled` : `$(circle-outline) ${name}: Disabled`;
}

function preferenceItems(): SetupItem[] {
  return [
    {
      label: '$(hubot) Configure AI Provider',
      description:
        "Choose Codex, Cursor, Claude Code, VS Code Chat, CLI, or clipboard for 'Implement with AI'",
      run: () => vscode.commands.executeCommand('taskplanner.configureAiProvider'),
    },
    {
      label: `$(list-ordered) Sort By: ${SORT_LABELS[getSortBy()]}`,
      description: 'Change task sort order',
      run: pickSortOrder,
    },
    {
      label: '$(gear) Open Settings',
      description: 'Configure TaskPlanner extension settings',
      run: () => vscode.commands.executeCommand('workbench.action.openSettings', 'taskplanner'),
    },
  ];
}

function setPlanning({ configManager }: Project, isEnabled: boolean): void {
  configManager.change({ aiPlanRequired: isEnabled });
  vscode.window.showInformationMessage(
    `AI Planning ${isEnabled ? 'enabled' : 'disabled'}. Run "Initialize AI Instructions" to update AI files.`,
  );
}

function setAttribution(project: Project, isEnabled: boolean): void {
  project.configManager.change({ readmeAttribution: isEnabled });
  if (isEnabled) addAttribution(project);
  vscode.window.showInformationMessage(
    isEnabled
      ? 'Voluntary README attribution enabled.'
      : 'README attribution disabled. Existing attribution text was left unchanged.',
  );
}

function addAttribution({ workspaceRoot, configManager, installedVersion }: Project): void {
  try {
    synchronizeTaskPlannerProject(workspaceRoot, configManager, installedVersion, {
      force: true,
      syncInstructions: false,
    });
  } catch (error) {
    vscode.window.showWarningMessage(`README attribution update failed: ${error}`);
  }
}

function archiveDone({ taskStore }: Project): void {
  const { archived, files } = taskStore.archiveCompleted();
  vscode.window.showInformationMessage(
    archived > 0
      ? `Archived ${archived} task(s) into ${files.join(', ')}.`
      : nothingArchivedText(taskStore.config),
  );
}

function nothingArchivedText({ archiveDoneAfterDays }: TaskPlannerConfig): string {
  return archiveDoneAfterDays
    ? 'Nothing old enough to archive yet.'
    : 'Archiving is off. Set "archiveDoneAfterDays" in .tasks/config.json to enable it.';
}

async function pickSortOrder(): Promise<void> {
  const options = (Object.keys(SORT_LABELS) as TaskListSortBy[]).map((value) => ({
    label: SORT_LABELS[value],
    description: SORT_DESCRIPTIONS[value],
    value,
  }));
  const picked = await vscode.window.showQuickPick(options, { placeHolder: 'Select sort order' });
  if (!picked) return;
  await setSortBy(picked.value);
  vscode.window.showInformationMessage(`Sort order set to: ${picked.label}`);
}
