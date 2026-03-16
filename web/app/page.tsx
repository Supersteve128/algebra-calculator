"use client";

import React, { useRef, useState, useEffect } from "react";
import ExprView from "./ast/ExprView";
import { add, mul, neg, group, num, v, type Expr } from "./ast/nodes";
import { applyMove, type MoveReq } from "./ast/move";
import { distribute, canDistribute } from "./ast/move"; // or wherever you put it
import { dbg } from "./debug";

type TermSelection = {
  addPath: string; // path of the Add node, e.g. "root" or "root.terms.0.expr"
  anchor: number; // index where drag started
  focus: number; // index currently under pointer
} | null;

function selectionRange(sel: TermSelection): { lo: number; hi: number } | null {
  if (!sel) return null;
  const lo = Math.min(sel.anchor, sel.focus);
  const hi = Math.max(sel.anchor, sel.focus);
  return { lo, hi };
}

function asTopAdd(e: Expr): Expr {
  return e.type === "Add" ? e : { type: "Add", terms: [e] };
}

function unwrapTopAdd(e: Expr): Expr {
  // optional: keep stored expr “clean”
  if (e.type === "Add" && e.terms.length === 1) return e.terms[0];
  return e;
}

type Step = {
  id: string;
  label: string;
  expr: Expr;
};
function isNoOpDrop(req: MoveReq) {
  // ✅ combining is never a no-op
  if (req.combineIntoPath) return false;

  const m = req.fromPath.match(/^(.*)\.terms\.(\d+)$/);
  if (!m) return false;

  const fromParentPath = m[1];
  const fromIndex = Number(m[2]);

  if (req.toParentPath !== fromParentPath) return false;

  return req.insertIndex === fromIndex || req.insertIndex === fromIndex + 1;
}

// very small deep-equals for your Expr tree
function exprEqual(a: Expr, b: Expr): boolean {
  if (a === b) return true;
  if (a.type !== b.type) return false;

  switch (a.type) {
    case "Number":
      return b.type === "Number" && a.value === b.value;
    case "Var":
      return b.type === "Var" && a.name === b.name;
    case "Neg":
      return b.type === "Neg" && exprEqual(a.expr, b.expr);
    case "Group":
      return b.type === "Group" && exprEqual(a.expr, b.expr);
    case "Add":
      return (
        b.type === "Add" &&
        a.terms.length === b.terms.length &&
        a.terms.every((t, i) => exprEqual(t, b.terms[i]!))
      );
    case "Mul":
      return (
        b.type === "Mul" &&
        a.factors.length === b.factors.length &&
        a.factors.every((f, i) => exprEqual(f, b.factors[i]!))
      );
  }
}

