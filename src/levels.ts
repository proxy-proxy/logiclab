import { Val, evaluate, parse } from './apl';

export interface Case {
  inputs: Record<string, Val>;
  expected: Val;
}

export interface Level {
  id: string;
  title: string;
  brief: string;
  hints: string[];
  inputs: string[];
  allowed: string[];
  /** 'set' ignora ordem/repetição; 'exact' compara o vetor inteiro */
  mode: 'set' | 'exact';
  solution: string;
  cases: Case[];
  /** grupo (tópico) ao qual o nível pertence — ver GROUPS */
  group: string;
  /** níveis que precisam estar concluídos para liberar este */
  requires: string[];
  /** posição no mapa: [coluna, linha] (aceita frações) */
  at: [number, number];
}

export interface Group {
  id: string;
  /** tópico exibido no mapa */
  title: string;
  /** rótulo curto (ex.: nível de dificuldade) */
  label: string;
  desc: string;
}

export const GROUPS: Group[] = [
  { id: 'conjuntos', title: 'Teoria dos conjuntos', label: 'Fundamentos', desc: 'União, interseção, diferença, pertinência e inclusão' },
  { id: 'relacoes', title: 'Relações entre conjuntos', label: 'Novos operadores', desc: 'Subconjunto, superconjunto e igualdade por inclusão' },
  { id: 'vetores', title: 'Vetores e reduções', label: 'Intermediário', desc: 'Contar, gerar e reduzir vetores' },
  { id: 'booleana', title: 'Álgebra booleana', label: 'Lógica digital', desc: 'Portas lógicas, De Morgan e somadores' },
  { id: 'aritmetica', title: 'Aritmética de vetores', label: 'Avançado', desc: 'Elemento a elemento, extremos, médias e MDC/MMC' },
  { id: 'quantificadores', title: 'Quantificadores', label: 'Lógica de predicados', desc: 'Para todo (∀), existe (∃) e não existe (∄)' },
];

export const isUnlocked = (l: Level, solved: Record<string, unknown>) => l.requires.every((r) => solved[r]);

interface RawLevel extends Omit<Level, 'cases'> {
  cases: Record<string, Val>[];
}

