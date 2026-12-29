import type { Priority, Task } from '../../../../../src/core/model/task.js';
import { isValidCron } from '../../../../../src/core/util/cron.js';
import type { FormValues } from './messages.js';

type TaskUpdates = { [K in keyof Omit<Task, 'id'>]?: Omit<Task, 'id'>[K] | undefined };

function scheduleFrom(typed: string): string | undefined {
  const schedule = typed.trim();
  if (schedule && !isValidCron(schedule)) {
    throw new Error(
      `"${schedule}" is not a cron schedule. Use 5 fields in UTC, such as "0 7 * * *", or @daily.`,
    );
  }
  return schedule || undefined;
}

function tagsFrom(typed: string): string[] {
  return typed
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

const UPDATE_FROM: Record<string, (typed: string) => TaskUpdates> = {
  title: (title) => ({ title }),
  description: (description) => ({ description }),
  priority: (priority) => ({ priority: priority as Priority }),
  assignee: (assignee) => ({ assignee: assignee || undefined }),
  epic: (epic) => ({ epic: epic || undefined }),
  tags: (tags) => ({ tags: tagsFrom(tags) }),
  repeats: (repeats) => ({ repeats: scheduleFrom(repeats) }),
};

export function taskUpdatesFrom(changes: FormValues): TaskUpdates {
  const updates = Object.entries(changes).map(([field, typed]) =>
    typed === undefined ? {} : UPDATE_FROM[field]?.(typed),
  );
  return Object.assign({}, ...updates);
}
