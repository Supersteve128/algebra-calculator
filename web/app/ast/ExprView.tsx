"use client";

import React from "react";
import type { Expr } from "./nodes";
import MathTex from "./MathTex";
import { dbg } from "../debug";
import type { MoveReq } from "./move";


type Props = {
  expr: Expr;
  selectedPath: string | null; // e.g. "root.terms.0"
  onSelect: (path: string) => void;
  onMove?: (req: MoveReq) => void;
  path?: string;

  isDragging?: boolean;
  setIsDragging?: (v: boolean) => void;
  dragFromPath?: string | null;
  setDragFromPath?: (p: string | null) => void;
  dragPos?: { x: number; y: number } | null;
  setDragPos?: (p: { x: number; y: number } | null) => void;
  interactive?: boolean;
  dragScopePath?: string | null;
  setDragScopePath?: (p: string | null) => void;
  scopePath?: string | null;
  suppressLeadingNeg?: boolean;
  insideGroup?: boolean; // ✅ new
  termSelection?: { addPath: string; anchor: number; focus: number } | null;
  setTermSelection?: (
    s: { addPath: string; anchor: number; focus: number } | null
  ) => void;
};

function setGlobalCursorDragging(on: boolean) {
  document.body.classList.toggle("dragging", on);
}
function endDrag(
  setIsDragging?: (v: boolean) => void,
  setDragFromPath?: (p: string | null) => void
) {
  setIsDragging?.(false);
  setDragFromPath?.(null);
  setGlobalCursorDragging(false);
}
function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// If `addPath` is an Add node path, return the term path ("addPath.terms.i")
// that contains `p`, or null if `p` isn't inside that Add.
function termUnderAdd(addPath: string | null, p: string | null): string | null {
  if (!addPath || !p) return null;
  const re = new RegExp(`^${escapeRegExp(addPath)}\\.terms\\.\\d+`);
  const m = p.match(re);
  return m ? m[0] : null;
}

function nearestTermPath(path: string): string | null {
  let p = path;
  while (p && p !== "root") {
    if (/\.terms\.\d+$/.test(p)) return p;
    const i = p.lastIndexOf(".");
    if (i <= 0) break;
    p = p.slice(0, i);
  }
  return null;
}
function factorUnderMul(
  mulPath: string | null,
  p: string | null
): string | null {
  if (!mulPath || !p) return null;
  const re = new RegExp(
    `^${mulPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.factors\\.\\d+`
  );
  const m = p.match(re);
  return m ? m[0] : null;
}

function nearestAddAtOrAbove(path: string | null): string | null {
  if (!path) return null;
  let p = path;
  while (p && p !== "root") {
    // An Add node path is any path that is the parent of ".terms.<i>"
    // so if current path IS "...terms.<i>", scope is the parent
    const m = p.match(/^(.*)\.terms\.\d+$/);
    if (m) return m[1];

    const i = p.lastIndexOf(".");
    if (i <= 0) break;
    p = p.slice(0, i);
  }
  return "root";
}

function readDropTarget(x: number, y: number) {
  const els = document.elementsFromPoint(x, y) as HTMLElement[];
  if (!els?.length) return null;

  // PASS 1: prefer slots
  for (const el of els) {
    const slot = el.closest("[data-drop-slot='1']") as HTMLElement | null;
    if (slot) {
      return {
        kind: "slot" as const,
        toParentPath: slot.dataset.toParentPath!,
        insertIndex: Number(slot.dataset.insertIndex),
      };
    }
  }

  // PASS 2: otherwise allow combine
  for (const el of els) {
    const combine = el.closest("[data-combine-term='1']") as HTMLElement | null;
    if (combine) {
      return {
        kind: "combine" as const,
        toParentPath: combine.dataset.toParentPath!,
        insertIndex: Number(combine.dataset.insertIndex),
        combineIntoPath: combine.dataset.termPath!,
      };
    }
  }

  return null;
}
type TermSelection = { addPath: string; anchor: number; focus: number } | null;

function selectionRange(sel: TermSelection) {
  if (!sel) return null;
  return {
    lo: Math.min(sel.anchor, sel.focus),
    hi: Math.max(sel.anchor, sel.focus),
  };
}

