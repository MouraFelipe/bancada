import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  closestCenter,
  closestCorners,
  defaultDropAnimationSideEffects,
  DndContext,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  DragOverlay,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import {
  COLUMN_META,
  COLUMN_ORDER,
  findColumn,
  isColumnId,
  relocate,
  reorder,
  type Card,
  type ColumnId,
  type Columns,
} from "@/lib/kanban/model";
import { useBoard } from "@/lib/kanban/store";

const dropAnimation: DropAnimation = {
  duration: 220,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: "0.35" } },
  }),
};

const collisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args);
  const hits = pointerHits.length > 0 ? pointerHits : rectIntersection(args);
  let overId = getFirstCollision(hits, "id");
  if (overId != null) {
    const columns = useBoard.getState().columns;
    const overKey = String(overId);
    const overColumn = isColumnId(overKey) ? overKey : findColumn(columns, overKey);
    if (overColumn && isColumnId(overKey) && columns[overColumn].length > 0) {
      const closest = closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter((container) =>
          columns[overColumn].includes(String(container.id)),
        ),
      });
      const inner = getFirstCollision(closest, "id");
      if (inner != null) overId = inner;
    }
    return [{ id: overId }];
  }
  return closestCorners(args);
};

const announcements: Announcements = {
  onDragStart({ active }) {
    const card = useBoard.getState().cards[String(active.id)];
    return `Pegou ${card?.title ?? "o cartão"}.`;
  },
  onDragOver({ active, over }) {
    const card = useBoard.getState().cards[String(active.id)];
    const place = columnName(over?.id);
    return place
      ? `${card?.title ?? "Cartão"} sobre ${place}.`
      : `${card?.title ?? "Cartão"} em movimento.`;
  },
  onDragEnd({ active, over }) {
    const card = useBoard.getState().cards[String(active.id)];
    const place = columnName(over?.id);
    return place
      ? `Moveu ${card?.title ?? "o cartão"} para ${place}.`
      : `Soltou ${card?.title ?? "o cartão"}.`;
  },
  onDragCancel({ active }) {
    const card = useBoard.getState().cards[String(active.id)];
    return `Cancelou o arraste de ${card?.title ?? "o cartão"}.`;
  },
};

function columnName(id: UniqueIdentifier | undefined): string | null {
  if (id == null) return null;
  const key = String(id);
  const columnId = isColumnId(key) ? key : findColumn(useBoard.getState().columns, key);
  return columnId ? COLUMN_META[columnId].title : null;
}

function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function countLabel(count: number) {
  return count === 1 ? "1 cartão" : `${count} cartões`;
}

type DialogState = {
  mode: "create" | "edit";
  columnId: ColumnId;
  cardId?: string;
  token: number;
};

type UndoState = { card: Card; index: number; token: number };

export function Board() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    void useBoard.persist.rehydrate().finally(() => {
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg text-fg">
      {ready ? <LiveBoard /> : <BoardSkeleton />}
    </div>
  );
}
