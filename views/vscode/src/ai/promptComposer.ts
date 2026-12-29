import type { Task } from '../../../../src/core/model/task.js';
import { STATE_NAMES } from '../../../../src/core/model/state.js';
import type { TaskPlannerConfig } from '../../../../src/core/model/config.js';

const CONVENTIONS =
  'Change the board with the TaskPlanner tools. Without them, follow the TaskPlanner section of AGENTS.md or CLAUDE.md.';

export function startsWithPlanning(task: Task, config: TaskPlannerConfig): boolean {
  return config.aiPlanRequired && !task.repeats;
}

export function composeImplementationPrompt(
  task: Task,
  stateName: string,
  config: TaskPlannerConfig,
): string {
  const context = [
    `${task.repeats ? 'Run recurring task' : 'Implement task'} ${task.id}: ${task.title}`,
    metaLine(task, stateName),
    ...(task.description.trim() ? [`Description:\n${task.description.trim()}`] : []),
    ...(task.plan?.trim() ? [`Existing plan:\n${task.plan.trim()}`] : []),
  ];
  return [...instructions(task, stateName, config, context), CONVENTIONS].join('\n\n');
}

function metaLine(task: Task, stateName: string): string {
  const meta = [`Priority: ${task.priority}`];
  if (task.tags.length > 0) meta.push(`Tags: ${task.tags.join(', ')}`);
  if (task.assignee) meta.push(`Assignee: ${task.assignee}`);
  if (task.repeats) meta.push(`Repeats: ${task.repeats} UTC`);
  meta.push(`Status: ${stateName}`);
  return meta.join(' | ');
}

function instructions(
  task: Task,
  stateName: string,
  config: TaskPlannerConfig,
  context: string[],
): string[] {
  if (task.repeats) {
    return [
      ...context,
      numbered('Workflow:', [
        'Do the work described above, once',
        'Record the result in one line with taskplanner_record_run',
        `Leave the task in ${stateName}: recurring work never moves to ${STATE_NAMES.inProgress} or ${STATE_NAMES.done}`,
      ]),
    ];
  }

  const start =
    stateName === STATE_NAMES.inProgress
      ? []
      : [`Move the task from ${stateName} to ${STATE_NAMES.inProgress} (taskplanner_move)`];
  const finish = [
    'Implement the task',
    'Verify the implementation',
    `Move the task to ${STATE_NAMES.done} when complete (taskplanner_move)`,
  ];
  if (!startsWithPlanning(task, config)) {
    return [...context, numbered('Workflow:', [...start, ...finish])];
  }

  return [
    'Plan this task before implementation. During planning, work read-only: inspect the repository, ask any required questions, and present a proposed plan. Do not modify files or start implementation until the user approves the plan.',
    ...context,
    numbered('Planning phase (read-only):', [
      'Inspect the repository and task context without changing files',
      task.plan?.trim()
        ? 'Review and refine the existing plan; do not silently replace it'
        : 'Propose a concise implementation plan',
      'Stop and wait for explicit user approval',
    ]),
    numbered('After approval:', [
      ...start,
      "Save the approved plan as the task's plan before coding (taskplanner_update)",
      ...finish,
    ]),
  ];
}

function numbered(heading: string, steps: string[]): string {
  return [heading, ...steps.map((step, index) => `${index + 1}. ${step}`)].join('\n');
}
