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

function LiveBoard() {
  const cards = useBoard((state) => state.cards);
  const columns = useBoard((state) => state.columns);
  const setColumns = useBoard((state) => state.setColumns);
  const addCard = useBoard((state) => state.addCard);
  const updateCard = useBoard((state) => state.updateCard);
  const removeCard = useBoard((state) => state.removeCard);
  const restoreCard = useBoard((state) => state.restoreCard);

  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeWidth, setActiveWidth] = useState<number | undefined>(undefined);
  const snapshot = useRef<Columns | null>(null);
  const token = useRef(0);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), 5000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  const total = COLUMN_ORDER.reduce((sum, id) => sum + columns[id].length, 0);
  const done = columns.done.length;
  const activeCard = activeId ? cards[activeId] : undefined;

  function openCreate(columnId: ColumnId) {
    token.current += 1;
    setDialog({ mode: "create", columnId, token: token.current });
  }

  function openEdit(cardId: string) {
    const card = useBoard.getState().cards[cardId];
    if (!card) return;
    token.current += 1;
    setDialog({
      mode: "edit",
      columnId: card.columnId,
      cardId,
      token: token.current,
    });
  }

  function discard(id: string) {
    const removed = removeCard(id);
    if (!removed) return;
    setDialog((current) => (current?.cardId === id ? null : current));
    setUndo({ card: removed.card, index: removed.index, token: Date.now() });
  }

  function onDragStart(event: DragStartEvent) {
    snapshot.current = structuredClone(useBoard.getState().columns);
    setActiveId(String(event.active.id));
    setActiveWidth(event.active.rect.current.initial?.width);
  }

  function onDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over) return;
    const translated = active.rect.current.translated;
    const next = relocate(
      useBoard.getState().columns,
      String(active.id),
      String(over.id),
      translated?.top ?? null,
      over.rect?.top ?? null,
      over.rect?.height ?? null,
    );
    if (next) setColumns(next);
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveId(null);
    snapshot.current = null;
    if (!over) return;
    const next = reorder(useBoard.getState().columns, String(active.id), String(over.id));
    if (next) setColumns(next);
  }

  function onDragCancel() {
    setActiveId(null);
    if (snapshot.current) setColumns(snapshot.current);
    snapshot.current = null;
  }

  function saveCard(input: { title: string; description: string; columnId: ColumnId }) {
    if (!dialog) return;
    if (dialog.mode === "create") {
      const id = addCard(input.columnId, input.title, input.description);
      window.requestAnimationFrame(() => {
        document.getElementById(`card-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
    } else if (dialog.cardId) {
      updateCard(dialog.cardId, input);
      const current = useBoard.getState().cards[dialog.cardId];
      if (current && current.columnId !== input.columnId) {
        const nextColumns = useBoard.getState().columns;
        const from = findColumn(nextColumns, dialog.cardId);
        if (from && from !== input.columnId) {
          setColumns({
            ...nextColumns,
            [from]: nextColumns[from].filter((item) => item !== dialog.cardId),
            [input.columnId]: [...nextColumns[input.columnId], dialog.cardId],
          });
        }
      }
    }
    setDialog(null);
  }

  return (
    <>
      <Header
        done={done}
        total={total}
        onCreate={() => openCreate("todo")}
      />
      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-4 pt-4">
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable:
                "Para pegar um cartão, foque o controle de arrastar e pressione espaço. Use as setas para mover, espaço para soltar e escape para cancelar.",
            },
          }}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          <div className="board-scroll flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-4 md:grid md:grid-cols-3 md:overflow-visible">
            {COLUMN_ORDER.map((columnId) => (
              <Column
                key={columnId}
                columnId={columnId}
                cards={columns[columnId].map((id) => cards[id]).filter((card): card is Card => Boolean(card))}
                onCreate={() => openCreate(columnId)}
                onEdit={openEdit}
                onDelete={discard}
              />
            ))}
          </div>
          <DragOverlayCard card={activeCard} width={activeWidth} />
        </DndContext>
      </div>
      {undo ? (
        <div className="px-4 pb-4" aria-live="polite">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-2 shadow-card">
            <p className="text-sm text-fg">Cartão excluído</p>
            <button
              type="button"
              className="h-11 rounded-lg px-3 text-sm font-semibold text-primary transition-transform duration-150 ease-out active:scale-[0.96]"
              onClick={() => {
                restoreCard(undo.card, undo.index);
                setUndo(null);
              }}
            >
              Desfazer
            </button>
          </div>
        </div>
      ) : null}
      <CardDialog
        state={dialog}
        card={dialog?.cardId ? cards[dialog.cardId] : undefined}
        onClose={() => setDialog(null)}
        onDelete={dialog?.cardId ? () => discard(dialog.cardId as string) : undefined}
        onSave={saveCard}
      />
    </>
  );
}

function DragOverlayCard({ card, width }: { card?: Card; width?: number }) {
  return (
    <DragOverlay dropAnimation={dropAnimation}>
      {card ? (
        <div style={width ? { width } : undefined}>
          <article className="cursor-grabbing rounded-xl bg-surface p-3 shadow-lift">
            <CardBody card={card} />
          </article>
        </div>
      ) : null}
    </DragOverlay>
  );
}

function Header({
  done,
  total,
  onCreate,
  pending = false,
}: {
  done: number;
  total: number;
  onCreate: () => void;
  pending?: boolean;
}) {
  return (
    <header className="shrink-0 border-b border-border">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-primary text-primary-fg">
            <Mark />
          </span>
          <div>
            <h1 className="font-display text-2xl leading-none text-fg md:text-3xl">Bancada</h1>
            <p className="mt-1 text-sm text-muted">
              <span className="md:hidden">Toque e segure para arrastar.</span>
              <span className="hidden md:inline">Arraste os cartões entre as colunas.</span>{" "}
              Salvo neste navegador.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-sm font-medium tabular-nums text-muted">
            {total === 0 ? "Quadro vazio" : `${done} de ${total} prontos`}
          </p>
          <button
            type="button"
            onClick={onCreate}
            disabled={pending}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-fg transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-60"
          >
            <Plus className="size-4" aria-hidden="true" />
            Novo cartão
          </button>
        </div>
      </div>
    </header>
  );
}

function BoardSkeleton() {
  return (
    <>
      <Header done={2} total={7} onCreate={() => {}} pending />
      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-4 pt-4">
        <div className="flex min-h-0 flex-1 gap-3 overflow-hidden md:grid md:grid-cols-3">
          {COLUMN_ORDER.map((columnId) => (
            <section key={columnId} className="flex h-full w-72 shrink-0 flex-col rounded-3xl bg-well p-3 md:w-auto">
              <ColumnHeading columnId={columnId} count={columnId === "todo" ? 3 : 2} />
              <div className="mt-3 h-24 rounded-xl bg-surface/70" />
            </section>
          ))}
        </div>
      </div>
    </>
  );
}

function Column({
  columnId,
  cards,
  onCreate,
  onEdit,
  onDelete,
}: {
  columnId: ColumnId;
  cards: Card[];
  onCreate: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: columnId });
  const meta = COLUMN_META[columnId];

  return (
    <section
      ref={setNodeRef}
      aria-label={`${meta.title}, ${countLabel(cards.length)}`}
      className={cn(
        "flex h-full min-h-0 w-72 shrink-0 snap-start flex-col rounded-3xl bg-well p-3 transition-shadow duration-200 md:w-auto md:min-w-0",
        isOver && "ring-2 ring-primary",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <ColumnHeading columnId={columnId} count={cards.length} />
        <button
          type="button"
          onClick={onCreate}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-faint transition-colors duration-150 hover:bg-surface hover:text-fg"
          aria-label={`Adicionar cartão em ${meta.title}`}
        >
          <Plus className="size-5" aria-hidden="true" />
        </button>
      </div>
      <SortableContext items={cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
        <div className="mt-2 flex min-h-16 flex-1 flex-col gap-2 overflow-y-auto">
          {cards.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-faint">
              Nada por aqui. Adicione um cartão ou solte um nesta coluna.
            </p>
          ) : (
            cards.map((card) => (
              <SortableCard key={card.id} card={card} onEdit={() => onEdit(card.id)} onDelete={() => onDelete(card.id)} />
            ))
          )}
        </div>
      </SortableContext>
    </section>
  );
}

function ColumnHeading({ columnId, count }: { columnId: ColumnId; count: number }) {
  const meta = COLUMN_META[columnId];
  return (
    <div className="min-w-0 px-1 pt-1">
      <p className="text-xs font-medium text-faint">{meta.kicker}</p>
      <div className="mt-0.5 flex items-center gap-2">
        <h2 className="font-display text-2xl leading-none text-fg">{meta.title}</h2>
        <span
          className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-bg px-1.5 text-xs font-semibold tabular-nums text-fg"
          aria-label={countLabel(count)}
        >
          {count}
        </span>
      </div>
    </div>
  );
}

function SortableCard({
  card,
  onEdit,
  onDelete,
}: {
  card: Card;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id });
  const pointerListeners = { ...(listeners ?? {}) };
  const onKeyDown = pointerListeners.onKeyDown;
  delete pointerListeners.onKeyDown;
  const fresh = Date.now() - card.createdAt < 800;

  return (
    <article
      ref={setNodeRef}
      id={`card-${card.id}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "kanban-card flex cursor-grab touch-pan-y gap-1 rounded-xl bg-surface p-1.5 shadow-card active:cursor-grabbing",
        isDragging && "opacity-40 shadow-none",
        fresh && "card-enter",
      )}
      {...pointerListeners}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="grid size-11 shrink-0 cursor-grab place-items-center rounded-lg text-faint hover:bg-well hover:text-fg active:cursor-grabbing"
        aria-label={`Arrastar ${card.title}`}
        onKeyDown={(event) => {
          if (typeof onKeyDown === "function") onKeyDown(event);
        }}
        {...attributes}
      >
        <GripVertical className="size-4" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1 py-1.5 pr-1">
        <CardBody card={card} />
        <div className="mt-1 flex justify-end">
          <IconButton label={`Editar ${card.title}`} onClick={onEdit}>
            <Pencil className="size-4" aria-hidden="true" />
          </IconButton>
          <IconButton label={`Excluir ${card.title}`} onClick={onDelete}>
            <Trash2 className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      </div>
    </article>
  );
}

function CardBody({ card }: { card: Card }) {
  return (
    <>
      <div className="flex items-start gap-2">
        {card.columnId === "done" ? (
          <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
        ) : null}
        <h3 className="font-display text-lg leading-snug break-words text-fg">{card.title}</h3>
      </div>
      {card.description ? (
        <p className="mt-1 text-sm leading-6 break-words whitespace-pre-wrap text-muted">{card.description}</p>
      ) : null}
    </>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      onPointerDown={stopDrag}
      onMouseDown={stopDrag}
      onTouchStart={stopDrag}
      className="grid size-11 place-items-center rounded-lg text-faint transition-colors duration-150 hover:bg-well hover:text-fg"
    >
      {children}
    </button>
  );
}

function stopDrag(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

function CardDialog({
  state,
  card,
  onClose,
  onDelete,
  onSave,
}: {
  state: DialogState | null;
  card?: Card;
  onClose: () => void;
  onDelete?: () => void;
  onSave: (input: { title: string; description: string; columnId: ColumnId }) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [columnId, setColumnId] = useState<ColumnId>("todo");
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (state && !element.open) element.showModal();
    if (!state && element.open) element.close();
  }, [state]);

  useEffect(() => {
    if (!state) return;
    setTitle(state.mode === "edit" ? (card?.title ?? "") : "");
    setDescription(state.mode === "edit" ? (card?.description ?? "") : "");
    setColumnId(state.columnId);
    setError("");
    const focusTimer = window.setTimeout(() => titleRef.current?.focus(), 20);
    return () => window.clearTimeout(focusTimer);
  }, [state?.token]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextTitle = title.trim();
    if (!nextTitle) {
      setError("Dê um título ao cartão.");
      titleRef.current?.focus();
      return;
    }
    onSave({ title: nextTitle, description: description.trim(), columnId });
  }

  return (
    <dialog
      ref={dialogRef}
      className="bancada-dialog"
      aria-labelledby={titleId}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onClose={onClose}
    >
      <form onSubmit={submit} className="rounded-3xl bg-surface p-6 shadow-pop">
        <h2 id={titleId} className="font-display text-2xl text-fg">
          {state?.mode === "edit" ? "Editar cartão" : "Novo cartão"}
        </h2>
        <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-well p-1" role="group" aria-label="Coluna">
          {COLUMN_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={columnId === id}
              onClick={() => setColumnId(id)}
              className={cn(
                "h-11 rounded-lg px-1 text-sm font-medium transition-colors duration-150",
                columnId === id ? "bg-fg font-semibold text-bg" : "text-muted hover:text-fg",
              )}
            >
              {COLUMN_META[id].title}
            </button>
          ))}
        </div>
        <label className="mt-4 block text-sm font-medium text-fg" htmlFor="card-title">
          Título
        </label>
        <input
          ref={titleRef}
          id="card-title"
          value={title}
          maxLength={120}
          onChange={(event) => {
            setTitle(event.target.value);
            if (error) setError("");
          }}
          placeholder="O que precisa ser feito?"
          className="mt-1.5 w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-base text-fg outline-none placeholder:text-faint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        />
        {error ? (
          <p role="alert" className="mt-1.5 text-sm text-primary">
            {error}
          </p>
        ) : null}
        <label className="mt-4 block text-sm font-medium text-fg" htmlFor="card-description">
          Descrição
        </label>
        <textarea
          id="card-description"
          value={description}
          maxLength={600}
          rows={4}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Detalhes, contexto, o próximo passo."
          className="mt-1.5 w-full resize-y rounded-lg border border-border bg-bg px-3 py-2.5 text-base leading-6 text-fg outline-none placeholder:text-faint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        />
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          {onDelete && state?.mode === "edit" ? (
            <button
              type="button"
              onClick={onDelete}
              className="h-11 rounded-lg px-3 text-sm font-medium text-muted hover:text-fg"
            >
              Excluir
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-lg px-4 text-sm font-medium text-muted hover:text-fg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-fg transition-transform duration-150 ease-out active:scale-[0.96]"
            >
              Salvar
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden="true">
      <rect x="3" y="5" width="7" height="22" rx="2" fill="currentColor" />
      <rect x="12.5" y="5" width="7" height="14" rx="2" fill="currentColor" opacity="0.72" />
      <rect x="22" y="5" width="7" height="8" rx="2" fill="currentColor" opacity="0.45" />
    </svg>
  );
}
