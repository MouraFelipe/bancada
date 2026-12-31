import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  COLUMN_ORDER,
  createSeed,
  findColumn,
  type Card,
  type ColumnId,
  type Columns,
} from "@/lib/kanban/model";

type BoardState = {
  cards: Record<string, Card>;
  columns: Columns;
  setColumns: (columns: Columns) => void;
  addCard: (columnId: ColumnId, title: string, description: string) => string;
  updateCard: (id: string, patch: { title: string; description: string }) => void;
  removeCard: (id: string) => { card: Card; index: number } | null;
  restoreCard: (card: Card, index: number) => void;
};

const seed = createSeed();

const memoryStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

export const useBoard = create<BoardState>()(
  persist(
    (set, get) => ({
      cards: seed.cards,
      columns: seed.columns,
      setColumns: (columns) =>
        set((state) => {
          let cards = state.cards;
          for (const columnId of COLUMN_ORDER) {
            for (const id of columns[columnId]) {
              const card = cards[id];
              if (card && card.columnId !== columnId) {
                if (cards === state.cards) cards = { ...state.cards };
                cards[id] = { ...card, columnId };
              }
            }
          }
          return { columns, cards };
        }),
      addCard: (columnId, title, description) => {
        const id = crypto.randomUUID();
        const card: Card = {
          id,
          columnId,
          title,
          description,
          createdAt: Date.now(),
        };
        set((state) => ({
          cards: { ...state.cards, [id]: card },
          columns: {
            ...state.columns,
            [columnId]: [...state.columns[columnId], id],
          },
        }));
        return id;
      },
      updateCard: (id, patch) =>
        set((state) => {
          const current = state.cards[id];
          if (!current) return state;
          return {
            cards: {
              ...state.cards,
              [id]: { ...current, title: patch.title, description: patch.description },
            },
          };
        }),
      removeCard: (id) => {
        const state = get();
        const card = state.cards[id];
        const columnId = findColumn(state.columns, id) ?? card?.columnId;
        if (!card || !columnId) return null;
        const index = state.columns[columnId].indexOf(id);
        const cards = { ...state.cards };
        delete cards[id];
        set({
          cards,
          columns: {
            ...state.columns,
            [columnId]: state.columns[columnId].filter((item) => item !== id),
          },
        });
        return { card: { ...card, columnId }, index: Math.max(0, index) };
      },
      restoreCard: (card, index) =>
        set((state) => {
          if (state.cards[card.id]) return state;
          const list = state.columns[card.columnId].slice();
          const at = Math.max(0, Math.min(index, list.length));
          list.splice(at, 0, card.id);
          return {
            cards: { ...state.cards, [card.id]: card },
            columns: { ...state.columns, [card.columnId]: list },
          };
        }),
    }),
    {
      name: "bancada-board-v1",
      skipHydration: true,
      storage: createJSONStorage(() =>
        typeof window === "undefined" ? memoryStorage : window.localStorage,
      ),
      partialize: (state) => ({ cards: state.cards, columns: state.columns }),
    },
  ),
);
