import { useMemo, useState } from 'react';
import { AplNode, EvalResult, Val, describe, fmtApl } from './apl';

/**
 * Visualização somente leitura da expressão como circuito.
 * Entradas fixas na coluna da esquerda (um único nó por entrada, ligado a todos os usos),
 * portas no meio e o terminal OUT fixo na direita.
 */

const COL = 160; // distância horizontal entre colunas
const ROW = 92; // distância vertical mínima entre nós de uma mesma coluna
const PAD = 28;
const W = 92; // largura dos nós

/** Nó posicionado: entrada (name), porta/literal (n) ou terminal de saída. */
interface LNode { id: string; n?: AplNode; name?: string; x: number; y: number; h: number }
interface Wire { from: LNode; to: LNode; slot: number; key: string }

const heightOf = (n: AplNode) => (n.kind === 'dyad' ? 60 : n.kind === 'monad' ? 52 : 36);
const clip = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + '…' : s);

/** Coluna de uma porta: 1 + a maior coluna das fontes (entradas e literais não contam). */
const gateCol = (n: AplNode): number =>
  n.kind === 'monad' ? 1 + gateCol(n.arg)
  : n.kind === 'dyad' ? 1 + Math.max(gateCol(n.left), gateCol(n.right))
  : 0;

function refsOf(n: AplNode, out: string[] = []): string[] {
  if (n.kind === 'var') out.push(n.name);
  else if (n.kind === 'monad') refsOf(n.arg, out);
  else if (n.kind === 'dyad') { refsOf(n.left, out); refsOf(n.right, out); }
  return out;
}

/** Empurra nós de uma coluna para baixo até respeitarem ROW, mantendo o conjunto centrado no desejado. */
function spread(col: { n: LNode; want: number }[]) {
  col.sort((a, b) => a.want - b.want);
  let prev = -Infinity;
  col.forEach((c) => { c.n.y = Math.max(c.want, prev + ROW); prev = c.n.y; });
  const shift = col.reduce((t, c) => t + c.want - c.n.y, 0) / col.length;
  col.forEach((c) => { c.n.y += shift; });
}

function build(root: AplNode, inputNames: string[]) {
  // entradas: uma por nome declarado (+ nomes usados mas inexistentes, para mostrar o erro)
  const names = [...new Set([...inputNames, ...refsOf(root)])];
  const inputs = new Map<string, LNode>(
    names.map((name, i) => [name, { id: `in:${name}`, name, x: 0, y: i * ROW, h: 36 }]),
  );

  const gates: { n: AplNode; col: number; ln: LNode }[] = [];
  const lits: { n: AplNode; col: number; ln: LNode; parent: LNode; side: number }[] = [];
  const byAst = new Map<string, LNode>();

  const walk = (n: AplNode, parent?: LNode, side = 0) => {
    if (n.kind === 'var') return;
    if (n.kind === 'num') {
      const ln: LNode = { id: n.id, n, x: 0, y: 0, h: heightOf(n) };
      byAst.set(n.id, ln);
      if (parent) lits.push({ n, col: Math.max(0, Math.round(parent.x / COL) - 1), ln, parent, side });
      else lits.push({ n, col: 0, ln, parent: ln, side: 0 });
      return;
    }
    const col = gateCol(n);
    const ln: LNode = { id: n.id, n, x: col * COL, y: 0, h: heightOf(n) };
    byAst.set(n.id, ln);
    gates.push({ n, col, ln });
    if (n.kind === 'monad') walk(n.arg, ln, 0);
    else { walk(n.left, ln, -1); walk(n.right, ln, 1); }
  };
  const rootCol = gateCol(root);
  walk(root);

  const source = (n: AplNode): LNode => (n.kind === 'var' ? inputs.get(n.name)! : byAst.get(n.id)!);

  // 1) portas, coluna a coluna: y desejado = média das fontes que já estão posicionadas
  const midIn = ((names.length - 1) * ROW) / 2;
  for (let c = 1; c <= rootCol; c++) {
    spread(gates.filter((g) => g.col === c).map(({ n, ln }) => {
      const kids = n.kind === 'monad' ? [n.arg] : n.kind === 'dyad' ? [n.left, n.right] : [];
      const ys = kids.filter((k) => k.kind !== 'num').map((k) => source(k).y);
      return { n: ln, want: ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : midIn };
    }));
  }

  // 2) literais: ao lado da porta que os usa; na coluna das entradas ficam abaixo delas
  const below = names.length;
  let k0 = 0;
  const litCols = new Map<number, { n: LNode; want: number }[]>();
  lits.forEach(({ col, ln, parent, side }) => {
    ln.x = col * COL;
    if (col === 0) { ln.y = (below + k0++) * ROW; return; }
    const arr = litCols.get(col) ?? [];
    arr.push({ n: ln, want: parent.y + side * 40 });
    litCols.set(col, arr);
  });
  litCols.forEach((items, col) => {
    const others = gates.filter((g) => g.col === col).map((g) => ({ n: g.ln, want: g.ln.y }));
    spread([...others, ...items]);
  });

  // fiação
  const wires: Wire[] = [];
  gates.forEach(({ n, ln }) => {
    const kids = n.kind === 'monad' ? [n.arg] : n.kind === 'dyad' ? [n.left, n.right] : [];
    kids.forEach((k, i) => wires.push({
      from: source(k), to: ln, slot: kids.length === 1 ? 0 : i === 0 ? -1 : 1, key: `${source(k).id}>${n.id}:${i}`,
    }));
  });

  const rootSrc = source(root);
  const out: LNode = { id: 'OUT', x: (rootCol + 1) * COL, y: rootSrc.y, h: 44 };

  // normaliza para que o topo fique em y = 0
  const all = [...inputs.values(), ...gates.map((g) => g.ln), ...lits.map((l) => l.ln), out];
  const top = Math.min(...all.map((n) => n.y - n.h / 2));
  all.forEach((n) => { n.y -= top; });
  const bottom = Math.max(...all.map((n) => n.y + n.h / 2 + 22)); // 22 = rótulo do valor abaixo do nó

  return {
    inputs: [...inputs.values()], gates: gates.map((g) => g.ln), lits: lits.map((l) => l.ln),
    wires, out, rootSrc, width: out.x + W, height: bottom,
  };
}

