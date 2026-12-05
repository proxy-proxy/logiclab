import { useMemo } from 'react';
import { AplNode, Val, evaluate } from './apl';

const MAX_INPUTS = 6; // 2^6 = 64 linhas

interface IntermediateCol {
  label: string;
  node: AplNode;
}

interface Row { 
  bits: number[]; 
  intermediates: Val[]; 
  out?: Val; 
  error?: string; 
}

// Converte inteligentemente o nó da AST na expressão parcial real (ex: A ∧ B)
function nodeToString(node: AplNode): string {
  if (!node) return '';
  if (node.kind === 'var') return node.name;
  if (node.kind === 'num') return String(node.value);
  if (node.kind === 'monad') {
    return `${node.fn} ${nodeToString(node.arg)}`;
  }
  if (node.kind === 'dyad') {
    return `${nodeToString(node.left)} ${node.fn} ${nodeToString(node.right)}`;
  }
  return '';
}

// Varre a AST utilizando a estrutura de nós (monad/dyad) para coletar subexpressões
function getIntermediateNodes(node: AplNode | null, list: AplNode[] = []): AplNode[] {
  if (!node) return list;

  if (node.kind === 'monad') {
    getIntermediateNodes(node.arg, list);
    if (!list.includes(node)) list.push(node);
  } else if (node.kind === 'dyad') {
    getIntermediateNodes(node.left, list);
    getIntermediateNodes(node.right, list);
    if (!list.includes(node)) list.push(node);
  }

  return list;
}

function buildRowsWithSteps(ast: AplNode, names: string[]): { rows: Row[]; steps: IntermediateCol[] } {
  const rawNodes = getIntermediateNodes(ast);
  
  const steps: IntermediateCol[] = rawNodes.map((node) => ({
    label: nodeToString(node),
    node
  }));

  const rows: Row[] = [];

  for (let i = 0; i < 1 << names.length; i++) {
    // a primeira entrada é o bit mais significativo (ordem usual de tabelas-verdade)
    const bits = names.map((_, k) => (i >> (names.length - 1 - k)) & 1);
    const env: Record<string, Val> = Object.fromEntries(names.map((n, k) => [n, [bits[k]]]));
    
    // Avalia cada passo intermediário
    const intermediates = steps.map(step => {
      const res = evaluate(step.node, env);
      return res.result || [];
    });

    const r = evaluate(ast, env);
    rows.push({ bits, intermediates, out: r.result, error: r.error?.message });
  }

  return { rows, steps };
}

const sub = (n: number) => String(n).split('').map((d) => '₀₁₂₃₄₅₆₇₈₉'[+d]).join('');
const fmt = (x: number) => String(Math.round(x * 1e4) / 1e4).replace(/^-/, '¯');

interface Props {
  ast: AplNode | null;
  inputNames: string[];
  stale: boolean;
  placeholder: string;
}

export function TruthTable({ ast, inputNames, stale, placeholder }: Props) {
  const data = useMemo(
    () => (ast && inputNames.length && inputNames.length <= MAX_INPUTS ? buildRowsWithSteps(ast, inputNames) : null),
    [ast, inputNames],
  );

  if (!ast) return <div className="circuit empty"><p>{placeholder}</p></div>;
  if (!inputNames.length || !data) {
    return (
      <div className="circuit empty">
        <p>{inputNames.length ? `Tabela-verdade disponível com até ${MAX_INPUTS} entradas.` : 'Sem entradas para montar a tabela.'}</p>
      </div>
    );
  }

  const { rows, steps } = data;
  const ok = rows.filter((r) => r.out);
  const width = ok.length && ok.every((r) => r.out!.length === ok[0].out!.length) ? ok[0].out!.length : 1;
  const split = width > 1;
  const errRows = rows.filter((r) => r.error);
  const firstErr = errRows[0]?.error;
  
  // a tabela-verdade só tem sentido para expressões booleanas: entradas 0/1 e saídas 0/1
  const nonBool = ok.some((r) => !r.out!.length || r.out!.some((x) => x !== 0 && x !== 1));
  
  const warning =
    errRows.length === rows.length ? `Tabela inválida para esta expressão: com entradas 0 e 1 ela dá erro (${firstErr})`
    : errRows.length ? `Tabela parcialmente inválida: ${errRows.length} de ${rows.length} combinações dão erro (${firstErr})`
    : nonBool ? 'Tabela inválida para esta expressão: ela produz valores que não são 0 nem 1 (conjuntos, contagens…).'
    : null;

  const isInvalid = errRows.length > 0 || nonBool;
  const cols = split ? Array.from({ length: width }, (_, i) => `OUT${sub(i + 1)}`) : ['OUT'];

  return (
    <div className={'circuit truth' + (stale ? ' stale' : '')}>
      {warning && !stale && <div className="ttnote" role="alert">⚠ {warning}</div>}
      
      {/* O container da tabela só renderiza se não for inválido (ou se estiver em estado stale) */}
      {(!isInvalid || stale) && (
        <div className="ttwrap">
          <table className="tt" aria-label="Tabela-verdade da expressão com subexpressões">
            <thead>
              <tr>
                {inputNames.map((n, k) => <th key={n} className="tin" style={{ '--i': k } as React.CSSProperties}>{n}</th>)}
                {steps.map((step, i) => (
                  <th key={i} className={'tmid' + (i === 0 ? ' first' : '')} title={step.label}><span className="tlabel">{step.label}</span></th>
                ))}
                {cols.map((c, i) => <th key={c} className={'tout' + (steps.length === 0 && i === 0 ? ' first' : '')}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className={r.error ? 'err' : ''}>
                  {r.bits.map((b, k) => <td key={k} className={'tin ' + (b ? 'one' : 'zero')} style={{ '--i': k } as React.CSSProperties}>{b}</td>)}
                  
                  {/* Colunas intermediárias (subexpressões) */}
                  {r.intermediates.map((val, k) => (
                    <td key={k} className={'tmid ' + (k === 0 ? 'first ' : '') + (val[0] === 1 ? 'one' : val[0] === 0 ? 'zero' : '')}>
                      {val.map(fmt).join(' ')}
                    </td>
                  ))}

                  {/* Saída final */}
                  {r.error ? (
                    <td className="first terr" colSpan={cols.length} title={r.error}>erro</td>
                  ) : split && r.out!.length === width ? (
                    r.out!.map((x, k) => <td key={k} className={'tout' + (k === 0 && steps.length === 0 ? ' first' : '') + (x === 1 ? ' one' : x === 0 ? ' zero' : '')}>{fmt(x)}</td>)
                  ) : (
                    <td className={'tout' + (steps.length === 0 ? ' first' : '') + (r.out!.length === 1 ? (r.out![0] === 1 ? ' one' : r.out![0] === 0 ? ' zero' : '') : '')} colSpan={split ? cols.length : 1}>
                      {r.out!.length ? r.out!.map(fmt).join(' ') : '⍬'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="inspector" aria-live="polite">
        {stale ? (
          <span className="warn">Expressão inválida — exibindo a última tabela válida.</span>
        ) : isInvalid ? (
          <span className="warn">Tabela ocultada devido a erros ou valores não booleanos.</span>
        ) : (
          <span className="dim">{rows.length} combinações de {inputNames.join(', ')} (0 = falso, 1 = verdadeiro).</span>
        )}
      </div>
    </div>
  );
}
