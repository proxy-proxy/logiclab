import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AplError, AplNode, EvalResult, SHORTCUTS, Val,
  countGates, evaluate, fmtApl, fmtSet, parse, sameValue,
} from './apl';
import { GROUPS, LEVELS, isUnlocked } from './levels';
import { LevelMap } from './LevelMap';
import { Circuit } from './Circuit';
import { TruthTable } from './TruthTable';
import { Keyboard } from './Keyboard';
import { ALL_GLYPHS, SandboxLevel, SbData, buildSandboxLevel, defaultSandbox, sanitizeSandbox } from './sandbox';
import { SandboxEditor, sbAddCase, sbRemoveCase } from './SandboxPanel';

interface Saved {
  level: number;
  exprs: Record<string, string>;
  solved: Record<string, { gates: number; chars: number }>;
  /** true = nível sandbox ativo (fora da árvore de níveis e do progresso) */
  sandbox: boolean;
  sb: SbData;
}

const KEY = 'logiclab-apl-v2';
const THEME_KEY = 'logiclab-theme';

type Theme = 'light' | 'dark';

/** O tema é aplicado em <html data-theme> (também por um script inline no index.html, antes da renderização). */
function initialTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (s) {
      const solved = s.solved ?? {};
      let level = Math.min(Math.max(0, s.level | 0), LEVELS.length - 1);
      if (!isUnlocked(LEVELS[level], solved)) level = 0; // progresso antigo apontando para nível ainda bloqueado
      return { level, exprs: s.exprs ?? {}, solved, sandbox: s.sandbox === true, sb: sanitizeSandbox(s.sb) };
    }
  } catch { /* sem storage: segue sem persistir */ }
  return { level: 0, exprs: {}, solved: {}, sandbox: false, sb: defaultSandbox() };
}

const countChars = (src: string) => src.replace(/⍝.*$/gm, '').replace(/\s+/g, '').length;

