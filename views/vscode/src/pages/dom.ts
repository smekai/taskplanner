export function closest(target: EventTarget | null, selector: string): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>(selector) : null;
}

export function all(selector: string, root: ParentNode = document): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(selector)];
}

export function byId<E extends HTMLElement = HTMLElement>(id: string): E {
  const element = document.getElementById(id);
  if (!element) throw new Error(`The page has no element with the ID ${id}.`);
  return element as E;
}

export interface Debounced {
  (): void;
  cancel: () => void;
}

export function debounced(action: () => void, delayMs: number): Debounced {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => clearTimeout(timer);
  const schedule = () => {
    cancel();
    timer = setTimeout(action, delayMs);
  };
  return Object.assign(schedule, { cancel });
}

export type ActionHandlers = Record<string, (button: DOMStringMap) => void>;

export function onAction(handlers: ActionHandlers): void {
  document.addEventListener('click', (event) => {
    const button = closest(event.target, '[data-action]');
    handlers[button?.dataset['action'] ?? '']?.(button?.dataset ?? {});
  });
}
