import { AplError, GLYPHS, Val, evaluate, parse } from './apl';
import { Level } from './levels';

/**
 * Nível sandbox: todos os operadores liberados; o usuário define as entradas
 * (nomes) e os casos de teste (valor de cada entrada + saída esperada).
 * Os valores são digitados como expressões APL constantes: `1 2 3`, `⍳5`, `¯4 0`, `⍬`.
 */

export const SANDBOX_ID = 'sandbox';

export interface SbCase {
  /** texto APL de cada entrada, por nome */
  values: Record<string, string>;
  /** texto APL da saída esperada; vazio = sem verificação */
  expected: string;
}

export interface SbData {
  inputs: string[];
  cases: SbCase[];
  mode: 'set' | 'exact';
}

export const defaultSandbox = (): SbData => ({
  inputs: ['A', 'B'],
  cases: [{ values: { A: '1 2 3 4 5', B: '2 4 5 6' }, expected: '2 4 5' }],
  mode: 'set',
});

export const ALL_GLYPHS = new Set(GLYPHS.map((g) => g.glyph));

export const validName = (s: string) => /^[A-Za-z_]\w*$/.test(s);

export interface ConstResult { val?: Val; error?: string }

/** Avalia um texto APL sem variáveis (entradas e saída esperada do sandbox). */
export function evalConst(text: string): ConstResult {
  if (!text.trim()) return { error: 'Valor vazio (use ⍬ para o vetor vazio).' };
  try {
    const r = evaluate(parse(text, ALL_GLYPHS), {});
    return r.result ? { val: r.result } : { error: r.error?.message ?? 'Expressão inválida.' };
  } catch (e) {
    if (e instanceof AplError) return { error: e.message };
    throw e;
  }
}

/** Valida/normaliza dados vindos do localStorage. */
export function sanitizeSandbox(raw: unknown): SbData {
  const d = defaultSandbox();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<SbData>;
  const inputs = Array.isArray(r.inputs)
    ? [...new Set(r.inputs.filter((n): n is string => typeof n === 'string' && validName(n)))]
    : d.inputs;
  const cases = (Array.isArray(r.cases) ? r.cases : []).map((c) => {
    const values: Record<string, string> = {};
    for (const n of inputs) values[n] = typeof c?.values?.[n] === 'string' ? c.values[n] : '⍬';
    return { values, expected: typeof c?.expected === 'string' ? c.expected : '' };
  });
  return {
    inputs,
    cases: cases.length ? cases : d.cases.map((c) => ({ ...c, values: Object.fromEntries(inputs.map((n) => [n, '⍬'])) })),
    mode: r.mode === 'exact' ? 'exact' : 'set',
  };
}

export interface SandboxLevel extends Level {
  /** problema na definição do caso (entrada inválida, saída esperada inválida) */
  issues: (string | null)[];
  hasExpected: boolean[];
}

/** Converte a definição do sandbox em um Level utilizável pelo restante do app. */
export function buildSandboxLevel(sb: SbData): SandboxLevel {
  const issues: (string | null)[] = [];
  const hasExpected: boolean[] = [];
  const cases = sb.cases.map((c) => {
    const inputs: Record<string, Val> = {};
    let issue: string | null = null;
    for (const n of sb.inputs) {
      const r = evalConst(c.values[n] ?? '');
      if (r.val) inputs[n] = r.val;
      else { inputs[n] = []; issue ??= `Entrada ${n}: ${r.error}`; }
    }
    let expected: Val = [];
    const has = !!c.expected.trim();
    if (has) {
      const r = evalConst(c.expected);
      if (r.val) expected = r.val;
      else issue ??= `Saída esperada: ${r.error}`;
    }
    issues.push(issue);
    hasExpected.push(has);
    return { inputs, expected };
  });
  return {
    id: SANDBOX_ID,
    title: 'Sandbox',
    brief: 'Modo livre: todos os operadores liberados. Defina suas entradas e seus casos de teste.',
    hints: [
      'Cada valor é uma expressão APL: 1 2 3, ⍳5, ¯4 0 ou ⍬. Deixe a saída esperada em branco para só ver o resultado, sem verificar.',
    ],
    inputs: sb.inputs,
    allowed: [...ALL_GLYPHS],
    mode: sb.mode,
    solution: '',
    cases,
    group: '',
    requires: [],
    at: [0, 0],
    issues,
    hasExpected,
  };
}
