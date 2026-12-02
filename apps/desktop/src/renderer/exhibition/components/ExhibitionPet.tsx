import { useRef } from 'react';
import type { Dispatch } from 'react';

import { HazelCompanion } from '../../components/HazelCompanion';
import type { DemoAction } from '../engine/reducer';
import type { DemoPetState } from '../engine/types';

import '../styles/exhibition.css';

export interface ExhibitionPetProps {
  pet: DemoPetState;
  dimmed: boolean;
  dispatch: Dispatch<DemoAction>;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  baseX: number;
  baseY: number;
  moved: boolean;
}

export function ExhibitionPet({
  pet,
  dimmed,
  dispatch,
}: ExhibitionPetProps): React.JSX.Element | null {
  const dragRef = useRef<DragState | null>(null);

  if (!pet.visible) return null;

  const className =
    'exhibition-pet' +
    (pet.tucked ? ' exhibition-pet--tucked' : '') +
    (dimmed ? ' exhibition-pet--dimmed' : '');

  if (pet.tucked) {
    return (
      <div className={className}>
        <button
          className="exhibition-pet__wake"
          onClick={() => {
            dispatch({ type: 'TOGGLE_PET_TUCKED' });
          }}
          title="展开桌宠"
          type="button"
        >
          <span aria-hidden="true" className="exhibition-pet__wake-mark" />
          唤醒 Hazel
        </button>
      </div>
    );
  }

  return (
    <div
      className={className}
      style={{
        transform: `translate(${String(pet.xOffset)}px, ${String(
          pet.yOffset,
        )}px)`,
      }}
    >
      {pet.bubbleText !== null ? (
        <div className="exhibition-pet__bubble" role="status">
          <p>{pet.bubbleText}</p>
          <button
            aria-label="收起桌宠气泡"
            className="exhibition-pet__bubble-close"
            onClick={() => {
              dispatch({ type: 'DISMISS_PET_BUBBLE' });
            }}
            type="button"
          >
            ×
          </button>
        </div>
      ) : null}
      <button
        aria-label="Hazel 桌宠，单击说话，双击收起"
        className="exhibition-pet__figure"
        onDoubleClick={() => {
          dispatch({ type: 'TOGGLE_PET_TUCKED' });
        }}
        onDragStart={(event) => {
          event.preventDefault();
        }}
        onPointerCancel={(event) => {
          if (dragRef.current?.pointerId === event.pointerId) {
            dragRef.current = null;
          }
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            baseX: pet.xOffset,
            baseY: pet.yOffset,
            moved: false,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (drag?.pointerId !== event.pointerId) return;
          const deltaX = event.clientX - drag.startX;
          const deltaY = event.clientY - drag.startY;
          if (!drag.moved && Math.hypot(deltaX, deltaY) <= 5) return;
          drag.moved = true;
          dispatch({
            type: 'SET_PET_POSITION',
            xOffset: drag.baseX + deltaX,
            yOffset: drag.baseY + deltaY,
          });
        }}
        onPointerUp={(event) => {
          const drag = dragRef.current;
          if (drag?.pointerId !== event.pointerId) return;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          dragRef.current = null;
          if (!drag.moved) dispatch({ type: 'CLICK_PET_BUBBLE' });
        }}
        type="button"
      >
        <HazelCompanion pose={pet.pose} />
      </button>
      <span className="exhibition-pet__hint">拖动移动 · 双击收起</span>
    </div>
  );
}
