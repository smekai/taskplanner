import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MAX_RUNS, RUN_LOG_FILE } from '../../../src/core/parser/runLog.js';
import { answer, refusal, structuredTask, taskNotFound, withRecentRuns } from '../answers.js';
import { ADD_ANNOTATIONS, WORKSPACE_ROOT_INPUT } from '../inputs.js';
import type { OpenWorkspaceBoard } from '../workspaceBoard.js';

const VISIBLE_RUN_LOG_WARNING =
  `\n\nWARNING: git does not ignore .tasks/${RUN_LOG_FILE}, so every run shows up as a change. Tell the user. ` +
  `If git tracks the file, "git rm --cached .tasks/${RUN_LOG_FILE}" and a commit fix it and keep the file; ` +
  `otherwise a rule in a .gitignore includes it again and has to go.`;

export function registerRecordRunTool(server: McpServer, openBoard: OpenWorkspaceBoard): void {
  server.registerTool(
    'taskplanner_record_run',
    {
      description: `Record one run of a recurring task after doing its work: sets its last run to now (UTC) and adds the result to its history, of which the last ${MAX_RUNS} are shown. The history is a local file that git ignores (.tasks/${RUN_LOG_FILE}), so a run leaves the working tree clean. Recurring tasks are never moved to Done.`,
      inputSchema: {
        workspace_root: WORKSPACE_ROOT_INPUT,
        task_id: z.string().describe('ID of a task that has a repeats schedule'),
        result: z
          .string()
          .optional()
          .describe('One-line outcome of this run, e.g. "all stores current, Open VSX behind"'),
      },
      annotations: ADD_ANNOTATIONS,
    },
    async ({ workspace_root, task_id, result = '' }) => {
      const { taskStore, fileStore } = await openBoard(workspace_root);
      const found = taskStore.findTask(task_id);
      if (!found) return taskNotFound(task_id);
      if (!found.task.repeats) {
        return refusal(
          `${found.task.id} has no schedule, so it has no runs to record. Give it one with taskplanner_update (repeats), or finish it with taskplanner_move.`,
        );
      }

      const recorded = taskStore.recordRun(found.task.id, result) ?? found.task;
      const isRunLogVisibleToGit = fileStore.runLog.isVisibleToGit();
      const warning = isRunLogVisibleToGit ? VISIBLE_RUN_LOG_WARNING : '';
      return answer(
        `Recorded a run of ${recorded.id}: ${recorded.title} at ${recorded.lastRun} UTC.${warning}`,
        { task: structuredTask(withRecentRuns(recorded), found.stateName), isRunLogVisibleToGit },
      );
    },
  );
}
