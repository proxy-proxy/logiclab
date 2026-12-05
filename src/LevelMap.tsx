import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Group, Level, isUnlocked } from './levels';

/**
 * Mapa de níveis em árvore (da esquerda para a direita), com ramificações e grupos rotulados.
 * Navegação: arrastar para mover, roda do mouse / pinça para zoom, botões e atalhos (+ − 0).
 */

const COLW = 252; // distância entre colunas
const ROWH = 120; // distância entre linhas
const CW = 206; // largura do cartão
const CH = 66; // altura do cartão
const PAD = 70; // posição-base do mapa
const GPAD = 22; // folga do grupo ao redor dos cartões
const GTOP = 40; // espaço do rótulo no topo do grupo
const MARGIN = 56; // folga ao redor de todo o conteúdo
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.2;
const STEP = 1.25;

interface Props {
  levels: Level[];
  groups: Group[];
  solved: Record<string, { gates: number; chars: number }>;
  current: number;
  onPick: (i: number) => void;
  onClose: () => void;
}

type Status = 'locked' | 'open' | 'done';
interface View { x: number; y: number; s: number; anim: boolean }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function LevelMap({ levels, groups, solved, current, onPick, onClose }: Props) {
  const g = useMemo(() => {
    const pos = (l: Level) => ({ x: PAD + l.at[0] * COLW, y: PAD + GTOP + l.at[1] * ROWH });
    const roots = levels.filter((l) => !l.requires.length);
    const start = { x: PAD, y: roots.reduce((t, l) => t + pos(l).y, 0) / Math.max(1, roots.length) };
    const byId = new Map(levels.map((l) => [l.id, l]));

    const boxes = groups.flatMap((gr) => {
      const ls = levels.filter((l) => l.group === gr.id);
      if (!ls.length) return [];
      const xs = ls.map((l) => pos(l).x), ys = ls.map((l) => pos(l).y);
      const x = Math.min(...xs) - GPAD, y = Math.min(...ys) - CH / 2 - GPAD - 44;
      return [{ gr, x, y, w: Math.max(...xs) + CW + GPAD - x, h: Math.max(...ys) + CH / 2 + GPAD - y }];
    });

    const startBox = { x: start.x - CW / 2 + 40 - 52, y: start.y - 17, w: 74, h: 34 };
    const edges = levels.flatMap((l) => {
      const to = pos(l);
      const reqs = l.requires.length ? l.requires : ['__start'];
      return reqs.map((r) => {
        const from = r === '__start' ? { x: start.x - CW / 2 + 40, y: start.y } : { x: pos(byId.get(r)!).x + CW, y: pos(byId.get(r)!).y };
        return { key: `${r}>${l.id}`, from, to: { x: to.x, y: to.y }, fromId: r, level: l };
      });
    });

    // limites reais de TUDO o que é desenhado (o "Início" e os grupos podem passar da margem-base)
    const rects = [
      startBox,
      ...boxes,
      ...levels.map((l) => ({ x: pos(l).x, y: pos(l).y - CH / 2, w: CW, h: CH })),
    ];
    const minX = Math.min(...rects.map((r) => r.x)), minY = Math.min(...rects.map((r) => r.y));
    const maxX = Math.max(...rects.map((r) => r.x + r.w)), maxY = Math.max(...rects.map((r) => r.y + r.h));
    return {
      pos, start, startBox, boxes, edges,
      ox: MARGIN - minX, oy: MARGIN - minY,
      width: maxX - minX + 2 * MARGIN, height: maxY - minY + 2 * MARGIN,
    };
  }, [levels, groups]);