const RAW: RawLevel[] = [
  {
    id: 'intersecao', title: 'Interseção',
    group: 'conjuntos', requires: [], at: [1, 1],
    brief: 'Produza os elementos que estão em A e também em B.',
    hints: [
      'O símbolo de intersecção ∩ retorna os elementos comuns nos conjuntos.',
      `Use (A ∩ B).`,
    ],
    inputs: ['A', 'B'], allowed: ['∩'], mode: 'set', solution: 'A∩B',
    cases: [
      { A: [1, 2, 3, 4, 5], B: [2, 4, 5, 6] }, { A: [7, 8, 9], B: [1, 2, 3] },
      { A: [1, 3, 5, 7], B: [1, 3, 5, 7] }, { A: [10, 20, 30], B: [30, 40, 10, 50] },
    ],
  },
  {
    id: 'uniao', title: 'União',
    group: 'conjuntos', requires: ['intersecao'], at: [2, 0],
    brief: 'Produza todos os elementos que estão em A ou em B (sem repetir).',
    hints: [
      'O símbolo de união ∪ une os conjuntos.',
      'Use (A ∪ B).',
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪'],
    mode: 'set', solution: 'A∪B',
    cases: [
      { A: [1, 2, 3], B: [3, 4, 5] }, { A: [], B: [9, 8] },
      { A: [2, 4, 6], B: [2, 4, 6] }, { A: [5, 1], B: [1, 7, 5, 3] },
    ],
  },
  {
    id: 'diferenca', title: 'Diferença',
    group: 'conjuntos', requires: ['intersecao'], at: [2, 1],
    brief: 'Produza os elementos de A que NÃO estão em B.',
    hints: [
      'O símbolo ~ entre dois conjuntos significa "sem". A ordem dos fatores importa!',
      'Use (A ~ B).',
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪', '~'],
    mode: 'set', solution: 'A~B',
    cases: [
      { A: [1, 2, 3, 4, 5], B: [2, 4] }, { A: [1, 2], B: [1, 2, 3] },
      { A: [8, 9, 10], B: [] }, { A: [3, 6, 9, 12], B: [6, 12, 15] },
    ],
  },
  {
    id: 'simetrica', title: 'Diferença simétrica',
    group: 'conjuntos', requires: ['uniao', 'diferenca'], at: [3, 0.5],
    brief: 'Produza os elementos que estão em A ou em B, mas não nos dois.',
    hints: [
      'A expressão é avaliada da direita para a esquerda, sem precedência: use parênteses. ',
      'Pense em (união) sem (interseção).',
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪', '~'],
    mode: 'set', solution: '(A∪B)~(A∩B)',
    cases: [
      { A: [1, 2, 3, 4], B: [3, 4, 5, 6] }, { A: [1, 2], B: [1, 2] },
      { A: [], B: [4, 5] }, { A: [10, 20, 30], B: [20, 40] },
    ],
  },

  /* ───────── Teoria dos conjuntos (continuação) ───────── */
  {
    id: 'c-unicos', title: 'Sem repetições',
    group: 'conjuntos', requires: ['uniao'], at: [4, 0],
    brief: 'Remova os elementos repetidos de A, mantendo a ordem da primeira aparição.',
    hints: [
      '∪ funciona como operador unário e devolve apenas os elementos que não se repetem',
      'Use (∪A).',
    ],
    inputs: ['A'],
    allowed: ['∩', '∪'],
    mode: 'exact', solution: '∪A',
    cases: [{ A: [3, 1, 3, 2, 1] }, { A: [5, 5, 5] }, { A: [] }, { A: [1, 2, 3] }],
  },
  {
    id: 'c-pertinencia', title: 'Pertinência',
    group: 'conjuntos', requires: ['diferenca'], at: [4, 1],
    brief: 'Para cada elemento de A, produza 1 se ele está em B e 0 se não está.',
    hints: [
      '∊ pergunta, para cada elemento da esquerda, se ele pertence ao vetor da direita',
      'Use (A ∊ B).'
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪', '~', '∊'],
    mode: 'exact', solution: 'A∊B',
    cases: [
      { A: [1, 2, 3, 4], B: [2, 4, 6] }, { A: [7, 8], B: [] },
      { A: [], B: [1] }, { A: [5, 5, 9], B: [5] },
    ],
  },
  {
    id: 'c-tres-inter', title: 'Interseção de três',
    group: 'conjuntos', requires: ['c-unicos'], at: [5, 0],
    brief: 'Produza os elementos que estão em A, em B e também em C.',
    hints: [
      'Encadeie duas interseções.',
    ],
    inputs: ['A', 'B', 'C'],
    allowed: ['∩', '∪'],
    mode: 'set', solution: 'A∩B∩C',
    cases: [
      { A: [1, 2, 3, 4, 5], B: [2, 3, 5, 7], C: [3, 5, 8] }, { A: [1, 2], B: [3, 4], C: [1, 3] },
      { A: [4, 5, 6], B: [4, 5, 6], C: [6, 5, 4] }, { A: [], B: [1], C: [1] },
    ],
  },
  {
    id: 'c-subconjunto', title: 'Subconjunto',
    group: 'conjuntos', requires: ['c-pertinencia'], at: [5, 1],
    brief: 'Produza 1 se todo elemento de A está em B (A ⊆ B), senão 0. O conjunto vazio é subconjunto de qualquer outro.',
    hints: [
      'Pergunte a cada elemento de A se está em B e depois reduza: todos precisam ser 1.',
      'Use (∧/ (A ∊ B)).'
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪', '~', '∊', '∧', '/'],
    mode: 'exact', solution: '∧/A∊B',
    cases: [
      { A: [2, 4], B: [1, 2, 3, 4] }, { A: [2, 5], B: [1, 2, 3, 4] },
      { A: [], B: [1] }, { A: [1, 2, 3], B: [3, 2, 1] }, { A: [1], B: [] },
    ],
  },
  {
    id: 'c-fora', title: 'Fora de A e de B',
    group: 'conjuntos', requires: ['c-tres-inter'], at: [6, 0],
    brief: 'Produza os elementos do universo C que não estão em A nem em B.',
    hints: [
      'Una A e B e tire isso de C.',
      'Use (C ~ A ∪ B).'
    ],
    inputs: ['A', 'B', 'C'],
    allowed: ['∩', '∪', '~'],
    mode: 'set', solution: 'C~A∪B',
    cases: [
      { A: [1, 2], B: [2, 3], C: [1, 2, 3, 4, 5] }, { A: [], B: [], C: [7, 8] },
      { A: [1, 2, 3], B: [4], C: [1, 2, 3, 4] }, { A: [9], B: [8], C: [1, 2, 3] },
    ],
  },
  {
    id: 'c-disjuntos', title: 'Conjuntos disjuntos',
    group: 'conjuntos', requires: ['c-subconjunto'], at: [6, 1],
    brief: 'Produza 1 se A e B não têm nenhum elemento em comum, senão 0.',
    hints: [
      '≢ conta os elementos de um vetor.',
      'Conte a interseção e compare o resultado com 0.',
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪', '~', '∊', '∧', '/', '≢', '='],
    mode: 'exact', solution: '0=≢A∩B',
    cases: [
      { A: [1, 2], B: [3, 4] }, { A: [1, 2], B: [2, 3] },
      { A: [], B: [] }, { A: [5], B: [5] },
    ],
  },
  {
    id: 'c-demorgan', title: 'De Morgan (conjuntos)',
    group: 'conjuntos', requires: ['c-fora'], at: [7, 0],
    brief: 'Produza o mesmo resultado de "Fora de A e de B", mas sem usar ∪.',
    hints: [
      'Lei de De Morgan: o que está fora de (A ∪ B) é o que está fora de A e também fora de B.',
    ],
    inputs: ['A', 'B', 'C'],
    allowed: ['∩', '∪', '~'],
    mode: 'set', solution: '(C~A)∩C~B',
    cases: [
      { A: [1, 2], B: [2, 3], C: [1, 2, 3, 4, 5] }, { A: [], B: [], C: [7, 8] },
      { A: [1, 2, 3], B: [4], C: [1, 2, 3, 4] }, { A: [9], B: [8], C: [1, 2, 3] },
    ],
  },
  {
    id: 'c-igualdade', title: 'Conjuntos iguais',
    group: 'conjuntos', requires: ['c-disjuntos'], at: [7, 1],
    brief: 'Produza 1 se A e B têm exatamente os mesmos elementos (ignorando ordem e repetições), senão 0.',
    hints: [
      'Dois conjuntos são iguais quando não sobra nada de nenhum lado',
      'conte (A ~ B), (B ~ A) e compare com 0.'
    ],
    inputs: ['A', 'B'],
    allowed: ['~', '≢', ',', '='],
    mode: 'exact', solution: '0=≢(A~B),B~A',
    cases: [
      { A: [1, 2, 3], B: [3, 2, 1] }, { A: [1, 1, 2], B: [2, 1] },
      { A: [1, 2], B: [1, 2, 3] }, { A: [], B: [] }, { A: [4], B: [5] },
    ],
  },
  {
    id: 'c-incl-excl', title: 'Inclusão–exclusão',
    group: 'conjuntos', requires: ['c-igualdade'], at: [8, 1],
    brief: 'Calcule quantos elementos tem A ∪ B sem usar ∪: some os tamanhos e desconte o que foi contado duas vezes.',
    hints: [
      '|A ∪ B| = |A| + |B| − |A ∩ B|.',
      'Use parênteses nas contagens',
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '≢', '+', '-'],
    mode: 'exact', solution: '(≢A)+(≢B)-≢A∩B',
    cases: [
      { A: [1, 2, 3], B: [3, 4] }, { A: [1, 2], B: [3, 4] },
      { A: [], B: [5] }, { A: [1, 2, 3], B: [1, 2, 3] },
    ],
  },
  {
    id: 'contagem', title: 'Quantos em comum?',
    group: 'vetores', requires: ['intersecao'], at: [2, 2.4],
    brief: 'A saída é um número: quantos elementos A e B têm em comum.',
    hints: [
      '≢ conta os elementos de um vetor. Lembre: tudo à direita de ≢ é calculado primeiro.',
    ],
    inputs: ['A', 'B'], allowed: ['∩', '∪', '~', '≢', '⍴'], mode: 'exact', solution: '≢A∩B',
    cases: [
      { A: [1, 2, 3, 4, 5], B: [2, 4, 5, 6] }, { A: [1, 2], B: [3, 4] },
      { A: [7, 8, 9], B: [9, 8, 7] }, { A: [], B: [1] },
    ],
  },
  {
    id: 'soma-uniao', title: 'Soma da união',
    group: 'vetores', requires: ['contagem'], at: [3, 2.4],
    brief: 'Some todos os elementos da união de A e B. A saída é um número.',
    hints: [
      '+/ reduz um vetor somando seus elementos. Ex.: +/ 1 2 3 → 6.',
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪', '~', '+', '/'],
    mode: 'exact', solution: '+/A∪B',
    cases: [
      { A: [1, 2, 3], B: [3, 4] }, { A: [10, 20], B: [20, 30] },
      { A: [], B: [5] }, { A: [1, 1, 2], B: [2, 3, 3] },
    ],
  },

  /* ───────── Vetores e reduções (continuação) ───────── */
  {
    id: 'presentes', title: 'Presentes', group: 'vetores', requires: ['soma-uniao'], at: [4, 2.4],
    brief: 'Conte quantos elementos de A também aparecem em B (repetições de A contam).',
    hints: [
      '(A ∊ B) devolve um vetor booleano. Some esse vetor.',
      'Use +/ psra somar o vetor',
    ],
    inputs: ['A', 'B'], allowed: ['∩', '∪', '~', '≢', '+', '/', '∊'], mode: 'exact', solution: '+/A∊B',
    cases: [
      { A: [1, 2, 3, 4], B: [2, 4, 6] }, { A: [5, 5, 5], B: [5] },
      { A: [1], B: [2] }, { A: [], B: [1] },
    ],
  },
  {
    id: 'inverter', title: 'Espelho', group: 'vetores', requires: ['presentes'], at: [5, 2.4],
    brief: 'Produza A seguido de A invertido (por exemplo, 1 2 3 vira 1 2 3 3 2 1).',
    hints: [
      '⌽(phi) inverte um vetor e `,` concatena dois vetores.'
    ],
    inputs: ['A'],
    allowed: ['⌽', ','],
    mode: 'exact', solution: 'A,⌽A',
    cases: [{ A: [1, 2, 3] }, { A: [7] }, { A: [4, 5] }, { A: [] }],
  },
  {
    id: 'iota', title: 'Contagem', group: 'vetores', requires: ['contagem'], at: [3, 3.4],
    brief: 'Dado N, produza os números de 1 até N.',
    hints: [
      '⍳ (iota) gera 1…N (Se N for zero, o resultado é um conjunto vazio).',
      '⍳5 = 1 2 3 4 5.',
    ],
    inputs: ['N'],
    allowed: ['⍳'],
    mode: 'exact', solution: '⍳N',
    cases: [{ N: [5] }, { N: [1] }, { N: [0] }, { N: [8] }],
  },
  {
    id: 'soma-n', title: 'Soma de 1 até N', group: 'vetores', requires: ['iota'], at: [4, 3.4],
    brief: 'Dado N, calcule 1 + 2 + … + N.',
    hints: [
      'Gere os números com ⍳ e depois reduza.',
    ],
    inputs: ['N'],
    allowed: ['⍳', '+', '/'],
    mode: 'exact', solution: '+/⍳N',
    cases: [{ N: [5] }, { N: [10] }, { N: [1] }, { N: [0] }],
  },
  {
    id: 'fatorial', title: 'Fatorial', group: 'vetores', requires: ['soma-n'], at: [5, 3.4],
    brief: 'Dado N, calcule N! (o produto de 1 até N). O fatorial de 0 é 1.',
    hints: [
      'Troque a soma por produto: ×/ reduz multiplicando. O produto vazio vale 1.',
    ],
    inputs: ['N'],
    allowed: ['⍳', '×', '/'],
    mode: 'exact', solution: '×/⍳N',
    cases: [{ N: [5] }, { N: [3] }, { N: [0] }, { N: [6] }],
  },
  {
    id: 'quadrados', title: 'Quadrados', group: 'vetores', requires: ['fatorial'], at: [6, 3.4],
    brief: 'Dado N, produza os quadrados de 1 até N (1 4 9 …).',
    hints: [
      'Multiplique ⍳N por ele mesmo, elemento a elemento. Use parênteses em volta do primeiro ⍳N.',
    ],
    inputs: ['N'],
    allowed: ['⍳', '×'],
    mode: 'exact', solution: '(⍳N)×⍳N',
    cases: [{ N: [4] }, { N: [1] }, { N: [6] }, { N: [0] }],
  },

  /* ───────── Álgebra booleana ───────── */
  {
    id: 'bool-and', title: 'Porta AND', group: 'booleana', requires: [], at: [1, 6],
    brief: 'Cada entrada é uma sequência de bits. A saída é 1 apenas onde A e B são 1.',
    hints: [
      'Com valores booleanos, ∧ é a porta E (AND). A operação é feita bit a bit, em cada posição.',
    ],
    inputs: ['A', 'B'],
    allowed: ['∧'],
    mode: 'exact', solution: 'A∧B',
    cases: [
      { A: [0, 0, 1, 1], B: [0, 1, 0, 1] }, { A: [1, 1, 1, 1], B: [1, 0, 1, 0] },
      { A: [0, 0, 0], B: [1, 1, 1] }, { A: [1, 0, 1, 1, 0], B: [1, 1, 0, 1, 0] },
    ],
  },
  {
    id: 'bool-or', title: 'Porta OR', group: 'booleana', requires: ['bool-and'], at: [2, 5.5],
    brief: 'A saída é 1 onde A ou B (ou ambos) são 1.',
    hints: [
      'Com valores booleanos, ∨ é a porta OU (OR).',
    ],
    inputs: ['A', 'B'],
    allowed: ['∧', '∨'],
    mode: 'exact', solution: 'A∨B',
    cases: [
      { A: [0, 0, 1, 1], B: [0, 1, 0, 1] }, { A: [0, 0, 0, 0], B: [0, 0, 0, 0] },
      { A: [1, 0, 1], B: [0, 0, 1] }, { A: [0, 1, 0, 1, 0], B: [0, 0, 1, 1, 0] },
    ],
  },
  {
    id: 'bool-not', title: 'Porta NOT', group: 'booleana', requires: ['bool-and'], at: [2, 6.5],
    brief: 'Inverta cada bit de A: 0 -> 1 e 1 -> 0.',
    hints: [
      'Com um escalar booleano, ~ é a negação lógica.',
    ],
    inputs: ['A'],
    allowed: ['∧', '∨', '~'],
    mode: 'exact', solution: '~A',
    cases: [{ A: [0, 1] }, { A: [1, 1, 0, 1] }, { A: [0, 0, 0] }, { A: [1, 0, 0, 1, 1, 0] }],
  },
  {
    id: 'bool-nor', title: 'Porta NOR', group: 'booleana', requires: ['bool-or'], at: [3, 5.5],
    brief: 'A saída é 1 apenas onde A e B são ambos 0.',
    hints: [
      'a negação de OU',
    ],
    inputs: ['A', 'B'], allowed: ['∧', '∨', '~'], mode: 'exact', solution: '~A∨B',
    cases: [
      { A: [0, 0, 1, 1], B: [0, 1, 0, 1] }, { A: [1, 1, 1], B: [0, 0, 0] },
      { A: [0, 0, 0], B: [0, 0, 0] }, { A: [1, 0, 1, 0, 0], B: [0, 0, 0, 1, 1] },
    ],
  },
  {
    id: 'bool-nand', title: 'Porta NAND', group: 'booleana', requires: ['bool-not'], at: [3, 6.5],
    brief: 'A saída é 0 apenas onde A e B são ambos 1 — a negação do E.',
    hints: [
      'A negação de de E',
    ],
    inputs: ['A', 'B'], allowed: ['∧', '∨', '~'], mode: 'exact', solution: '~A∧B',
    cases: [
      { A: [0, 0, 1, 1], B: [0, 1, 0, 1] }, { A: [1, 1, 1], B: [1, 1, 1] },
      { A: [0, 0, 0], B: [1, 0, 1] }, { A: [1, 0, 1, 1, 0], B: [1, 1, 0, 1, 0] },
    ],
  },
  {
    id: 'bool-demorgan', title: 'De Morgan', group: 'booleana', requires: ['bool-not'], at: [3, 7.6],
    brief: 'Produza A OU B usando apenas ∧ e ~.',
    hints: [
      'Lei de De Morgan: A ou B = não(não A e não B).',
    ],
    inputs: ['A', 'B'], allowed: ['∧', '~'], mode: 'exact', solution: '~(~A)∧~B',
    cases: [
      { A: [0, 0, 1, 1], B: [0, 1, 0, 1] }, { A: [0, 0, 0], B: [0, 0, 0] },
      { A: [1, 0, 1], B: [0, 0, 1] }, { A: [1, 0, 0, 1, 0], B: [0, 0, 1, 1, 0] },
    ],
  },
  {
    id: 'bool-xor', title: 'OU exclusivo (XOR)', group: 'booleana', requires: ['bool-nand', 'bool-nor'], at: [4, 6],
    brief: 'A saída é 1 onde A e B são diferentes. Monte com ∧, ∨ e ~.',
    hints: [
      'E pode ser usado como uma máscara ou um filtro: { 0 1 0 1 } ∨ { 1 1 1 1 } -> { 0 1 0 1 }',
      'XOR = (A ou B) e não (A e B).',
    ],
    inputs: ['A', 'B'], allowed: ['∧', '∨', '~'], mode: 'exact', solution: '(A∨B)∧~A∧B',
    cases: [
      { A: [0, 0, 1, 1], B: [0, 1, 0, 1] }, { A: [1, 1, 1, 1], B: [1, 1, 1, 1] },
      { A: [1, 0, 1], B: [0, 0, 1] }, { A: [0, 1, 0, 1, 1], B: [1, 1, 0, 0, 1] },
    ],
  },
  {
    id: 'bool-xnor', title: 'Equivalência (XNOR)', group: 'booleana', requires: ['bool-xor'], at: [5, 5.3],
    brief: 'A saída é 1 onde A e B são iguais.',
    hints: [
      'Entre valores booleanos, = é a equivalência (XNOR) e ≠ é o XOR.',
    ],
    inputs: ['A', 'B'], allowed: ['∧', '∨', '~', '=', '≠'], mode: 'exact', solution: 'A=B',
    cases: [
      { A: [0, 0, 1, 1], B: [0, 1, 0, 1] }, { A: [1, 0, 1], B: [1, 0, 1] },
      { A: [1, 1, 0], B: [0, 0, 1] }, { A: [0, 1, 1, 0, 0], B: [1, 1, 0, 0, 1] },
    ],
  },
  {
    id: 'bool-imp', title: 'Implicação', group: 'booleana', requires: ['bool-xor'], at: [5, 6.7],
    brief: 'Produza A → B: a saída é 0 somente quando A é 1 e B é 0.',
    hints: [
      'A → B equivale a (~A) ∨ B. Mas, com booleanos, a comparação ≤ já faz exatamente isso.',
    ],
    inputs: ['A', 'B'], allowed: ['∧', '∨', '~', '=', '≠', '≤'], mode: 'exact', solution: 'A≤B',
    cases: [
      { A: [0, 0, 1, 1], B: [0, 1, 0, 1] }, { A: [1, 1, 1], B: [1, 1, 1] },
      { A: [0, 0, 0], B: [0, 0, 0] }, { A: [1, 0, 1, 0, 1], B: [0, 0, 1, 1, 0] },
    ],
  },
  {
    id: 'bool-meio-somador', title: 'Meio somador', group: 'booleana', requires: ['bool-xnor', 'bool-imp'], at: [6, 6],
    brief: 'Some dois bits A e B. A saída tem dois bits: primeiro a soma, depois o vai-um.',
    hints: [
      'Soma = A ≠ B (XOR) e vai-um = A ∧ B. Una os dois com `,` e cuide dos parênteses.',
    ],
    inputs: ['A', 'B'],
    allowed: ['∧', '∨', '~', '≠', ','],
    mode: 'exact', solution: '(A≠B),A∧B',
    cases: [{ A: [0], B: [0] }, { A: [0], B: [1] }, { A: [1], B: [0] }, { A: [1], B: [1] }],
  },
  {
    id: 'bool-somador', title: 'Somador completo', group: 'booleana', requires: ['bool-meio-somador'], at: [7, 6],
    brief: 'Some três bits A, B e C (C é o vai-um que chega). Saída: soma e vai-um, nessa ordem.',
    hints: [
      'Soma = (A≠B)≠C. Vai-um = (A∧B) ∨ (C ∧ (A≠B)). Junte os dois com `,`.',
    ],
    inputs: ['A', 'B', 'C'],
    allowed: ['∧', '∨', '~', '≠', ','],
    mode: 'exact',
    solution: '((A≠B)≠C),(A∧B)∨C∧A≠B',
    cases: [
      { A: [0], B: [0], C: [0] }, { A: [1], B: [0], C: [1] }, { A: [1], B: [1], C: [0] },
      { A: [0], B: [1], C: [1] }, { A: [1], B: [1], C: [1] },
    ],
  },

  /* ───────── Aritmética de vetores ───────── */
  {
    id: 'ar-soma', title: 'Soma de vetores', group: 'aritmetica', requires: [], at: [1, 10],
    brief: 'Produza A + B somando posição por posição. Um escalar se estende ao outro vetor.',
    hints: [
      'O + de APL já opera em vetores inteiros: A + B. O ¯ marca números negativos (ex.: ¯3).',
    ],
    inputs: ['A', 'B'],
    allowed: ['+'],
    mode: 'exact', solution: 'A+B',
    cases: [
      { A: [1, 2, 3], B: [10, 20, 30] }, { A: [5], B: [1, 2, 3] },
      { A: [-1, -2], B: [1, 2] }, { A: [0, 0], B: [0, 0] },
    ],
  },
  {
    id: 'ar-produto', title: 'Produto de vetores', group: 'aritmetica', requires: ['ar-soma'], at: [2, 9.5],
    brief: 'Produza A × B, posição por posição.',
    hints: [
      '× entre dois vetores multiplica elemento a elemento.',
    ],
    inputs: ['A', 'B'],
    allowed: ['+', '×'],
    mode: 'exact', solution: 'A×B',
    cases: [
      { A: [1, 2, 3], B: [4, 5, 6] }, { A: [2], B: [3, 4, 5] },
      { A: [-1, 2], B: [3, -4] }, { A: [7, 0, 9], B: [0, 5, 0] },
    ],
  },
  {
    id: 'ar-escalar', title: 'Produto escalar', group: 'aritmetica', requires: ['ar-produto'], at: [3, 9.5],
    brief: 'Calcule o produto escalar de A e B: multiplique posição por posição e some tudo.',
    hints: [
      'Multiplique com × e depois reduza com +/: +/A×B.',
    ],
    inputs: ['A', 'B'],
    allowed: ['+', '×', '/'],
    mode: 'exact', solution: '+/A×B',
    cases: [
      { A: [1, 2, 3], B: [4, 5, 6] }, { A: [1, 0], B: [0, 1] },
      { A: [2, 2, 2], B: [1, 1, 1] }, { A: [-1, 3], B: [4, 2] },
    ],
  },
  {
    id: 'ar-distancia', title: 'Distância', group: 'aritmetica', requires: ['ar-soma'], at: [2, 10.5],
    brief: 'Produza a distância entre A e B em cada posição (sempre não negativa).',
    hints: [
      '| é o valor absoluto. Subtraia e aplique |: |A-B. Lembre que a subtração acontece primeiro.',
    ],
    inputs: ['A', 'B'],
    allowed: ['+', '-', '×', '|'],
    mode: 'exact', solution: '|A-B',
    cases: [
      { A: [1, 5, 9], B: [4, 5, 2] }, { A: [0, 0], B: [3, -3] },
      { A: [-4, 4], B: [4, -4] }, { A: [10], B: [1, 2, 3] },
    ],
  },
  {
    id: 'ar-limite', title: 'Limitar entre 0 e 10', group: 'aritmetica', requires: ['ar-distancia'], at: [3, 10.5],
    brief: 'Force cada elemento de A a ficar entre 0 e 10: menores viram 0 e maiores viram 10.',
    hints: [
      '⌈ é o máximo e ⌊ é o mínimo. Primeiro limite por cima (10⌊A) e depois por baixo (0⌈ …).',
    ],
    inputs: ['A'],
    allowed: ['+', '-', '⌈', '⌊'],
    mode: 'exact', solution: '0⌈10⌊A',
    cases: [{ A: [-5, 3, 12, 10] }, { A: [0, 1, 2] }, { A: [99, 100] }, { A: [-1, -2, -3] }],
  },
  {
    id: 'ar-media', title: 'Média', group: 'aritmetica', requires: ['ar-escalar'], at: [4, 9.5],
    brief: 'Calcule a média aritmética dos elementos de A.',
    hints: [
      'Média = soma ÷ quantidade: (+/A)÷≢A. O parêntese isola a soma.',
    ],
    inputs: ['A'],
    allowed: ['+', '/', '÷', '≢'],
    mode: 'exact', solution: '(+/A)÷≢A',
    cases: [{ A: [2, 4, 6] }, { A: [10, 20] }, { A: [5] }, { A: [1, 2, 3, 4] }],
  },
  {
    id: 'ar-amplitude', title: 'Amplitude', group: 'aritmetica', requires: ['ar-limite'], at: [4, 10.5],
    brief: 'Calcule a amplitude de A: o maior elemento menos o menor.',
    hints: [
      '⌈/ reduz pelo máximo e ⌊/ reduz pelo mínimo. Subtraia um do outro: (⌈/A)-⌊/A.',
    ],
    inputs: ['A'],
    allowed: ['⌈', '⌊', '/', '-'],
    mode: 'exact', solution: '(⌈/A)-⌊/A',
    cases: [{ A: [3, 9, 1, 5] }, { A: [4] }, { A: [-2, 2] }, { A: [10, 10, 10] }],
  },
  {
    id: 'ar-positivos', title: 'Só os positivos', group: 'aritmetica', requires: ['ar-media', 'ar-amplitude'], at: [5, 10],
    brief: 'Produza apenas os elementos de A que são maiores que zero, na mesma ordem.',
    hints: [
      'Crie uma máscara com (A>0) e use / para comprimir: máscara/A mantém onde há 1.',
    ],
    inputs: ['A'],
    allowed: ['>', '<', '=', '≥', '≤', '≠', '/'],
    mode: 'exact', solution: '(A>0)/A',
    cases: [{ A: [3, -1, 0, 5, -4] }, { A: [-1, -2] }, { A: [1, 2] }, { A: [0] }],
  },
  {
    id: 'ar-pares', title: 'Só os pares', group: 'aritmetica', requires: ['ar-positivos'], at: [6, 10],
    brief: 'Produza apenas os elementos pares de A, na mesma ordem (o zero é par).',
    hints: [
      'Aqui ∨ é o MDC. O MDC de um número com 2 é 2 só quando ele é par. Monte a máscara e comprima.',
    ],
    inputs: ['A'],
    allowed: ['∨', '=', '≠', '/', '>', '<'],
    mode: 'exact', solution: '(2=A∨2)/A',
    cases: [{ A: [1, 2, 3, 4, 5, 6] }, { A: [7, 9] }, { A: [10, 0, 15] }, { A: [8, 16, 24] }],
  },
  {
    id: 'ar-mdc', title: 'MDC de uma lista', group: 'aritmetica', requires: ['ar-pares'], at: [7, 9.5],
    brief: 'Calcule o máximo divisor comum de todos os elementos de A.',
    hints: [
      'Reduza com o MDC: ∨/A.',
    ],
    inputs: ['A'],
    allowed: ['∨', '∧', '/'],
    mode: 'exact', solution: '∨/A',
    cases: [{ A: [12, 18, 24] }, { A: [7, 5] }, { A: [100] }, { A: [8, 12, 20, 28] }],
  },
  {
    id: 'ar-mmc', title: 'MMC de uma lista', group: 'aritmetica', requires: ['ar-pares'], at: [7, 10.5],
    brief: 'Calcule o mínimo múltiplo comum de todos os elementos de A.',
    hints: [
      'Reduza com o MMC: ∧/A.',
    ],
    inputs: ['A'],
    allowed: ['∨', '∧', '/'],
    mode: 'exact', solution: '∧/A',
    cases: [{ A: [2, 3, 4] }, { A: [5, 10] }, { A: [7] }, { A: [4, 6, 8] }],
  },

  /* ───────── Teoria dos conjuntos: diferença simétrica (△) ───────── */
  {
    id: 'c-delta', title: 'Diferença simétrica (△)',
    group: 'conjuntos', requires: ['c-demorgan'], at: [9, 0],
    brief: 'Produza os elementos que estão em A ou em B, mas não nos dois — agora com o operador △.',
    hints: [
      '△ já é a diferença simétrica: devolve o que sobra de cada lado depois de tirar o que é comum.',
      'Use (A △ B).',
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪', '~', '△'],
    mode: 'set', solution: 'A△B',
    cases: [
      { A: [1, 2, 3, 4], B: [3, 4, 5, 6] }, { A: [1, 2], B: [1, 2] },
      { A: [], B: [4, 5] }, { A: [10, 20, 30], B: [20, 40] },
    ],
  },
  {
    id: 'c-delta3', title: 'Em número ímpar de conjuntos',
    group: 'conjuntos', requires: ['c-delta'], at: [10, 0],
    brief: 'Produza os elementos que aparecem em um número ímpar dos conjuntos A, B e C (em exatamente um ou nos três).',
    hints: [
      '△ é associativa: um elemento sobrevive a cada △ em que aparece um número ímpar de vezes.',
      'Encadeie dois △: (A △ B △ C).',
    ],
    inputs: ['A', 'B', 'C'],
    allowed: ['∩', '∪', '~', '△'],
    mode: 'set', solution: 'A△B△C',
    cases: [
      { A: [1, 2, 3, 4], B: [2, 3, 5], C: [3, 4, 6] }, { A: [1, 2], B: [1, 2], C: [1, 2] },
      { A: [1], B: [2], C: [3] }, { A: [], B: [5, 6], C: [6] },
    ],
  },
  {
    id: 'c-delta-inv', title: 'Desfazer △',
    group: 'conjuntos', requires: ['c-incl-excl', 'c-delta'], at: [9, 1],
    brief: 'D é a diferença simétrica de A e B (D = A △ B). Dados D e B, recupere A.',
    hints: [
      'Aplicar △ com o mesmo conjunto duas vezes desfaz a operação: (A △ B) △ B = A.',
      'Use (D △ B).',
    ],
    inputs: ['D', 'B'],
    allowed: ['∩', '∪', '~', '△'],
    mode: 'set', solution: 'D△B',
    cases: [
      { D: [1, 2, 4, 5], B: [3, 4, 5] }, { D: [5, 6], B: [] },
      { D: [], B: [1, 2, 3] }, { D: [7], B: [7] },
    ],
  },

  /* ───────── Relações entre conjuntos ───────── */
  {
    id: 'r-sub', title: 'Operador ⊆',
    group: 'relacoes', requires: ['c-igualdade'], at: [8, 3.1],
    brief: 'Produza 1 se todo elemento de A está em B (A ⊆ B), senão 0 — agora com um operador próprio.',
    hints: [
      '⊆ faz a pergunta inteira de uma vez e devolve um único 0 ou 1. O conjunto vazio está contido em qualquer outro.',
      'Use (A ⊆ B).',
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪', '~', '∊', '⊆'],
    mode: 'exact', solution: 'A⊆B',
    cases: [
      { A: [2, 4], B: [1, 2, 3, 4] }, { A: [2, 5], B: [1, 2, 3, 4] },
      { A: [], B: [1] }, { A: [1, 2, 3], B: [3, 2, 1] }, { A: [1], B: [] },
    ],
  },
  {
    id: 'r-proper', title: 'Subconjunto próprio',
    group: 'relacoes', requires: ['r-sub'], at: [9, 2.6],
    brief: 'Produza 1 se A está contido em B e B tem pelo menos um elemento que não está em A (A ⊂ B), senão 0.',
    hints: [
      '⊂ é o subconjunto estrito: dois conjuntos iguais dão 0.',
      'Use (A ⊂ B).',
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪', '~', '∊', '⊆', '⊂'],
    mode: 'exact', solution: 'A⊂B',
    cases: [
      { A: [1, 2], B: [1, 2, 3] }, { A: [1, 2], B: [2, 1] },
      { A: [], B: [1] }, { A: [], B: [] }, { A: [3], B: [1, 2] },
    ],
  },
  {
    id: 'r-super', title: 'Superconjunto',
    group: 'relacoes', requires: ['r-sub'], at: [9, 3.6],
    brief: 'Produza 1 se A contém todos os elementos de B (A ⊇ B), senão 0.',
    hints: [
      '⊇ é o ⊆ lido ao contrário: o conjunto da esquerda é o maior.',
      'Use (A ⊇ B).',
    ],
    inputs: ['A', 'B'],
    allowed: ['∩', '∪', '~', '∊', '⊆', '⊇'],
    mode: 'exact', solution: 'A⊇B',
    cases: [
      { A: [1, 2, 3, 4], B: [2, 4] }, { A: [1, 2], B: [2, 5] },
      { A: [1], B: [] }, { A: [], B: [1] }, { A: [3, 1], B: [1, 3] },
    ],
  },
  {
    id: 'r-eq-sub', title: 'Igualdade por inclusão',
    group: 'relacoes', requires: ['r-proper', 'r-super'], at: [10, 3.1],
    brief: 'Dois conjuntos são iguais quando cada um está contido no outro. Produza 1 se A e B têm os mesmos elementos (ignorando ordem e repetições), senão 0.',
    hints: [
      'Verifique A ⊆ B e também B ⊆ A, e combine os dois resultados com ∧.',
      'A expressão é lida da direita para a esquerda: use ((A ⊆ B) ∧ B ⊆ A).',
    ],
    inputs: ['A', 'B'],
    allowed: ['⊆', '⊇', '∧', '~'],
    mode: 'exact', solution: '(A⊆B)∧B⊆A',
    cases: [
      { A: [1, 2, 3], B: [3, 2, 1] }, { A: [1, 1, 2], B: [2, 1] },
      { A: [1, 2], B: [1, 2, 3] }, { A: [], B: [] }, { A: [4], B: [5] },
    ],
  },
  {
    id: 'r-cadeia', title: 'Cadeia de inclusões',
    group: 'relacoes', requires: ['r-eq-sub'], at: [11, 3.1],
    brief: 'Produza 1 se A ⊂ B e também B ⊂ C (uma cadeia estrita de inclusões), senão 0.',
    hints: [
      'Faça duas comparações com ⊂ e combine-as com ∧.',
      'Use ((A ⊂ B) ∧ B ⊂ C).',
    ],
    inputs: ['A', 'B', 'C'],
    allowed: ['⊂', '⊆', '∧'],
    mode: 'exact', solution: '(A⊂B)∧B⊂C',
    cases: [
      { A: [1], B: [1, 2], C: [1, 2, 3] }, { A: [1], B: [1], C: [1, 2] },
      { A: [1], B: [1, 2], C: [2, 1] }, { A: [], B: [1], C: [1, 2] }, { A: [5], B: [1, 2], C: [1, 2, 5] },
    ],
  },

  /* ───────── Quantificadores ───────── */
  {
    id: 'q-todos', title: 'Para todo (∀)',
    group: 'quantificadores', requires: ['ar-positivos'], at: [6, 13],
    brief: 'Produza 1 se todos os elementos de A são positivos, senão 0. Um vetor vazio satisfaz "para todo" (verdade por vacuidade).',
    hints: [
      '∀ recebe um vetor de 0/1 e devolve 1 somente se todos os valores forem diferentes de 0.',
      'Compare primeiro e quantifique depois: ∀A>0.',
    ],
    inputs: ['A'],
    allowed: ['>', '<', '=', '≥', '≤', '≠', '∀'],
    mode: 'exact', solution: '∀A>0',
    cases: [{ A: [1, 2, 3] }, { A: [3, -1, 2] }, { A: [] }, { A: [0, 5] }],
  },
  {
    id: 'q-existe', title: 'Existe (∃)',
    group: 'quantificadores', requires: ['q-todos'], at: [7, 12],
    brief: 'Produza 1 se existe pelo menos um elemento negativo em A, senão 0. Num vetor vazio nada existe, então o resultado é 0.',
    hints: [
      '∃ devolve 1 se algum valor for diferente de 0.',
      'Use ∃A<0.',
    ],
    inputs: ['A'],
    allowed: ['>', '<', '=', '≥', '≤', '≠', '∀', '∃'],
    mode: 'exact', solution: '∃A<0',
    cases: [{ A: [3, -1, 2] }, { A: [1, 2] }, { A: [] }, { A: [-5] }],
  },
  {
    id: 'q-nao', title: 'Não existe (∄)',
    group: 'quantificadores', requires: ['q-todos'], at: [7, 14],
    brief: 'Produza 1 se nenhum elemento de A é maior que 100, senão 0.',
    hints: [
      '∄ é o oposto de ∃: devolve 1 quando nenhum valor é diferente de 0.',
      'Use ∄A>100.',
    ],
    inputs: ['A'],
    allowed: ['>', '<', '=', '≥', '≤', '≠', '∀', '∃', '∄'],
    mode: 'exact', solution: '∄A>100',
    cases: [{ A: [1, 50, 100] }, { A: [101] }, { A: [] }, { A: [5, 200, 7] }],
  },
  {
    id: 'q-dual', title: 'Dualidade ∀ / ∃',
    group: 'quantificadores', requires: ['q-existe', 'q-nao'], at: [8, 13],
    brief: 'Produza 1 se pelo menos um elemento de A não é positivo (é ≤ 0), usando apenas ∀ e ~ — sem ∃ nem ∄.',
    hints: [
      '"Nem todos são positivos" quer dizer o mesmo que "algum não é positivo".',
      'Negue o ∀: ~∀A>0.',
    ],
    inputs: ['A'],
    allowed: ['>', '<', '=', '≥', '≤', '≠', '∀', '~'],
    mode: 'exact', solution: '~∀A>0',
    cases: [{ A: [1, 2, 3] }, { A: [1, 0, 3] }, { A: [] }, { A: [-1] }],
  },
  {
    id: 'q-pares', title: 'Todos pares',
    group: 'quantificadores', requires: ['q-existe'], at: [8, 12],
    brief: 'Produza 1 se todos os elementos de A são pares (o zero é par; um vetor vazio conta como verdadeiro).',
    hints: [
      'Aqui ∨ é o MDC, e o MDC de um número com 2 é 2 somente quando ele é par.',
      'Monte a máscara (2=A∨2) e aplique ∀.',
    ],
    inputs: ['A'],
    allowed: ['∨', '=', '≠', '>', '<', '∀', '∃', '∄'],
    mode: 'exact', solution: '∀2=A∨2',
    cases: [{ A: [2, 4, 6] }, { A: [2, 3] }, { A: [] }, { A: [0, 8] }, { A: [7] }],
  },
  {
    id: 'q-iguais', title: 'Todos iguais',
    group: 'quantificadores', requires: ['q-pares'], at: [9, 12],
    brief: 'Produza 1 se todos os elementos de A são iguais entre si. A sempre terá pelo menos um elemento.',
    hints: [
      'Se todos são iguais, todos são iguais ao maior deles.',
      'Compare A com o máximo e quantifique: ∀A=⌈/A.',
    ],
    inputs: ['A'],
    allowed: ['⌈', '⌊', '/', '=', '≠', '∀', '∃', '∄'],
    mode: 'exact', solution: '∀A=⌈/A',
    cases: [{ A: [4, 4, 4] }, { A: [1, 2, 1] }, { A: [7] }, { A: [3, 3, 4] }],
  },
  {
    id: 'q-um', title: 'Exatamente um (∃!)',
    group: 'quantificadores', requires: ['q-nao'], at: [8, 14],
    brief: 'Produza 1 se exatamente um elemento de A é positivo, senão 0.',
    hints: [
      '"Existe um único" é mais forte que ∃: não basta haver algum, tem de haver só um.',
      'Conte os positivos e compare com 1: 1=+/A>0.',
    ],
    inputs: ['A'],
    allowed: ['>', '<', '=', '+', '/', '≢', '∀', '∃', '∄'],
    mode: 'exact', solution: '1=+/A>0',
    cases: [{ A: [0, 5, -1] }, { A: [3, 4] }, { A: [] }, { A: [-2, -3] }, { A: [9] }],
  },
  {
    id: 'q-pertencem', title: 'Todos de B estão em A',
    group: 'quantificadores', requires: ['q-dual'], at: [9, 13],
    brief: 'Produza 1 se todo elemento de B pertence a A, usando um quantificador.',
    hints: [
      '∊ marca com 1 cada elemento de B que está em A.',
      'Use ∀B∊A.',
    ],
    inputs: ['A', 'B'],
    allowed: ['∊', '∀', '∃', '∄', '~'],
    mode: 'exact', solution: '∀B∊A',
    cases: [
      { A: [1, 2, 3, 4], B: [2, 4] }, { A: [1, 2], B: [2, 5] },
      { A: [1], B: [] }, { A: [], B: [1] },
    ],
  },
  {
    id: 'q-algum', title: 'Algum em comum',
    group: 'quantificadores', requires: ['q-pertencem'], at: [10, 12],
    brief: 'Produza 1 se A e B têm pelo menos um elemento em comum, senão 0.',
    hints: [
      'Marque com ∊ quais elementos de A estão em B e pergunte se existe algum 1.',
      'Use ∃A∊B.',
    ],
    inputs: ['A', 'B'],
    allowed: ['∊', '∀', '∃', '∄', '~'],
    mode: 'exact', solution: '∃A∊B',
    cases: [
      { A: [1, 2], B: [2, 3] }, { A: [1], B: [2] },
      { A: [], B: [1] }, { A: [5, 5], B: [5] },
    ],
  },
  {
    id: 'q-nenhum', title: 'Nenhum em comum',
    group: 'quantificadores', requires: ['q-pertencem'], at: [10, 14],
    brief: 'Produza 1 se A e B não têm nenhum elemento em comum (são disjuntos), senão 0.',
    hints: [
      'É o oposto de "algum em comum".',
      'Use ∄A∊B.',
    ],
    inputs: ['A', 'B'],
    allowed: ['∊', '∀', '∃', '∄', '~'],
    mode: 'exact', solution: '∄A∊B',
    cases: [
      { A: [1, 2], B: [3, 4] }, { A: [1, 2], B: [2, 3] },
      { A: [], B: [] }, { A: [5], B: [5] },
    ],
  },
  {
    id: 'q-maior', title: 'Sempre há um maior',
    group: 'quantificadores', requires: ['q-algum', 'q-nenhum'], at: [11, 13],
    brief: 'Produza 1 se, para todo a em A, existe algum b em B com b > a. B nunca é vazio.',
    hints: [
      'Existe um b maior que a se, e somente se, o maior elemento de B é maior que a.',
      'Compare A com o máximo de B e quantifique: ∀A<⌈/B.',
    ],
    inputs: ['A', 'B'],
    allowed: ['<', '>', '⌈', '⌊', '/', '∀', '∃', '∄', '∊', '~'],
    mode: 'exact', solution: '∀A<⌈/B',
    cases: [
      { A: [1, 2], B: [3] }, { A: [5], B: [1, 9] },
      { A: [5, 9], B: [9, 2] }, { A: [], B: [1] }, { A: [0, -1], B: [-1, -5] },
    ],
  },
];

/** A saída esperada de cada caso é calculada pela solução de referência. */
export const LEVELS: Level[] = RAW.map((l) => {
  const ast = parse(l.solution);
  return {
    ...l,
    cases: l.cases.map((inputs) => {
      const r = evaluate(ast, inputs);
      if (!r.result) throw new Error(`Solução de referência inválida em "${l.id}"`);
      return { inputs, expected: r.result };
    }),
  };
});