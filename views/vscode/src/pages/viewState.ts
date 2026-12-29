import type { ViewId } from '../views/webview/messages.js';
import { host } from './host.js';

interface RememberedView {
  item: string;
  top: number;
  left: number;
  focusId: string | null;
  selection: [number, number] | null;
}

type RememberedViews = Partial<Record<ViewId['slot'], RememberedView>>;

type TextField = HTMLInputElement | HTMLTextAreaElement;

function selectionIn(element: Element | null): [number, number] | null {
  const { selectionStart, selectionEnd } = (element ?? {}) as Partial<TextField>;
  return selectionStart == null || selectionEnd == null ? null : [selectionStart, selectionEnd];
}

function remembered(): RememberedViews {
  return (host.getState() ?? {}) as RememberedViews;
}

function restore({ top, left, focusId, selection }: RememberedView, scroller: Element | null) {
  window.scrollTo(0, top);
  if (scroller) scroller.scrollLeft = left;
  const focused = focusId ? document.getElementById(focusId) : null;
  focused?.focus({ preventScroll: true });
  if (focused && selection) (focused as TextField).setSelectionRange(...selection);
}

export function keepViewState({ slot, item = '' }: ViewId): void {
  const scroller = document.querySelector('[data-keep-scroll]');

  const remember = () => {
    const focused = document.hasFocus() ? document.activeElement : null;
    const view: RememberedView = {
      item,
      top: window.scrollY,
      left: scroller?.scrollLeft ?? 0,
      focusId: focused?.id || null,
      selection: selectionIn(focused),
    };
    host.setState({ ...remembered(), [slot]: view });
  };

  const before = remembered()[slot];
  if (before?.item === item) restore(before, scroller);

  document.addEventListener('scroll', remember, { capture: true, passive: true });
  document.addEventListener('focusin', remember);
  document.addEventListener('selectionchange', remember);
  window.addEventListener('blur', remember);
}