function readTermHit(
  x: number,
  y: number
): { addPath: string; index: number } | null {
  const els = document.elementsFromPoint(x, y) as HTMLElement[];
  for (const el of els) {
    const term = el.closest("[data-term-path]") as HTMLElement | null;
    if (!term) continue;

    const addPath = term.dataset.toParentPath;
    const idxStr = term.dataset.insertIndex;
    if (!addPath || idxStr == null) continue;

    const index = Number(idxStr);
    if (!Number.isFinite(index)) continue;

    return { addPath, index };
  }
  return null;
}
function ClickWrap({
  children,
  path,
  selectedPath,
  onSelect,
  title,
  setIsDragging,
  setDragFromPath,
  onMove,
  setDragPos,
  dragScopePath,
  interactive = true,
  isDragging,
  scopePath,
  suppressRainbow = false,
}: {
  children: React.ReactNode;
  path: string;
  selectedPath: string | null;
  onSelect: (p: string) => void;
  title?: string;
  setIsDragging?: (v: boolean) => void;
  setDragFromPath?: (p: string | null) => void;
  isDragging?: boolean;
  dragFromPath?: string | null;
  onMove?: (req: MoveReq) => void;
  setDragPos?: (p: { x: number; y: number } | null) => void;
  dragScopePath?: string | null;
  interactive?: boolean;
  scopePath?: string | null;
  suppressRainbow?: boolean;
}) {
  // The Add whose sibling terms we want to hint.
  // If user pinned a scope, use it; otherwise use the Add containing the selection.
  const activeAdd = scopePath ?? nearestAddAtOrAbove(selectedPath);

  // Which term inside that Add contains the selected node?
  const selectedTerm = termUnderAdd(activeAdd, selectedPath);

  // Which term inside that Add contains *this* node?
  const myTerm = termUnderAdd(activeAdd, path);

  // True when this node IS a term wrapper sibling of the selected term.
  const _isSiblingTermHint =
    !!selectedTerm && !!myTerm && myTerm !== selectedTerm && path === myTerm;
  const selDist = distanceToSelected(selectedPath, path);

  // Find the nearest Mul containing the selection
  function nearestMulAtOrAbove(path: string | null): string | null {
    if (!path) return null;
    let p = path;
    while (p && p !== "root") {
      if (/\.factors\.\d+$/.test(p)) {
        return p.replace(/\.factors\.\d+$/, "");
      }
      const i = p.lastIndexOf(".");
      if (i <= 0) break;
      p = p.slice(0, i);
    }
    return null;
  }

  const activeMul = nearestMulAtOrAbove(selectedPath);
  const selectedFactor = factorUnderMul(activeMul, selectedPath);
  const myFactor = factorUnderMul(activeMul, path);

  const isSiblingFactorHint =
    !!selectedFactor &&
    !!myFactor &&
    myFactor !== selectedFactor &&
    path === myFactor;
  // 🌈 rainbow distance: use the selected chain distance (NOT scope)
  const rainbowDist = suppressRainbow ? null : selDist;

  // pick hues based on rainbowDist
  const hue = rainbowDist === null ? 0 : (210 + rainbowDist * 18) % 360;
  const alpha =
    rainbowDist === null ? 0 : Math.max(0.06, 0.25 - rainbowDist * 0.04);
  const outlineAlpha =
    rainbowDist === null ? 0 : Math.max(0.25, 0.85 - rainbowDist * 0.12);

  const movableUnderCursor = nearestTermPath(path) ?? nearestMovablePath(path);

  // ✅ if a scope is locked, only allow dragging movables inside it
  const scopedMovable =
    dragScopePath && movableUnderCursor
      ? isAncestor(dragScopePath, movableUnderCursor)
        ? movableUnderCursor
        : null
      : movableUnderCursor;

  // keep your existing "lock drag to selection" behavior too
  const movable = scopedMovable; // ✅ allow starting drags anywhere in scope

  const canDrag = interactive && !!movable;

  return (
    <span
      className="ast-node"
      title={title}
      onPointerDown={(e) => {
        if (!interactive) return;

        e.preventDefault();
        e.stopPropagation(); // important so parent wrappers don't interfere

        // ✅ if already dragging, ignore new pointer downs
        if (isDragging) return;

        // ✅ allow selection (and scope changes) only when NOT dragging

        if (!canDrag || !movable) {
          // allow selection even if this node isn't draggable
          onSelect(path);
          return;
        }

        const startX = e.clientX;
        const startY = e.clientY;
        const pointerId = e.pointerId;
        let dragging = false;

        const el = e.currentTarget as HTMLElement;
        try {
          el.setPointerCapture(pointerId);
        } catch {}

        const onMoveWin = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return;

          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;

          // always track mouse position so you can SEE if pointermove works
          setDragPos?.({ x: ev.clientX, y: ev.clientY });

          if (!dragging && Math.hypot(dx, dy) > 4) {
            dragging = true;
            setIsDragging?.(true);
            setDragFromPath?.(movable);
            setGlobalCursorDragging(true);
          }
        };

        const finish = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return;

          window.removeEventListener("pointermove", onMoveWin, true);
          window.removeEventListener("pointerup", onUpWin, true);
          window.removeEventListener("pointercancel", onCancelWin, true);

          try {
            el.releasePointerCapture(pointerId);
          } catch {}

          if (dragging) {
            debugDropTarget(ev.clientX, ev.clientY);
            const drop = readDropTarget(ev.clientX, ev.clientY);

            if (drop) {
              dbg("MOVE REQ", {
                fromPath: movable,
                toParentPath: drop.toParentPath,
                insertIndex: drop.insertIndex,
                combineIntoPath:
                  drop.kind === "combine" ? drop.combineIntoPath : undefined,
              });
              dbg("[UI drag] movable chosen =", movable);
              onMove?.({
                fromPath: movable,
                toParentPath: drop.toParentPath,
                insertIndex: drop.insertIndex,
                ...(drop.kind === "combine"
                  ? { combineIntoPath: drop.combineIntoPath }
                  : {}),
              });
            }
          } else {
            onSelect(path);
          }

          endDrag(setIsDragging, setDragFromPath);
          setDragPos?.(null);
        };

        const onUpWin = (ev: PointerEvent) => finish(ev);
        const onCancelWin = (ev: PointerEvent) => finish(ev);

        window.addEventListener("pointermove", onMoveWin, true);
        window.addEventListener("pointerup", onUpWin, true);
        window.addEventListener("pointercancel", onCancelWin, true);
      }}
      style={{
        display: "inline-block",
        padding: "2px 4px",
        borderRadius: 8,
        cursor: interactive ? "pointer" : "default",
        userSelect: "none",

        // fill ONLY the selection chain with rainbow tint (or only selDist===0 if you want)
        background:
          rainbowDist !== null
            ? `hsla(${hue}, 100%, 70%, ${alpha})`
            : "transparent",

        // rainbow border on selection chain
        boxShadow:
          rainbowDist !== null
            ? `0 0 0 2px hsla(${hue}, 90%, 45%, ${outlineAlpha})`
            : isSiblingFactorHint
            ? `0 0 0 1px rgba(80,80,80,0.15)` // optional: faint scope outline
            : "none",
      }}
    >
      {children}
    </span>
  );
}