/** true quando a largura da tela é de celular/tablet pequeno (mesmo ponto de quebra do CSS) */
function useIsMobile(max = 800) {
  const q = `(max-width: ${max}px)`;
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

export default function App() {
  const [saved, setSaved] = useState<Saved>(load);
  const [caseIdx, setCaseIdx] = useState(0);
  const [celebrate, setCelebrate] = useState(false);
  const [showMap, setShowMap] = useState(true); // abre no mapa de níveis
  const [centerView, setCenterView] = useState<'circuit' | 'table'>('circuit'); // circuito ou tabela-verdade (todos os níveis)
  const [centerTab, setCenterTab] = useState<string>('challenge');
  const mobile = useIsMobile();
  const [theme, setTheme] = useState<Theme>(initialTheme); // claro por padrão
  const taRef = useRef<HTMLTextAreaElement>(null);
  const lastGood = useRef<{ level: string; ast: AplNode } | null>(null);

  const sandbox = saved.sandbox;
  const sbLevel = useMemo<SandboxLevel>(() => buildSandboxLevel(saved.sb), [saved.sb]);
  const level = sandbox ? sbLevel : LEVELS[saved.level];
  const src = saved.exprs[level.id] ?? '';
  const allowed = useMemo(() => (sandbox ? ALL_GLYPHS : new Set(level.allowed)), [sandbox, level]);
  const ci = Math.min(caseIdx, level.cases.length - 1); // o sandbox pode remover casos

  useEffect(() => {
    setCenterTab('challenge');
  }, [level.id]);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* ignore */ }
  }, [saved]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
  }, [theme]);

  /* ── análise da expressão ── */
  const parsed = useMemo(() => {
    if (!src.trim()) return { kind: 'empty' as const };
    try {
      return { kind: 'ok' as const, ast: parse(src, allowed) };
    } catch (e) {
      if (e instanceof AplError) return { kind: 'error' as const, error: e };
      throw e;
    }
  }, [src, allowed]);

  if (parsed.kind === 'ok') lastGood.current = { level: level.id, ast: parsed.ast };
  else if (parsed.kind === 'empty' || lastGood.current?.level !== level.id) lastGood.current = null;
  const ast = parsed.kind === 'ok' ? parsed.ast : lastGood.current?.ast ?? null;
  const valid = parsed.kind === 'ok';

  const evals = useMemo<EvalResult[] | null>(
    () => (ast ? level.cases.map((c) => evaluate(ast, c.inputs)) : null),
    [ast, level],
  );
  const passes = useMemo(
    () => level.cases.map((c, i) => {
      if (!valid || !evals?.[i].result) return false;
      if (sandbox) { // sem saída esperada = só executa; definição inválida nunca passa
        return !sbLevel.issues[i] && (!sbLevel.hasExpected[i] || sameValue(evals[i].result!, c.expected, level.mode));
      }
      return sameValue(evals[i].result!, c.expected, level.mode);
    }),
    [evals, level, valid, sandbox, sbLevel],
  );
  const allPass = passes.every(Boolean);

  const kase = level.cases[ci];
  const ev = evals?.[ci] ?? null;
  const show = (v: Val) => (level.mode === 'set' ? fmtSet(v) : fmtApl(v));
  const gates = valid ? countGates(parsed.ast) : 0;
  const chars = countChars(src);
  const best = sandbox ? undefined : saved.solved[level.id];

  /* ── ações ── */
  const setSrc = (s: string) => {
    setCelebrate(false);
    setSaved((p) => ({ ...p, exprs: { ...p.exprs, [level.id]: s } }));
  };

  const setSb = (sb: SbData) => {
    setCelebrate(false);
    setSaved((p) => ({ ...p, sb }));
  };

  const openSandbox = () => {
    setSaved((p) => ({ ...p, sandbox: true }));
    setCaseIdx(0);
    setCelebrate(false);
    setShowMap(false);
  };

  const goto = (i: number) => {
    const target = LEVELS[i];
    if (!target || !isUnlocked(target, saved.solved)) return;
    setSaved((p) => ({ ...p, level: i, sandbox: false }));
    setCaseIdx(0);
    setCelebrate(false);
    setShowMap(false);
  };

  // próximo nível sugerido: primeiro desbloqueado e não concluído (prefere os filhos do atual)
  const suggestNext = () => {
    const open = LEVELS.map((l, i) => ({ l, i })).filter(({ l, i }) => i !== saved.level && !saved.solved[l.id] && isUnlocked(l, saved.solved));
    return (open.find(({ l }) => l.requires.includes(level.id)) ?? open[0])?.i ?? -1;
  };

  // posição do cursor a restaurar depois da próxima renderização
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const ta = taRef.current;
    if (caret.current !== null && ta) {
      ta.focus();
      ta.setSelectionRange(caret.current, caret.current);
    }
    caret.current = null;
  }, [src]);

  const insert = (s: string) => {
    const ta = taRef.current;
    const a = ta?.selectionStart ?? src.length;
    const b = ta?.selectionEnd ?? a;
    caret.current = a + s.length;
    setSrc(src.slice(0, a) + s + src.slice(b));
  };

  const backspace = () => {
    const ta = taRef.current;
    const a = ta?.selectionStart ?? src.length;
    const b = ta?.selectionEnd ?? a;
    const from = a === b ? Math.max(0, a - 1) : a;
    caret.current = from;
    setSrc(src.slice(0, from) + src.slice(b));
  };

  const complete = () => {
    if (sandbox || !allPass || !valid) return;
    setSaved((p) => {
      const old = p.solved[level.id];
      return {
        ...p,
        solved: {
          ...p.solved,
          [level.id]: { gates: Math.min(old?.gates ?? Infinity, gates), chars: Math.min(old?.chars ?? Infinity, chars) },
        },
      };
    });
    setCelebrate(true);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Atalho via tecla Alt
    if (e.altKey) {
      const g = SHORTCUTS[e.key];
      if (g) {
        e.preventDefault();
        insert(g);
        return;
      }
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      complete();
    }
  };

  /* ── resultado da entrada selecionada ── */
  const outcome: 'ok' | 'bad' | 'none' =
    !ev || !valid || (sandbox && !sbLevel.hasExpected[ci]) ? 'none' : ev.result && passes[ci] ? 'ok' : 'bad';

  const nextIdx = celebrate && !sandbox ? suggestNext() : -1;
  const group = sandbox ? undefined : GROUPS.find((g) => g.id === level.group);
  const showTable = centerView === 'table';
  const doneCount = LEVELS.filter((l) => saved.solved[l.id]).length;

  const tabsSection = (
    <div className="center-tabs-section">
      <div className="center-tabs-header" role="tablist" aria-label="Informações do nível">
        <button
          role="tab"
          aria-selected={centerTab === 'challenge'}
          className={'center-tab-btn' + (centerTab === 'challenge' ? ' on' : '')}
          onClick={() => setCenterTab('challenge')}
        >
          Descrição do Desafio
        </button>
        
        {level.hints && level.hints.map((_, index) => (
          <button
            key={index}
            role="tab"
            aria-selected={centerTab === `hint-${index}`}
            className={'center-tab-btn' + (centerTab === `hint-${index}` ? ' on' : '')}
            onClick={() => setCenterTab(`hint-${index}`)}
          >
            Dica {index + 1}
          </button>
        ))}
      </div>

      <div className="center-tab-body" role="tabpanel">
        {centerTab === 'challenge' ? (
          <p className="brief">{level.brief}</p>
        ) : (
          <p className="brief">
            {level.hints && level.hints[parseInt(centerTab.split('-')[1], 10)]}
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="app">
      {/* ─────────── header ─────────── */}
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true">∩</span>
          <b>LogicLab</b>
        </div>

        <div className="levelnav">
          <button className="mapbtn" onClick={() => setShowMap(true)} aria-haspopup="dialog">
            <span aria-hidden="true">⌖</span> Mapa de níveis
          </button>
          <button className={'mapbtn sandboxbtn' + (sandbox ? ' on' : '')} onClick={openSandbox} aria-pressed={sandbox}>
            <span aria-hidden="true">⚗</span> Sandbox
          </button>
          <div className="leveltitle">
            <small>{sandbox ? 'MODO LIVRE' : group ? `${group.title.toUpperCase()} · ${group.label.toUpperCase()}` : 'NÍVEL'}</small>
            <strong>{level.title}</strong>
          </div>
        </div>

        <div className="stats">
          {!sandbox && <span>Concluídos <b>{doneCount}/{LEVELS.length}</b></span>}
          <span>Portas <b>{gates}</b></span>
          <span>Caracteres <b>{chars}</b></span>
          {best && <span className="best">Melhor <b>{best.gates}·{best.chars}</b></span>}
        </div>

        <div className="themeswitch" role="radiogroup" aria-label="Tema da interface">
          {([['light', 'Claro'], ['dark', 'Escuro']] as const).map(([t, label]) => (
            <button
              key={t}
              role="radio"
              aria-checked={theme === t}
              className={theme === t ? 'on' : ''}
              onClick={() => setTheme(t)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="board">
        {mobile && <section className="panel briefpanel">{tabsSection}</section>}

        {/* ─────────── esquerda: editor + teclado ─────────── */}
        <aside className="panel left">
          <section>
            <h2>Expressão</h2>
            <textarea
              ref={taRef}
              className={'editor' + (parsed.kind === 'error' ? ' invalid' : '')}
              value={src}
              onChange={(e) => setSrc(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="ex.: A ∩ B"
              rows={3}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-label="Expressão APL"
              autoFocus
            />
            <div className="status" role="status">
              {parsed.kind === 'error' ? (
                <span className="bad">✗ {parsed.error.message}{parsed.error.pos !== undefined && <em> · col. {parsed.error.pos + 1}</em>}</span>
              ) : parsed.kind === 'empty' ? (
                <span className="dim">Digite ou use o teclado abaixo. Da direita para a esquerda!</span>
              ) : (
                <span className="good">✓ expressão válida</span>
              )}
            </div>
          </section>

          <section className="kbdwrap">
            <h2>Teclado APL <small>atalho: alt + tecla</small></h2>
            <Keyboard allowed={allowed} inputs={level.inputs} onInsert={insert} onBackspace={backspace} onClear={() => setSrc('')} />
          </section>
        </aside>

        {/* ─────────── centro: circuito + abas de descrição/dicas ─────────── */}
        <section className="panel center">
          <h2>
            {showTable ? 'Tabela-verdade' : 'Árvore'}
            <span className="viewseg" role="radiogroup" aria-label="Visualização">
              {([['circuit', 'Circuito'], ['table', 'Tabela-verdade']] as const).map(([v, label]) => (
                <button key={v} role="radio" aria-checked={centerView === v} className={centerView === v ? 'on' : ''} onClick={() => setCenterView(v)}>
                  {label}
                </button>
              ))}
            </span>
          </h2>

          {showTable ? (
            <TruthTable ast={ast} inputNames={level.inputs} stale={parsed.kind === 'error'} placeholder="Escreva uma expressão para ver a tabela." />
          ) : (
            <Circuit
              ast={ast}
              ev={ev}
              inputNames={level.inputs}
              inputValues={kase.inputs}
              stale={parsed.kind === 'error'}
              outcome={outcome}
              placeholder="Escreva uma expressão para ver a Árvore."
            />
          )}

          {!mobile && tabsSection}

          {celebrate && (
            <div className="victory" role="dialog" aria-label="Nível concluído">
              <h3>✓ Nível concluído</h3>
              <p>
                <b>{gates}</b> portas · <b>{chars}</b> caracteres
              </p>
              <div className="vbtns">
                <button onClick={() => setCelebrate(false)}>Continuar editando</button>
                {nextIdx >= 0
                  ? <button className="primary" onClick={() => goto(nextIdx)}>Próximo nível →</button>
                  : <button className="primary" onClick={() => setShowMap(true)}>Abrir mapa</button>}
              </div>
            </div>
          )}
        </section>

        {/* ─────────── direita: entradas e saída esperada ─────────── */}
        <aside className="panel right">
          {sandbox ? (
            <SandboxEditor sb={saved.sb} level={sbLevel} ci={ci} onChange={setSb} />
          ) : (
            <>
              <section>
                <h2>Entradas</h2>
                {level.inputs.map((name) => (
                  <div className="io in" key={name}>
                    <span className="name">{name}</span>
                    <span className="eq">=</span>
                    <code>{show(kase.inputs[name])}</code>
                  </div>
                ))}
              </section>

              <section>
                <h2>Saída esperada</h2>
                <div className="io out">
                  <span className="name">OUT</span>
                  <span className="eq">=</span>
                  <code>{show(kase.expected)}</code>
                </div>
              </section>
            </>
          )}

          <section>
            <h2>Saída atual</h2>
            <div className={'io got ' + outcome}>
              <span className="name">OUT</span>
              <span className="eq">=</span>
              <code>
                {!ev ? '—' : ev.error ? 'erro' : show(ev.result!)}
              </code>
              <span className="mark">{outcome === 'ok' ? '✓' : outcome === 'bad' ? '✗' : ''}</span>
            </div>
            {ev?.error && valid && <p className="bad small">{ev.error.message}</p>}
            {sandbox && sbLevel.issues[ci] && <p className="bad small">{sbLevel.issues[ci]}</p>}
          </section>

          <section>
            <h2>Casos de teste <small>{passes.filter(Boolean).length}/{passes.length}</small></h2>
            <div className="cases">
              {level.cases.map((_, i) => (
                <button
                  key={i}
                  className={'case' + (i === ci ? ' sel' : '') + (valid ? (passes[i] ? ' pass' : ' fail') : '')}
                  onClick={() => setCaseIdx(i)}
                >
                  <span>{i + 1}</span>
                  <i>{valid ? (passes[i] ? '✓' : '✗') : '·'}</i>
                </button>
              ))}
              {sandbox && (
                <>
                  <button className="case sbcase" title="Novo caso (cópia do selecionado)" aria-label="Adicionar caso de teste" onClick={() => { setSb(sbAddCase(saved.sb, ci)); setCaseIdx(level.cases.length); }}>+</button>
                  <button className="case sbcase" title="Remover o caso selecionado" aria-label="Remover caso de teste" disabled={level.cases.length <= 1} onClick={() => setSb(sbRemoveCase(saved.sb, ci))}>−</button>
                </>
              )}
            </div>
            {sandbox ? (
              <p className="dim small">Sem “concluir” aqui: o sandbox não conta para o progresso. Casos sem saída esperada só executam.</p>
            ) : (
              <>
                <button className={'primary submit' + (allPass && valid ? ' ready' : '')} disabled={!allPass || !valid} onClick={complete}>
                  {best ? 'Enviar de novo' : 'Concluir nível'}
                </button>
                {!allPass && <p className="dim small">Todos os casos precisam passar. Enter também conclui.</p>}
              </>
            )}
          </section>
        </aside>
      </main>

      {showMap && (
        <LevelMap
          levels={LEVELS}
          groups={GROUPS}
          solved={saved.solved}
          current={saved.level}
          onPick={goto}
          onClose={() => setShowMap(false)}
        />
      )}
    </div>
  );
}