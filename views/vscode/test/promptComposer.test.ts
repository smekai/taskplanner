import { describe, it, expect } from 'vitest';
import { composeImplementationPrompt, startsWithPlanning } from '../src/ai/promptComposer.js';
import type { Task } from '../../../src/core/model/task.js';
import { Priority } from '../../../src/core/model/task.js';
import type { TaskPlannerConfig } from '../../../src/core/model/config.js';
import { createDefaultConfig } from '../../../src/core/model/config.js';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'TASK-026',
    title: 'Implement with AI button',
    priority: Priority.P1,
    tags: ['feature', 'ui'],
    description: 'Add an Implement with AI action button.',
    ...overrides,
  };
}

describe('composeImplementationPrompt', () => {
  const config = createDefaultConfig();

  it('includes task ID and title', () => {
    const result = composeImplementationPrompt(makeTask(), 'Next', config);
    expect(result).toContain('TASK-026');
    expect(result).toContain('Implement with AI button');
  });

  it('includes priority and tags', () => {
    const result = composeImplementationPrompt(makeTask(), 'Next', config);
    expect(result).toContain('Priority: P1');
    expect(result).toContain('Tags: feature, ui');
  });

  it('includes description', () => {
    const result = composeImplementationPrompt(makeTask(), 'Next', config);
    expect(result).toContain('Add an Implement with AI action button.');
  });

  it('requires read-only planning and approval when aiPlanRequired is true', () => {
    const withPlan: TaskPlannerConfig = { ...config, aiPlanRequired: true };
    const result = composeImplementationPrompt(makeTask(), 'Next', withPlan);
    expect(result).toContain('During planning, work read-only');
    expect(result).toContain('Stop and wait for explicit user approval');
    expect(result).toContain('After approval:');
    expect(result.indexOf('Stop and wait')).toBeLessThan(
      result.indexOf('Move the task from Next to In Progress'),
    );
  });

  it('omits plan-mode instruction when aiPlanRequired is false', () => {
    const noPlanConfig: TaskPlannerConfig = { ...config, aiPlanRequired: false };
    const result = composeImplementationPrompt(makeTask(), 'Backlog', noPlanConfig);
    expect(result).not.toContain('During planning, work read-only');
    expect(result).not.toContain('Stop and wait for explicit user approval');
    expect(result).not.toContain('approved plan');
    expect(result).not.toContain('After approval:');
    expect(result).toContain('Move the task to Done');
  });

  it('includes workflow steps with plan requirement', () => {
    const result = composeImplementationPrompt(makeTask(), 'Next', config);
    expect(result).not.toContain('git branch');
    expect(result).toContain('Move the task from Next to In Progress');
    expect(result).toContain('Save the approved plan');
    expect(result).toContain('Verify the implementation');
    expect(result).toContain('Move the task to Done');
  });

  // The repository instructions forbid editing task files by hand while the tools work.
  it('changes the board with the tools instead of cutting and pasting task files', () => {
    const result = composeImplementationPrompt(makeTask(), 'Next', config);
    expect(result).toContain('taskplanner_move');
    expect(result).not.toMatch(/\bcut\b|paste|\.md file/i);
  });

  it('does not ask to move a task that is already in progress', () => {
    const result = composeImplementationPrompt(makeTask(), 'In Progress', config);
    expect(result).not.toContain('to In Progress');
  });

  it('asks for one recorded run of a recurring task, with no plan and no move', () => {
    const task = makeTask({ repeats: '0 7 * * *' });
    const result = composeImplementationPrompt(task, 'Recurring', config);
    expect(result).toContain('taskplanner_record_run');
    expect(result).toContain('Leave the task in Recurring');
    expect(result).not.toContain('taskplanner_move');
    expect(startsWithPlanning(task, config)).toBe(false);
  });

  it('requires an existing plan to be reviewed instead of silently replaced', () => {
    const task = makeTask({ plan: '- Step 1\n- Step 2' });
    const result = composeImplementationPrompt(task, 'Next', config);
    expect(result).toContain('Existing plan:');
    expect(result).toContain('- Step 1');
    expect(result).toContain('Review and refine the existing plan; do not silently replace it');
  });

  it('includes assignee when present', () => {
    const task = makeTask({ assignee: 'owner' });
    const result = composeImplementationPrompt(task, 'Next', config);
    expect(result).toContain('Assignee: owner');
  });

  it('includes status in metadata', () => {
    const result = composeImplementationPrompt(makeTask(), 'Backlog', config);
    expect(result).toContain('Status: Backlog');
  });
});