function nearestMovableAtOrAbove(path: string | null): string | null {
  if (!path) return null;
  let p = path;
  while (p && p !== "root") {
    if (/\.(terms)\.\d+$/.test(p)) return p;
    if (/\.(factors)\.\d+$/.test(p)) return p;
    const i = p.lastIndexOf(".");
    if (i <= 0) break;
    p = p.slice(0, i);
  }
  return null;
}
function nearestMovablePath(path: string): string | null {
  let p = path;
  while (p && p !== "root") {
    // ✅ prefer moving whole additive terms
    if (/\.(terms)\.\d+$/.test(p)) return p;

    // optional fallback: allow factor dragging only if not inside a term
    if (/\.(factors)\.\d+$/.test(p)) return p;

    const i = p.lastIndexOf(".");
    if (i <= 0) break;
    p = p.slice(0, i);
  }
  return null;
}
function depth(path: string) {
  return path.split(".").length; // "root.terms.0" -> 3 (ish)
}

function isAncestor(ancestor: string, node: string) {
  return node === ancestor || node.startsWith(ancestor + ".");
}

// 0 = selected node, 1 = parent, 2 = grandparent, ...
function distanceToSelected(selectedPath: string | null, path: string) {
  if (!selectedPath) return null;
  if (!isAncestor(path, selectedPath)) return null;
  return depth(selectedPath) - depth(path);
}