  /* ── câmera (pan/zoom) ── */
  const viewRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, s: 1, anim: false });

  const size = () => {
    const r = viewRef.current?.getBoundingClientRect();
    return { w: r?.width ?? 800, h: r?.height ?? 600 };
  };

  const fitView = useCallback((anim = true): View => {
    const { w, h } = size();
    const s = clamp(Math.min(w / g.width, h / g.height), MIN_ZOOM, 1);
    return { s, x: (w - g.width * s) / 2, y: (h - g.height * s) / 2, anim };
  }, [g]);

  const centerOn = useCallback((i: number, s: number, anim = true): View => {
    const { w, h } = size();
    const p = g.pos(levels[i]);
    return { s, x: w / 2 - (p.x + CW / 2 + g.ox) * s, y: h / 2 - (p.y + g.oy) * s, anim };
  }, [g, levels]);

  // abertura: mapa inteiro, se ainda legível; senão, foca no nível atual
  useLayoutEffect(() => {
    const fit = fitView(false);
    setView(fit.s >= 0.45 ? fit : centerOn(current, 0.9, false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomAt = useCallback((factor: number, cx: number, cy: number, anim: boolean) => {
    setView((v) => {
      const s = clamp(v.s * factor, MIN_ZOOM, MAX_ZOOM);
      const k = s / v.s;
      return { s, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, anim };
    });
  }, []);

  const zoomCenter = (factor: number) => {
    const { w, h } = size();
    zoomAt(factor, w / 2, h / 2, true);
  };

  // roda do mouse = zoom no ponteiro (listener não-passivo para poder bloquear o scroll da página)
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top, false);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === '+' || e.key === '=') zoomCenter(STEP);
      else if (e.key === '-') zoomCenter(1 / STEP);
      else if (e.key === '0') setView(fitView());
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, fitView]);

  // refaz o enquadramento se a janela mudar de tamanho muito (mantém o mapa utilizável)
  useEffect(() => {
    const el = viewRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) { first = false; return; }
      setView((v) => (v.s < MIN_ZOOM ? fitView(false) : v));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitView]);

  /* ── arrastar (1 dedo/mouse) e pinça (2 dedos) ── */
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ moved: false, sx: 0, sy: 0, dist: 0, suppressUntil: 0 });
  const [dragging, setDragging] = useState(false);

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest('.mapctl') || e.button > 0) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const gs = gesture.current;
    gs.moved = false; gs.sx = e.clientX; gs.sy = e.clientY; gs.dist = 0;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const prev = ptrs.current.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    ptrs.current.set(e.pointerId, cur);
    const gs = gesture.current;
    const r = viewRef.current!.getBoundingClientRect();

    if (ptrs.current.size >= 2) {
      const [a, b] = [...ptrs.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (gs.dist > 0) zoomAt(dist / gs.dist, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, false);
      gs.dist = dist;
      gs.moved = true;
      return;
    }
    if (!gs.moved) {
      if (Math.hypot(cur.x - gs.sx, cur.y - gs.sy) < 5) return; // ainda é um clique
      gs.moved = true;
      viewRef.current!.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    const dx = cur.x - prev.x, dy = cur.y - prev.y;
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy, anim: false }));
  };

  const onPointerEnd = (e: React.PointerEvent) => {
    if (!ptrs.current.delete(e.pointerId)) return;
    const gs = gesture.current;
    gs.dist = 0;
    if (gs.moved) gs.suppressUntil = performance.now() + 60; // evita "clicar" no cartão ao soltar o arrasto
    if (ptrs.current.size === 0) setDragging(false);
  };

  const onClickCapture = (e: React.MouseEvent) => {
    if (performance.now() < gesture.current.suppressUntil && (e.target as Element).closest('.mnode')) { e.stopPropagation(); e.preventDefault(); }
  };

  /* ── desenho ── */
  const status = (l: Level): Status => (solved[l.id] ? 'done' : isUnlocked(l, solved) ? 'open' : 'locked');

  const path = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dx = (b.x - a.x) * 0.5;
    return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`;
  };

  return (
    <div className="mapoverlay" role="dialog" aria-modal="true" aria-label="Mapa de níveis">
      <div className="maphead">
        <div>
          <h2>Mapa de níveis</h2>
          <p>Conclua um nível para liberar os próximos. Os ramos podem ser feitos em qualquer ordem.</p>
        </div>
        <div className="maplegend" aria-hidden="true">
          <span><i className="lg done" /> Concluído</span>
          <span><i className="lg open" /> Disponível</span>
          <span><i className="lg locked" /> Bloqueado</span>
        </div>
        <button className="mapclose" onClick={onClose} aria-label="Fechar mapa">Fechar</button>
      </div>

      <div
        ref={viewRef}
        className={'mapview' + (dragging ? ' dragging' : '')}
        style={{ backgroundSize: `${24 * view.s}px ${24 * view.s}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={onClickCapture}
      >
        <div
          className={'maptransform' + (view.anim ? ' anim' : '')}
          style={{ width: g.width, height: g.height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
        >
          <div className="maplayer" style={{ transform: `translate(${g.ox}px, ${g.oy}px)` }}>
            <svg width={1} height={1} aria-hidden="true">
              {g.boxes.map(({ gr, x, y, w, h }) => (
                <rect key={gr.id} x={x} y={y} width={w} height={h} rx={14} className="gbox" />
              ))}
              {g.edges.map((e) => {
                const fromDone = e.fromId === '__start' || !!solved[e.fromId];
                const cls = !isUnlocked(e.level, solved) ? 'locked' : fromDone ? 'done' : 'open';
                return <path key={e.key} d={path(e.from, e.to)} className={`medge ${cls}`} />;
              })}
            </svg>

            {g.boxes.map(({ gr, x, y }) => (
              <div key={gr.id} className="glabel" style={{ left: x + 16, top: y + 12 }}>
                <span className="gtag">{gr.label}</span>
                <strong>{gr.title}</strong>
                <small>{gr.desc}</small>
              </div>
            ))}

            <div className="mstart" style={{ left: g.startBox.x, top: g.startBox.y }}>
              Início
            </div>

            {levels.map((l, i) => {
              const st = status(l);
              const p = g.pos(l);
              const best = solved[l.id];
              return (
                <button
                  key={l.id}
                  className={`mnode ${st}${i === current ? ' cur' : ''}`}
                  style={{ left: p.x, top: p.y - CH / 2, width: CW, height: CH }}
                  disabled={st === 'locked'}
                  onClick={() => onPick(i)}
                  title={st === 'locked' ? `Requer: ${l.requires.map((r) => levels.find((x) => x.id === r)?.title ?? r).join(', ')}` : l.brief}
                >
                  <span className="mnum">{st === 'done' ? '✓' : st === 'locked' ? '🔒︎' : levels.slice(0, i).filter((x) => x.group === l.group).length + 1}</span>
                  <span className="mbody">
                    <b>{l.title}</b>
                    <small>{st === 'locked' ? 'Bloqueado' : best ? `${best.gates} ${best.gates === 1 ? 'porta' : 'portas'} · ${best.chars} car.` : 'Não concluído'}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <p className="maphelp">Arraste para mover · roda do mouse ou pinça para zoom · + − 0</p>
        <div className="mapctl" role="group" aria-label="Zoom do mapa">
          <button className="ic" onClick={() => zoomCenter(1 / STEP)} aria-label="Diminuir zoom" title="Diminuir zoom (−)">−</button>
          <span aria-live="polite">{Math.round(view.s * 100)}%</span>
          <button className="ic" onClick={() => zoomCenter(STEP)} aria-label="Aumentar zoom" title="Aumentar zoom (+)">+</button>
          <i />
          <button onClick={() => setView(fitView())} title="Mostrar o mapa inteiro (0)">Ajustar</button>
          <button onClick={() => setView(centerOn(current, Math.max(view.s, 0.9)))} title="Centralizar no nível atual">Nível atual</button>
        </div>
      </div>
    </div>
  );
}