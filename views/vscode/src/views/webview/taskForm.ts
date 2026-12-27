export type FormValues = Record<string, string | undefined>;

export interface TaskForm {
  save: (goBack?: boolean) => void;
  settle: (isSaved: boolean) => void;
}

// WHY: the page gets this function as text (toString), so it must not use anything from outside its own body.
export function createTaskForm(
  saved: FormValues,
  read: () => FormValues,
  send: (changes: FormValues, goBack: boolean) => void,
): TaskForm {
  let sent: FormValues | null = null;
  let queued: { goBack: boolean } | null = null;

  function save(goBack = false): void {
    if (sent) {
      queued = { goBack: goBack || queued?.goBack === true };
      return;
    }
    const changes = Object.fromEntries(
      Object.entries(read()).filter(([name, value]) => value !== saved[name]),
    );
    if (!goBack && Object.keys(changes).length === 0) return;
    sent = changes;
    send(changes, goBack);
  }

  function settle(isSaved: boolean): void {
    const next = isSaved ? queued : null;
    if (isSaved) Object.assign(saved, sent);
    sent = null;
    queued = null;
    if (next) save(next.goBack);
  }

  return { save, settle };
}
