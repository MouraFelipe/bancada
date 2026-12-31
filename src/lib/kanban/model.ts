export type ColumnId = "todo" | "doing" | "done";

export const COLUMN_ORDER: ColumnId[] = ["todo", "doing", "done"];

export const COLUMN_META: Record<ColumnId, { title: string; kicker: string }> = {
  todo: { title: "A Fazer", kicker: "Na fila" },
  doing: { title: "Fazendo", kicker: "Em curso" },
  done: { title: "Concluído", kicker: "Feito" },
};

export type Card = {
  id: string;
  columnId: ColumnId;
  title: string;
  description: string;
  createdAt: number;
};

export type Columns = Record<ColumnId, string[]>;

export function isColumnId(value: string): value is ColumnId {
  return value === "todo" || value === "doing" || value === "done";
}

export function findColumn(columns: Columns, id: string): ColumnId | null {
  for (const columnId of COLUMN_ORDER) {
    if (columns[columnId].includes(id)) return columnId;
  }
  return null;
}

export function relocate(
  columns: Columns,
  activeId: string,
  overId: string,
  translatedTop: number | null,
  overTop: number | null,
  overHeight: number | null,
): Columns | null {
  const from = findColumn(columns, activeId);
  if (!from) return null;
  const to = isColumnId(overId) ? overId : findColumn(columns, overId);
  if (!to || from === to) return null;

  const fromItems = columns[from].filter((id) => id !== activeId);
  const toItems = columns[to];
  let index = toItems.length;
  if (!isColumnId(overId)) {
    const overIndex = toItems.indexOf(overId);
    if (overIndex >= 0) {
      const below =
        translatedTop != null &&
        overTop != null &&
        overHeight != null &&
        translatedTop > overTop + overHeight;
      index = overIndex + (below ? 1 : 0);
    }
  }

  const nextTo = toItems.slice();
  nextTo.splice(index, 0, activeId);
  return { ...columns, [from]: fromItems, [to]: nextTo };
}

export function reorder(columns: Columns, activeId: string, overId: string): Columns | null {
  if (activeId === overId || isColumnId(overId)) return null;
  const from = findColumn(columns, activeId);
  const to = findColumn(columns, overId);
  if (!from || !to || from !== to) return null;
  const items = columns[from];
  const oldIndex = items.indexOf(activeId);
  const newIndex = items.indexOf(overId);
  if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return null;
  const next = items.slice();
  const [item] = next.splice(oldIndex, 1);
  if (!item) return null;
  next.splice(newIndex, 0, item);
  return { ...columns, [from]: next };
}

const SEED_TIME = 1_704_067_200_000;

function seedCard(
  id: string,
  columnId: ColumnId,
  title: string,
  description: string,
  offset: number,
): Card {
  return { id, columnId, title, description, createdAt: SEED_TIME + offset };
}

export function createSeed(): { cards: Record<string, Card>; columns: Columns } {
  const list: Card[] = [
    seedCard(
      "c1",
      "todo",
      "Definir as prioridades da semana",
      "Escolher três entregas e deixar o resto na fila.",
      1,
    ),
    seedCard(
      "c2",
      "todo",
      "Preparar a pauta da reunião",
      "Decisões no topo. Detalhes só se alguém pedir.",
      2,
    ),
    seedCard(
      "c3",
      "todo",
      "Revisar o texto da proposta",
      "Cortar o que soa genérico e deixar o próximo passo claro.",
      3,
    ),
    seedCard(
      "c4",
      "doing",
      "Montar o protótipo da tela",
      "Entrar, ver o quadro e criar o primeiro cartão.",
      4,
    ),
    seedCard(
      "c5",
      "doing",
      "Responder os pontos em aberto",
      "Três mensagens desde ontem. Fechar hoje.",
      5,
    ),
    seedCard(
      "c6",
      "done",
      "Enviar o relatório semanal",
      "Números conferidos e o resumo já foi para o time.",
      6,
    ),
    seedCard(
      "c7",
      "done",
      "Organizar a pasta de referências",
      "Arquivos nomeados. O que não serve foi arquivado.",
      7,
    ),
  ];

  const cards: Record<string, Card> = {};
  const columns: Columns = { todo: [], doing: [], done: [] };
  for (const card of list) {
    cards[card.id] = card;
    columns[card.columnId].push(card.id);
  }
  return { cards, columns };
}