export default function ExprView({
  expr,
  selectedPath,
  onSelect,
  onMove,
  path = "root",
  isDragging,
  setIsDragging,
  dragFromPath,
  setDragFromPath,
  dragPos,
  setDragPos,
  interactive = true,
  dragScopePath,
  setDragScopePath,
  scopePath: scopePathProp,
  suppressLeadingNeg = false,
  insideGroup = false, // ✅ default
  termSelection,
  setTermSelection,
}: Props) {
  // ✅ visual scope only when user pinned it (clicking an Add)
  const scopePath = scopePathProp ?? dragScopePath;

  // ✅ drag constraint scope:
  // - if pinned, use pinned
  // - else, use the Add containing the thing we’re dragging (or the selection if not dragging)
  const constraintScope =
    dragScopePath ?? nearestAddAtOrAbove(dragFromPath ?? selectedPath);
  const wrap = (
    node: React.ReactNode,
    p: string,
    title?: string,
    suppressRainbow?: boolean
  ) => (
    <ClickWrap
      path={p}
      selectedPath={selectedPath}
      onSelect={onSelect}
      onMove={onMove}
      title={title}
      setIsDragging={setIsDragging}
      setDragFromPath={setDragFromPath}
      setDragPos={setDragPos} // ✅ add this
      isDragging={isDragging}
      dragFromPath={dragFromPath} // ✅ ADD (optional but consistent)
      interactive={interactive}
      dragScopePath={constraintScope}
      scopePath={scopePath}
      suppressRainbow={!!suppressRainbow}
    >
      {node}
    </ClickWrap>
  );

  switch (expr.type) {
    case "Number":
      return wrap(
        <MathTex tex={`${expr.value}`} title={`Number(${expr.value})`} />,
        path
      );

    case "Var":
      return wrap(
        <MathTex tex={expr.name} title={`Var(${expr.name})`} />,
        path
      );

    case "Neg":
      return wrap(
        <span>
          {!suppressLeadingNeg ? <MathTex tex="-" /> : null}
          <ExprView
            expr={expr.expr}
            selectedPath={selectedPath}
            onSelect={onSelect}
            onMove={onMove}
            path={`${path}.expr`}
            isDragging={isDragging}
            setIsDragging={setIsDragging}
            dragFromPath={dragFromPath}
            setDragFromPath={setDragFromPath}
            interactive={interactive}
            dragPos={dragPos}
            setDragPos={setDragPos}
            scopePath={scopePath}
            suppressLeadingNeg={false}
            termSelection={termSelection}
            setTermSelection={setTermSelection}
          />
        </span>,
        path,
        "Neg",
        true
      );
    case "Group": {
      // ✅ collapse nested Group(Group(...)) into a single pair of parentheses
      let inner = expr.expr;
      let innerPath = `${path}.expr`;

      while (inner.type === "Group") {
        inner = inner.expr;
        innerPath = `${innerPath}.expr`;
      }

      return wrap(
        <span>
          <MathTex tex="(" />
          <ExprView
            expr={inner}
            selectedPath={selectedPath}
            onSelect={onSelect}
            onMove={onMove}
            path={innerPath}
            isDragging={isDragging}
            setIsDragging={setIsDragging}
            dragFromPath={dragFromPath}
            setDragFromPath={setDragFromPath}
            interactive={interactive}
            dragPos={dragPos}
            setDragPos={setDragPos}
            scopePath={scopePath}
            insideGroup={true}
            termSelection={termSelection}
            setTermSelection={setTermSelection}
          />
          <MathTex tex=")" />
        </span>,
        path,
        "Group"
      );
    }
    case "Mul": {
      const parts = expr.factors.map((f, i) => (
        <React.Fragment key={i}>
          {i > 0 ? (
            <span style={{ padding: "0 2px", opacity: 0.6 }}>
              <MathTex tex="\cdot" />
            </span>
          ) : null}
          <ExprView
            expr={f}
            selectedPath={selectedPath}
            onSelect={onSelect}
            onMove={onMove}
            path={`${path}.factors.${i}`}
            isDragging={isDragging}
            setIsDragging={setIsDragging}
            dragFromPath={dragFromPath}
            setDragFromPath={setDragFromPath}
            interactive={interactive}
            dragPos={dragPos}
            setDragPos={setDragPos}
            scopePath={scopePath}
            termSelection={termSelection}
            setTermSelection={setTermSelection}
          />
        </React.Fragment>
      ));
      return wrap(<span>{parts}</span>, path, "Mul");
    }

    case "Add": {
      // figure out which Add we're dragging inside, and which term index
      const m = dragFromPath?.match(/^(.*)\.terms\.(\d+)$/);
      const dragParentPath = m?.[1] ?? null;
      const fromIndex = m ? Number(m[2]) : null;

      // only show pills for the Add that actually contains the dragged term
      const draggingTerm = !!dragFromPath && /\.terms\.\d+$/.test(dragFromPath);
      const canDropHere =
        interactive &&
        !!isDragging &&
        draggingTerm &&
        (!dragScopePath || isAncestor(dragScopePath, path));
      const isSameAdd = dragParentPath === path; // ✅ used for no-op hiding

      const dropSlot = (insertIndex: number) => {
        if (!canDropHere) return null;

        if (isSameAdd && fromIndex !== null) {
          if (insertIndex === fromIndex) return null;
          if (insertIndex === fromIndex + 1) return null;
        }

        return (
          <span
            key={`slot-${insertIndex}`}
            style={{
              display: "inline-block",
              width: 0, // ✅ takes no horizontal space
              position: "relative", // ✅ anchor for absolute pill
              height: "1em",
              verticalAlign: "-0.15em",
              zIndex: 9999, // ✅
            }}
          >
            <span
              data-drop-slot="1"
              data-to-parent-path={path}
              data-insert-index={insertIndex}
              style={{
                display: "block",
                position: "absolute",
                left: 0,
                top: "50%",
                transform: "translate(-50%, -50%)",
                width: 18,
                height: 32,
                borderRadius: 6,
                background: "rgb(240,240,235)",
                border: "1px solid rgb(200,200,190)",
                boxShadow: "0 1px 2px rgba(0,0,0,0.25)",
                pointerEvents: "auto",
                zIndex: 9999,
              }}
              title="Drop here"
            />
          </span>
        );
      };

      const parts: React.ReactNode[] = [];
      parts.push(dropSlot(0));

      expr.terms.forEach((t, i) => {
        const termPath = `${path}.terms.${i}`;
        const isNegTerm = t.type === "Neg";

        // choose the displayed sign between terms
        const signTex =
          i === 0 ? (isNegTerm ? "-" : null) : isNegTerm ? "-" : "+";

        parts.push(
          <React.Fragment key={`term-${i}`}>
            {signTex ? (
              <span
                onPointerDown={(e) => {
                  if (!interactive) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onSelect(path); // ✅ select the Add node, not the term
                }}
                style={{
                  padding: "0 6px",
                  opacity: 0.7,
                  display: "inline-block",
                }}
                title="Add"
              >
                <MathTex tex={signTex} />
              </span>
            ) : null}

            {(() => {
              const sel = termSelection ?? null;
              const r = selectionRange(sel);
              const isSelectedTerm =
                !!r && sel?.addPath === path && i >= r.lo && i <= r.hi;

              return (
                <span
                  data-combine-term="1"
                  data-term-path={termPath}
                  data-to-parent-path={path}
                  data-insert-index={i}
                  title="Drop on term to combine (Shift+drag to highlight terms)"
                  onPointerDown={(e) => {
                    if (!interactive) return;

                    // ✅ Shift+drag = highlight multiple terms
                    if (e.shiftKey && setTermSelection) {
                      e.preventDefault();
                      e.stopPropagation();

                      const pointerId = e.pointerId;
                      setTermSelection({ addPath: path, anchor: i, focus: i });

                      const onMove = (ev: PointerEvent) => {
                        if (ev.pointerId !== pointerId) return;
                        const hit = readTermHit(ev.clientX, ev.clientY);
                        if (!hit) return;
                        if (hit.addPath !== path) return; // keep selection inside this Add
                        setTermSelection({
                          addPath: path,
                          anchor: i,
                          focus: hit.index,
                        });
                      };

                      const finish = (ev: PointerEvent) => {
                        if (ev.pointerId !== pointerId) return;
                        window.removeEventListener("pointermove", onMove, true);
                        window.removeEventListener("pointerup", onUp, true);
                        window.removeEventListener(
                          "pointercancel",
                          onCancel,
                          true
                        );
                      };

                      const onUp = (ev: PointerEvent) => finish(ev);
                      const onCancel = (ev: PointerEvent) => finish(ev);

                      window.addEventListener("pointermove", onMove, true);
                      window.addEventListener("pointerup", onUp, true);
                      window.addEventListener("pointercancel", onCancel, true);
                    }

                    // else: do nothing here -> ClickWrap inside ExprView handles normal drag/move/select
                  }}
                  style={{
                    display: "inline-block",
                    borderRadius: 10,
                    padding: "1px 2px",
                    background: isSelectedTerm
                      ? "rgba(255, 230, 120, 0.75)"
                      : "transparent",
                  }}
                >
                  <ExprView
                    expr={t}
                    selectedPath={selectedPath}
                    onSelect={onSelect}
                    onMove={onMove}
                    isDragging={isDragging}
                    setIsDragging={setIsDragging}
                    dragFromPath={dragFromPath}
                    setDragFromPath={setDragFromPath}
                    path={termPath}
                    interactive={interactive}
                    dragPos={dragPos}
                    setDragPos={setDragPos}
                    scopePath={scopePath}
                    suppressLeadingNeg={isNegTerm}
                    termSelection={termSelection}
                    setTermSelection={setTermSelection}
                  />
                </span>
              );
            })()}
          </React.Fragment>
        );

        parts.push(dropSlot(i + 1));
      });
      return (
        <ClickWrap
          path={path}
          selectedPath={selectedPath}
          onSelect={(p) => {
            onSelect(p);
            // ✅ if user clicked THIS Add, lock scope to it
            if (p === path) setDragScopePath?.(path);
          }}
          title="Add"
          setIsDragging={setIsDragging}
          setDragFromPath={setDragFromPath}
          setDragPos={setDragPos}
          interactive={interactive}
          isDragging={isDragging} // ✅ ADD
          dragScopePath={constraintScope}
          scopePath={scopePath}
          suppressRainbow={insideGroup}
        >
          <span>{parts}</span>
        </ClickWrap>
      );
    }
  }
}

