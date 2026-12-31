# Bancada

Quadro Kanban pessoal, em português.

Três colunas — **A Fazer**, **Fazendo** e **Concluído** — com cartões arrastáveis, título, descrição, contagem por coluna e exclusão com desfazer. O quadro fica salvo neste navegador (`localStorage`, chave `bancada-board-v1`).

## Onde está o código

| Caminho | Função |
| --- | --- |
| `src/components/kanban/board.tsx` | Quadro, arraste, diálogo e desfazer |
| `src/lib/kanban/model.ts` | Colunas, cartões e a lógica de mover |
| `src/lib/kanban/store.ts` | Estado e persistência |
| `src/styles.css` | Cores, tipo e animações |
| `src/routes/index.tsx` | Página inicial |

O app completo roda no Grok App Builder (React, TanStack Start e Tailwind). Este repositório guarda o quadro em si.
