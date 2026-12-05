import { useLayoutEffect, useRef, useState } from 'react';
import { SHORTCUTS } from './apl';
import { SandboxLevel, SbData, evalConst, validName } from './sandbox';

/* ───────── edição (funções puras sobre SbData) ───────── */

const nextName = (used: string[]) => {
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!used.includes(c)) return c;
  let i = 1;
  while (used.includes(`X${i}`)) i++;
  return `X${i}`;
};

export const sbAddInput = (sb: SbData): SbData => {
  const name = nextName(sb.inputs);
  return {
    ...sb,
    inputs: [...sb.inputs, name],
    cases: sb.cases.map((c) => ({ ...c, values: { ...c.values, [name]: '1 2 3' } })),
  };
};

export const sbRemoveInput = (sb: SbData, name: string): SbData => ({
  ...sb,
  inputs: sb.inputs.filter((n) => n !== name),
  cases: sb.cases.map((c) => {
    const { [name]: _gone, ...values } = c.values;
    return { ...c, values };
  }),
});

export const sbRenameInput = (sb: SbData, from: string, to: string): SbData => ({
  ...sb,
  inputs: sb.inputs.map((n) => (n === from ? to : n)),
  cases: sb.cases.map((c) => {
    const { [from]: v, ...rest } = c.values;
    return { ...c, values: { ...rest, [to]: v ?? '⍬' } };
  }),
});

export const sbSetValue = (sb: SbData, ci: number, name: string, text: string): SbData => ({
  ...sb,
  cases: sb.cases.map((c, i) => (i === ci ? { ...c, values: { ...c.values, [name]: text } } : c)),
});

export const sbSetExpected = (sb: SbData, ci: number, text: string): SbData => ({
  ...sb,
  cases: sb.cases.map((c, i) => (i === ci ? { ...c, expected: text } : c)),
});

/** Novo caso = cópia do caso selecionado (mais fácil de ajustar do que começar do zero). */
export const sbAddCase = (sb: SbData, from: number): SbData => {
  const src = sb.cases[from] ?? sb.cases[sb.cases.length - 1];
  return { ...sb, cases: [...sb.cases, { values: { ...src.values }, expected: src.expected }] };
};

export const sbRemoveCase = (sb: SbData, ci: number): SbData =>
  sb.cases.length <= 1 ? sb : { ...sb, cases: sb.cases.filter((_, i) => i !== ci) };

/* ───────── campos ───────── */

/** Campo de texto de uma linha com os atalhos APL (` + tecla), como no editor principal. */
function AplField({ value, onChange, placeholder, label, invalid }: {
  value: string; onChange: (s: string) => void; placeholder?: string; label: string; invalid?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const [tick, setTick] = useState(false);

  useLayoutEffect(() => {
    if (caret.current !== null && ref.current) ref.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key.length > 1) return; // Shift, Enter, setas…
    if (tick) {
      setTick(false);
      const g = SHORTCUTS[e.key];
      if (g) {
        e.preventDefault();
        const a = ref.current?.selectionStart ?? value.length;
        const b = ref.current?.selectionEnd ?? a;
        caret.current = a + g.length;
        onChange(value.slice(0, a) + g + value.slice(b));
      }
    } else if (e.key === '`') {
      e.preventDefault();
      setTick(true);
    }
  };

  return (
    <input
      ref={ref}
      className={'sbfield' + (invalid ? ' invalid' : '') + (tick ? ' tick' : '')}
      value={value}
      placeholder={placeholder}
      aria-label={label}
      title={tick ? '` + tecla…' : 'Expressão APL: 1 2 3, ⍳5, ¯4, ⍬ · atalhos: ` + tecla'}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => setTick(false)}
    />
  );
}

/** Nome da entrada: só confirma (blur/Enter) se for válido e único; senão volta ao anterior. */
function NameField({ name, others, onRename }: { name: string; others: string[]; onRename: (to: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? name;
  const bad = draft !== null && (!validName(draft) || others.includes(draft));
  const commit = () => {
    if (draft !== null && !bad && draft !== name) onRename(draft);
    setDraft(null);
  };
  return (
    <input
      className={'sbname' + (bad ? ' invalid' : '')}
      value={text}
      size={Math.max(2, text.length)}
      aria-label={`Nome da entrada ${name}`}
      title={bad ? 'Nome inválido ou repetido' : 'Nome da entrada (letras, dígitos e _)'}
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); }
      }}
    />
  );
}

/* ───────── painel ───────── */

interface Props {
  sb: SbData;
  level: SandboxLevel;
  ci: number;
  onChange: (sb: SbData) => void;
}

/** Seções "Entradas" e "Saída esperada" editáveis (substituem as seções somente leitura dos níveis). */
export function SandboxEditor({ sb, level, ci, onChange }: Props) {
  const kase = sb.cases[ci];
  const errOf = (text: string) => evalConst(text).error;

  return (
    <>
      <section>
        <h2>Entradas <small>caso {ci + 1}</small></h2>
        {sb.inputs.length === 0 && <p className="dim small">Nenhuma entrada. Adicione uma abaixo.</p>}
        {sb.inputs.map((name) => {
          const err = errOf(kase.values[name] ?? '');
          return (
            <div key={name}>
              <div className="io in sbrow">
                <NameField name={name} others={sb.inputs.filter((n) => n !== name)} onRename={(to) => onChange(sbRenameInput(sb, name, to))} />
                <span className="eq">=</span>
                <AplField
                  label={`Valor de ${name} no caso ${ci + 1}`}
                  value={kase.values[name] ?? ''}
                  invalid={!!err}
                  placeholder="ex.: 1 2 3"
                  onChange={(t) => onChange(sbSetValue(sb, ci, name, t))}
                />
                <button className="sbx" title={`Remover a entrada ${name}`} aria-label={`Remover a entrada ${name}`} onClick={() => onChange(sbRemoveInput(sb, name))}>×</button>
              </div>
              {err && <p className="bad small sberr">{err}</p>}
            </div>
          );
        })}
        <button className="sbadd" onClick={() => onChange(sbAddInput(sb))}>+ Entrada</button>
      </section>

      <section>
        <h2>Saída esperada <small>opcional</small></h2>
        <div className="io out sbrow">
          <span className="name">OUT</span>
          <span className="eq">=</span>
          <AplField
            label={`Saída esperada do caso ${ci + 1}`}
            value={kase.expected}
            invalid={level.hasExpected[ci] && !!errOf(kase.expected)}
            placeholder="em branco = não verificar"
            onChange={(t) => onChange(sbSetExpected(sb, ci, t))}
          />
        </div>
        {level.hasExpected[ci] && errOf(kase.expected) && <p className="bad small sberr">{errOf(kase.expected)}</p>}
        <div className="sbmode" role="radiogroup" aria-label="Comparação da saída">
          {([['set', 'Como conjunto'], ['exact', 'Exata']] as const).map(([m, label]) => (
            <button
              key={m}
              role="radio"
              aria-checked={sb.mode === m}
              className={sb.mode === m ? 'on' : ''}
              title={m === 'set' ? 'Ignora ordem e repetições' : 'Compara o vetor inteiro, na ordem'}
              onClick={() => onChange({ ...sb, mode: m })}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