function debugDropTarget(x: number, y: number) {
  const els = document.elementsFromPoint(x, y) as HTMLElement[];
  const max = Math.min(els.length, 12);

  const summarize = (el: HTMLElement) => {
    const ds = el.dataset;
    const rect = el.getBoundingClientRect?.();
    const keyAttrs: Record<string, string | undefined> = {
      tag: el.tagName,
      class: el.className,
      id: el.id,
      "data-drop-slot": ds.dropSlot,
      "data-combine-term": ds.combineTerm,
      "data-term-path": ds.termPath,
      "data-to-parent-path": ds.toParentPath,
      "data-insert-index": ds.insertIndex,
    };

    // nearest relevant ancestors
    const slot = el.closest?.("[data-drop-slot='1']") as HTMLElement | null;
    const combine = el.closest?.(
      "[data-combine-term='1']"
    ) as HTMLElement | null;

    return {
      keyAttrs,
      rect: rect
        ? {
            left: Math.round(rect.left),
            top: Math.round(rect.top),
            w: Math.round(rect.width),
            h: Math.round(rect.height),
          }
        : null,
      nearest: {
        slot: slot
          ? {
              toParentPath: slot.dataset.toParentPath,
              insertIndex: slot.dataset.insertIndex,
            }
          : null,
        combine: combine
          ? {
              termPath: combine.dataset.termPath,
              toParentPath: combine.dataset.toParentPath,
              insertIndex: combine.dataset.insertIndex,
            }
          : null,
      },
      computed: (() => {
        try {
          const cs = window.getComputedStyle(el);
          return {
            pointerEvents: cs.pointerEvents,
            zIndex: cs.zIndex,
            position: cs.position,
          };
        } catch {
          return null;
        }
      })(),
    };
  };

  console.groupCollapsed(
    `%cDROP DEBUG @ (${x}, ${y}) — ${els.length} elements`,
    "color:#0b5; font-weight:700;"
  );

  // show top of stack
  for (let i = 0; i < max; i++) {
    const el = els[i];
    dbg(`#${i}`, summarize(el));
  }

  // show what readDropTarget would choose (both orders)
  const firstSlot = els
    .map((e) => e.closest?.("[data-drop-slot='1']") as HTMLElement | null)
    .find(Boolean);
  const firstCombine = els
    .map((e) => e.closest?.("[data-combine-term='1']") as HTMLElement | null)
    .find(Boolean);

  dbg("firstCombine:", firstCombine ? summarize(firstCombine) : null);
  dbg("firstSlot:", firstSlot ? summarize(firstSlot) : null);

  console.groupEnd();
}