export default function Page() {
  const initialExpr: Expr = add(
    mul(num(2), group(add(v("x"), num(3)))),
    neg(v("x"))
  );

  // ✅ history instead of single expr
  const [steps, setSteps] = useState<Step[]>(() => [
    { id: "0", label: "Start", expr: initialExpr },
  ]);

  const exprRaw = steps[steps.length - 1].expr;
  const expr = asTopAdd(exprRaw);
  const [isDragging, setIsDragging] = useState(false);
  const [dragFromPath, setDragFromPath] = useState<string | null>(null);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [dragScopePath, setDragScopePath] = useState<string | null>(null);
  const distInfo = canDistribute(expr, selectedPath, dragScopePath);

  const [distArmed, setDistArmed] = useState(false);
  const distTimerRef = useRef<number | null>(null);
  React.useEffect(() => {
    const log = (label: string) => {
      dbg(label, {
        bodyDragging: document.body.classList.contains("dragging"),
        cursor: getComputedStyle(document.body).cursor,
      });
    };

    const onDragStart = () => log("window dragstart");
    const onDragOver = () => log("window dragover");
    const onDrop = () => log("window drop");
    const onDragEnd = () => log("window dragend");

    window.addEventListener("dragstart", onDragStart, true);
    window.addEventListener("dragover", onDragOver, true);
    window.addEventListener("drop", onDrop, true);
    window.addEventListener("dragend", onDragEnd, true);

    return () => {
      window.removeEventListener("dragstart", onDragStart, true);
      window.removeEventListener("dragover", onDragOver, true);
      window.removeEventListener("drop", onDrop, true);
      window.removeEventListener("dragend", onDragEnd, true);
    };
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const box = boxRef.current;
      if (!box) return;

      // if click is OUTSIDE the AST box -> clear selection
      if (!box.contains(e.target as Node)) {
        setSelectedPath(null);
        setDragScopePath(null);
      }
    };

    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const pushStep = (label: string, nextExpr: Expr) => {
    setSteps((prev) => [
      ...prev,
      { id: String(prev.length), label, expr: nextExpr },
    ]);
  };

  const revertTo = (index: number) => {
    setSteps((prev) => prev.slice(0, index + 1));
    setSelectedPath(null);
    setIsDragging(false);
    setDragFromPath(null);
  };

  return (
    <main
      style={{
        maxWidth: 900,
        margin: "32px auto",
        padding: 16,
        fontFamily: "system-ui",
      }}
    >
      <h1 style={{ margin: 0 }}>Clickable AST Renderer</h1>

      {isDragging && dragFromPath && dragPos && (
        <div
          style={{
            position: "fixed",
            left: dragPos.x + 12,
            top: dragPos.y + 12,
            pointerEvents: "none",
            zIndex: 999999,
            padding: "6px 10px",
            borderRadius: 12,
            border: "1px solid rgba(0,0,0,0.15)",
            background: "white",
            boxShadow: "0 8px 24px rgba(0,0,0,0.15)",
            fontSize: 22,
            lineHeight: 1.2,
          }}
        >
          dragging {dragFromPath}
        </div>
      )}
      {/* TOP: current expression */}
      <div
        style={{
          marginTop: 16,
          padding: 16,
          border: "1px solid #e8e8e8",
          borderRadius: 16,
          background: "white",
          fontSize: 28,
          lineHeight: 1.6,
        }}
        ref={boxRef}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) setSelectedPath(null);
        }}
      >
        <ExprView
          expr={expr}
          selectedPath={selectedPath}
          onSelect={setSelectedPath}
          onMove={(req: MoveReq) => {
            dbg("[PARENT onMove] ENTER", req);

            setSteps((prev) => {
              dbg("[PARENT setSteps] ENTER", {
                req,
                stepsLen: prev.length,
                lastExprType: prev[prev.length - 1]?.expr?.type,
              });

              if (isNoOpDrop(req)) {
                dbg("[PARENT] NO-OP DROP, ignoring", req);
                return prev;
              }

              const curRaw = prev[prev.length - 1].expr;
              const cur = asTopAdd(curRaw);

              dbg("[PARENT] calling applyMove with", {
                req,
                cur,
              });

              const next = applyMove(cur, req);

              dbg("[PARENT] applyMove returned", {
                changedByRef: next !== cur,
                deepEqual: exprEqual(next, cur),
                next,
              });

              if (exprEqual(next, cur)) {
                dbg("[PARENT] no structural change; not pushing step");
                return prev;
              }

              const nextRaw = unwrapTopAdd(next);
              const newSteps = [
                ...prev,
                { id: String(prev.length), label: "Move", expr: nextRaw },
              ];

              dbg("[PARENT] pushed step", {
                newLen: newSteps.length,
                label: "Move",
              });

              return newSteps;
            });
          }}
          isDragging={isDragging}
          setIsDragging={setIsDragging}
          dragPos={dragPos}
          setDragPos={setDragPos}
          dragFromPath={dragFromPath}
          setDragFromPath={setDragFromPath}
          interactive={true}
          dragScopePath={dragScopePath}
          setDragScopePath={setDragScopePath}
        />
      </div>

      {distInfo ? (
        <div style={{ marginTop: 12, display: "flex", gap: 10 }}>
          <button
            onPointerDown={(e) => {
              e.preventDefault();
            }}
            onPointerUp={() => {
              setSteps((prev) => {
                const curRaw = prev[prev.length - 1].expr;
                const cur = asTopAdd(curRaw);

                const next = distribute(cur, selectedPath, dragScopePath);
                if (exprEqual(next, cur)) return prev;

                const nextRaw = unwrapTopAdd(next);
                return [
                  ...prev,
                  {
                    id: String(prev.length),
                    label: "Distribute",
                    expr: nextRaw,
                  },
                ];
              });

              setSelectedPath(null);
              setDragScopePath(null);
            }}
            onPointerCancel={() => {
              if (distTimerRef.current) clearTimeout(distTimerRef.current);
              distTimerRef.current = null;
              setDistArmed(false);
            }}
            style={{
              padding: "10px 14px",
              borderRadius: 12,
              border: "1px solid #e2e2e2",
              background: distArmed ? "#f3f3f3" : "white", // optional feedback
              cursor: "pointer",
              fontSize: 14,
            }}
          >
            Distribute
          </button>
        </div>
      ) : null}
      {/* Selected path */}
      {/* <div
        style={{
          marginTop: 12,
          padding: 12,
          borderRadius: 12,
          background: "#fafafa",
          border: "1px solid #eee",
        }}
      >
        <div style={{ fontSize: 12, opacity: 0.7 }}>Selected path</div>
        <div style={{ fontFamily: "ui-monospace, Menlo, Monaco, monospace" }}>
          {selectedPath ?? "—"}
        </div>
      </div> */}

      {/* STEPS LIST */}
      {/* STEPS LIST */}
      <div style={{ marginTop: 18 }}>
        <div style={{ fontSize: 16, opacity: 0.8, marginBottom: 10 }}>
          Steps (click to revert)
        </div>

        {/* scroll container so history doesn't eat the page */}
        <div
          style={{
            maxHeight: 320, // ✅ adjust to taste (260–420)
            overflowY: "auto",
            paddingRight: 8, // keeps scrollbar from touching content
            display: "grid",
            gap: 8, // space between rows
          }}
        >
          {steps.map((s, i) => (
            <div
              key={s.id}
              onClick={() => revertTo(i)}
              title="Click to revert to this step"
              style={{
                cursor: "pointer",
                padding: "8px 12px", // ✅ smaller
                border: "1px solid #eee", // ✅ lighter
                borderRadius: 10, // ✅ smaller radius
                background: "#fafafa", // ✅ softer background
                transition: "background 120ms ease, border-color 120ms ease",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLDivElement).style.background =
                  "#f3f3f3";
                (e.currentTarget as HTMLDivElement).style.borderColor =
                  "#e2e2e2";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLDivElement).style.background =
                  "#fafafa";
                (e.currentTarget as HTMLDivElement).style.borderColor = "#eee";
              }}
            >
              <div style={{ fontSize: 12, opacity: 0.65, marginBottom: 6 }}>
                Step {i} · {s.label}
              </div>

              {/* compact, read-only preview */}
              <div style={{ fontSize: 18, lineHeight: 1.35, opacity: 0.9 }}>
                <ExprView
                  expr={s.expr}
                  selectedPath={null}
                  onSelect={() => {}}
                  isDragging={false}
                  setIsDragging={() => {}}
                  dragFromPath={null}
                  setDragFromPath={() => {}}
                  interactive={false}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