interface Props {
  ast: AplNode | null;
  ev: EvalResult | null;
  /** nomes das entradas do nível (sempre desenhadas, na ordem) e seus valores no caso selecionado */
  inputNames: string[];
  inputValues: Record<string, Val>;
  /** a expressão atual é inválida: mostramos a última árvore válida esmaecida */
  stale: boolean;
  outcome: 'ok' | 'bad' | 'none';
  placeholder: string;
}

export function Circuit({ ast, ev, inputNames, inputValues, stale, outcome, placeholder }: Props) {
  const [hover, setHover] = useState<string | null>(null);
  const g = useMemo(() => (ast ? build(ast, inputNames) : null), [ast, inputNames]);

  if (!ast || !g) {
    return (
      <div className="circuit empty">
        <p>{placeholder}</p>
      </div>
    );
  }

  const value = (id: string): Val | undefined => ev?.values.get(id);
  const errId = ev?.error?.id;
  const missing = (name: string) => !inputNames.includes(name);

  /** estado do sinal que sai de um nó: off (sem avaliação) | on | zero (vazio) | err */
  const sigOf = (l: LNode) => {
    if (l.name !== undefined) {
      if (missing(l.name)) return 'err';
      const v = inputValues[l.name];
      return v === undefined ? 'off' : v.length ? 'on' : 'zero';
    }
    const v = value(l.id);
    return l.id === errId ? 'err' : v === undefined ? 'off' : v.length ? 'on' : 'zero';
  };
  const valOf = (l: LNode): Val | undefined => (l.name !== undefined ? inputValues[l.name] : value(l.id));

  const cw = Math.max(g.width + PAD * 2, 560);
  const ch = Math.max(g.height + PAD * 2, 260);
  const ox = (cw - g.width) / 2;
  const oy = (ch - g.height) / 2;

  const path = (from: LNode, to: LNode, slot: number) => {
    const x1 = from.x + W, y1 = from.y;
    const x2 = to.x, y2 = to.y + slot * 12;
    const dx = (x2 - x1) * 0.5;
    return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
  };

  const label = (n: AplNode) =>
    n.kind === 'var' ? `entrada ${n.name}`
    : n.kind === 'num' ? 'literal'
    : `${n.fn}  ${describe(n.fn, n.kind === 'monad' ? 1 : 2)}`;

  const hovered = hover === 'OUT' ? g.out : [...g.inputs, ...g.gates, ...g.lits].find((l) => l.id === hover);
  const hoverTitle = !hovered ? '' : hovered.id === 'OUT' ? 'OUT' : hovered.name !== undefined ? `entrada ${hovered.name}` : label(hovered.n!);
  const hoverVal = hovered ? (hovered.id === 'OUT' ? value(ast.id) : valOf(hovered)) : undefined;

  const outSig = outcome === 'bad' ? 'err' : sigOf(g.rootSrc);

  return (
    <div className={'circuit' + (stale ? ' stale' : '')}>
      <svg viewBox={`0 0 ${cw} ${ch}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Circuito da expressão (somente leitura)">
        <g transform={`translate(${ox},${oy})`}>
          {g.wires.map((w) => (
            <path key={w.key} d={path(w.from, w.to, w.slot)} className={`wire ${sigOf(w.from)}`} />
          ))}
          <path d={path(g.rootSrc, g.out, 0)} className={`wire ${outSig}`} />

          {/* entradas: coluna fixa à esquerda, um nó por entrada */}
          {g.inputs.map((l) => {
            const s = sigOf(l);
            const v = valOf(l);
            return (
              <g key={l.id} className={`node var ${s}${hover === l.id ? ' hover' : ''}`} onMouseEnter={() => setHover(l.id)} onMouseLeave={() => setHover(null)}>
                <rect x={l.x} y={l.y - l.h / 2} width={W} height={l.h} rx={18} className="body" />
                <text x={l.x + W / 2} y={l.y + 5} className="t-name">{l.name}</text>
                <circle cx={l.x + W} cy={l.y} r={3.5} className="port" />
                {v && <text x={l.x + W / 2} y={l.y + l.h / 2 + 16} className="t-val">{clip(fmtApl(v), 16)}</text>}
              </g>
            );
          })}

          {/* portas e literais */}
          {[...g.lits, ...g.gates].map((l) => {
            const n = l.n!;
            const { x, y, h } = l;
            const s = sigOf(l);
            const v = value(n.id);
            const isLit = n.kind === 'num';
            return (
              <g key={l.id} className={`node ${n.kind} ${s}${hover === l.id ? ' hover' : ''}`} onMouseEnter={() => setHover(l.id)} onMouseLeave={() => setHover(null)}>
                <rect x={x} y={y - h / 2} width={W} height={h} rx={isLit ? 18 : 8} className="body" />
                {n.kind === 'num' && <text x={x + W / 2} y={y + 4} className="t-lit">{clip(fmtApl(n.value), 11)}</text>}
                {(n.kind === 'monad' || n.kind === 'dyad') && (
                  <>
                    <text x={x + W / 2} y={y - 2} className="t-glyph">{n.fn}</text>
                    <text x={x + W / 2} y={y + h / 2 - 8} className="t-sub">
                      {clip(describe(n.fn, n.kind === 'monad' ? 1 : 2), 15)}
                    </text>
                    {n.kind === 'dyad' ? (
                      <>
                        <circle cx={x} cy={y - 12} r={3.5} className="port" />
                        <circle cx={x} cy={y + 12} r={3.5} className="port" />
                      </>
                    ) : (
                      <circle cx={x} cy={y} r={3.5} className="port" />
                    )}
                  </>
                )}
                <circle cx={x + W} cy={y} r={3.5} className="port" />
                {!isLit && v && (
                  <text x={x + W / 2} y={y + h / 2 + 16} className="t-val">{clip(fmtApl(v), 16)}</text>
                )}
              </g>
            );
          })}

          {/* terminal de saída: coluna fixa à direita */}
          <g className={`node out ${outcome}`} onMouseEnter={() => setHover('OUT')} onMouseLeave={() => setHover(null)}>
            <rect x={g.out.x} y={g.out.y - 22} width={W} height={44} rx={8} className="body" />
            <circle cx={g.out.x} cy={g.out.y} r={3.5} className="port" />
            <text x={g.out.x + W / 2} y={g.out.y + 5} className="t-glyph small">OUT</text>
            {value(ast.id) && (
              <text x={g.out.x + W / 2} y={g.out.y + 40} className="t-val">{clip(fmtApl(value(ast.id)!), 16)}</text>
            )}
          </g>
        </g>
      </svg>

      <div className="inspector" aria-live="polite">
        {stale ? (
          <span className="warn">Expressão inválida — exibindo o último circuito válido.</span>
        ) : ev?.error ? (
          <span className="bad">⚠ {ev.error.message}</span>
        ) : hovered ? (
          <>
            <b>{hoverTitle}</b>
            <span className="sep">→</span>
            <code>{hoverVal ? fmtApl(hoverVal) : '—'}</code>
          </>
        ) : (
          <span className="dim">Passe o mouse sobre um nó para ver o sinal que passa por ele.</span>
        )}
      </div>
    </div>
  );
}
