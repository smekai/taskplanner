import type { TaskListMessage } from '../views/webview/messages.js';
import { CardDrop, startCardDrag } from './cardDrag.js';
import { all } from './dom.js';
import { Extent, indicatorTopAt, insertIndexAt } from './dropPosition.js';
import { post } from './host.js';

const LAST_INDEX = 999999;
const CLICK_AFTER_DRAG_MS = 250;

let ignoreClicksUntil = 0;

export function isClickAfterDrag(): boolean {
  return Date.now() < ignoreClicksUntil;
}

function createIndicator(): HTMLElement {
  const indicator = document.createElement('div');
  indicator.id = 'task-list-drop-indicator';
  indicator.className = 'drop-indicator';
  Object.assign(indicator.style, { display: 'none', position: 'fixed', zIndex: '10000' });
  document.body.appendChild(indicator);
  return indicator;
}

function isGroupHeader(zone: HTMLElement): boolean {
  return zone.classList.contains('group-header-dnd');
}

function otherCardsIn({ zone, taskId }: CardDrop): Extent[] {
  return all('.task-card', zone)
    .filter((card) => card.dataset.taskId !== taskId)
    .map((card) => card.getBoundingClientRect());
}

function indicatorTop(drop: CardDrop): number {
  const zone = drop.zone.getBoundingClientRect();
  if (isGroupHeader(drop.zone)) return zone.bottom - 1;
  const cards = otherCardsIn(drop);
  return indicatorTopAt(zone, cards, insertIndexAt(cards, drop.y));
}

function dropCard(drop: CardDrop): void {
  const { taskId, sourceState, zone, y } = drop;
  const { stateName: targetState = '', collapsed } = zone.dataset;
  const index = isGroupHeader(zone) ? LAST_INDEX : insertIndexAt(otherCardsIn(drop), y);
  post<TaskListMessage>(
    sourceState === targetState
      ? { type: 'reorderTask', taskId, newIndex: index }
      : { type: 'moveTask', taskId, targetState, targetIndex: index },
  );
  if (isGroupHeader(zone) && collapsed === 'true') {
    post<TaskListMessage>({ type: 'expandGroup', groupLabel: targetState });
  }
}

export function startTaskListDrag(): void {
  const indicator = createIndicator();
  const hide = () => {
    indicator.style.display = 'none';
  };
  startCardDrag({
    cardSelector: '.task-card[draggable="true"]',
    onOutside: hide,
    onOver: (drop) => {
      const { left, width } = drop.zone.getBoundingClientRect();
      Object.assign(indicator.style, {
        display: 'block',
        left: `${left}px`,
        width: `${width}px`,
        top: `${indicatorTop(drop)}px`,
      });
    },
    onDrop: (drop) => {
      hide();
      dropCard(drop);
    },
    onEnd: () => {
      hide();
      ignoreClicksUntil = Date.now() + CLICK_AFTER_DRAG_MS;
    },
  });
}
