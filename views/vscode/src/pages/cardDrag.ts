import { all, closest } from './dom.js';

const ZONE = '[data-state-name]';

export interface CardDrop {
  taskId: string;
  sourceState: string | undefined;
  zone: HTMLElement;
  y: number;
}

export interface CardDragOptions {
  cardSelector: string;
  onOver?: (drop: CardDrop) => void;
  onOutside?: () => void;
  onDrop: (drop: CardDrop) => void;
  onEnd?: () => void;
}

export function startCardDrag(options: CardDragOptions): void {
  const { cardSelector, onOver, onOutside, onDrop, onEnd } = options;
  let dragged: { taskId: string; sourceState: string | undefined } | null = null;

  document.addEventListener('dragstart', (event) => {
    const card = closest(event.target, cardSelector);
    if (!card || !event.dataTransfer) return;
    const taskId = card.dataset['taskId'] ?? '';
    dragged = { taskId, sourceState: closest(card, ZONE)?.dataset['stateName'] };
    card.classList.add('dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', taskId);
  });

  document.addEventListener('dragend', (event) => {
    closest(event.target, cardSelector)?.classList.remove('dragging');
    all(`${ZONE}.drag-over`).forEach((zone) => zone.classList.remove('drag-over'));
    dragged = null;
    onEnd?.();
  });

  document.addEventListener('dragover', (event) => {
    if (!dragged) return;
    const zone = closest(event.target, ZONE);
    all(`${ZONE}.drag-over`).forEach((zone) => zone.classList.remove('drag-over'));
    if (!zone) {
      onOutside?.();
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    zone.classList.add('drag-over');
    onOver?.({ ...dragged, zone, y: event.clientY });
  });

  document.addEventListener('dragleave', (event) => {
    const zone = closest(event.target, ZONE);
    const isInside = event.relatedTarget instanceof Node && zone?.contains(event.relatedTarget);
    if (!isInside) zone?.classList.remove('drag-over');
  });

  document.addEventListener('drop', (event) => {
    if (!dragged) return;
    event.preventDefault();
    const zone = closest(event.target, ZONE);
    if (!zone) return;
    zone.classList.remove('drag-over');
    onDrop({ ...dragged, zone, y: event.clientY });
  });
}
