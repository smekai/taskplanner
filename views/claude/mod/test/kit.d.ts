// What pane.test.ts uses of Claude Code's mod kit. The kit has no npm package, and Claude Code writes
// its full types into a gitignored folder. Names follow those types.
declare module 'claude-code/testing' {
  export type Surface = 'terminal' | 'desktop';

  export interface ElementQuery {
    type?: string;
    key?: string;
    text?: string | RegExp;
  }

  export interface Mounted {
    find: (query: ElementQuery) => Promise<{ text: string } | undefined>;
    press: (target: { key: string }) => Promise<unknown>;
    input: (target: { key: string; text: string; kind?: 'change' | 'submit' }) => Promise<unknown>;
    select: (target: { key: string; value: string }) => Promise<unknown>;
    unmount: () => Promise<void>;
  }

  export interface MountTarget {
    plugin: string;
    surface: Surface;
    component: 'Pane' | 'AbovePrompt';
    requestId?: string;
    viewport?: { columns: number; rows: number };
    props: object;
  }

  export interface Engine {
    ui: { mount: (target: MountTarget) => Promise<Mounted> };
    session: {
      start: (e: { surface: Surface; isInteractive: boolean; cwd: string }) => Promise<unknown>;
    };
    command: { run: (e: { command: string; args: string }) => Promise<{ text?: string }> };
    tool: {
      call: (e: {
        tool: string;
        [argument: string]: unknown;
      }) => Promise<{ result?: unknown; deny?: string }>;
      check: (e: { tool: string; input: object }) => Promise<{ decision: string }>;
    };
  }

  export type On = <Event>(event: string, hook: ($: unknown, e: Event) => unknown) => void;

  export interface MockClock {
    advance: (ms: number) => Promise<void>;
    settle: () => Promise<void>;
  }

  export const mock: { clock: (on: On, options?: { now?: number }) => MockClock };

  export interface Matchers {
    toBe: (expected: unknown) => void;
    toEqual: (expected: unknown) => void;
    toBeDefined: () => void;
    toBeUndefined: () => void;
    toMatch: (expected: string | RegExp) => void;
  }

  export const expect: (received: unknown, message?: string) => Matchers;

  export const test: (name: string, body: ($: Engine, on: On) => unknown) => void;
}
