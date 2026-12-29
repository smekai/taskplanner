import type { TaskState } from '../model/state.js';
import { maxTaskIdNumber, taskIdsIn } from '../parser/taskParser.js';
import { errorCode, errorMessage } from '../util/errors.js';
import type { FileStore } from './fileStore.js';

interface TaskFile {
  fileName: string;
  read: () => string;
}

function taskFiles(fileStore: FileStore, states: readonly TaskState[]): TaskFile[] {
  return [
    ...states.map((state) => ({
      fileName: state.fileName,
      read: () => fileStore.readRawContent(state),
    })),
    ...fileStore.listArchiveFiles().map((fileName) => ({
      fileName,
      read: () => fileStore.readArchiveRaw(fileName),
    })),
  ];
}

function textForIds({ fileName, read }: TaskFile): string {
  try {
    return read();
  } catch (error) {
    if (errorCode(error) === 'EISDIR') return '';
    throw new Error(
      `${fileName} could not be read (${errorMessage(error)}), and an ID it uses must not be given out again. Nothing was changed; try again.`,
    );
  }
}

export function highestUsedIdNumber(
  fileStore: FileStore,
  states: readonly TaskState[],
  idPrefix: string,
): number {
  const numbers = taskFiles(fileStore, states).map((file) =>
    maxTaskIdNumber(textForIds(file), idPrefix),
  );
  return Math.max(0, ...numbers);
}

export function usedTaskIds(fileStore: FileStore, states: readonly TaskState[]): Set<string> {
  return new Set(taskFiles(fileStore, states).flatMap(({ read }) => [...taskIdsIn(read())]));
}
