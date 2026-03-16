// web/app/ast/path.ts
import type { Expr } from "./nodes";

export type PathInfo = {
    node: Expr;
    parent: Expr | null;
    keyInParent: string | null;
    indexInParent: number | null;
};

function getExprChildren(node: Expr, key: "terms" | "factors"): Expr[] | null {
  if (key === "terms" && node.type === "Add") return node.terms;
  if (key === "factors" && node.type === "Mul") return node.factors;
  return null;
}

function getExprChild(node: Expr): Expr | null {
  if (node.type === "Neg" || node.type === "Group") return node.expr;
  return null;
}

export function getNodeAtPath(expr: Expr, path: string): PathInfo | null {
  // path looks like: "root.terms.0.factors.1.expr"
  const parts = path.split(".").filter(Boolean);
  if (parts.length === 0 || parts[0] !== "root") return null;

  let node: Expr = expr;
  let parent: Expr | null = null;
  let keyInParent: string | null = null;
  let indexInParent: number | null = null;

  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i];
    parent = node;

    // We support the exact structure you use in ExprView:
    // Add: .terms.<i>
    // Mul: .factors.<i>
    // Neg/Group: .expr
    if (seg === "terms" || seg === "factors") {
      const arr = getExprChildren(node, seg);
      if (!Array.isArray(arr)) return null;

      const nextSeg = parts[i + 1];
      const j = Number(nextSeg);
      if (Number.isNaN(j)) return null;

      keyInParent = seg;
      indexInParent = j;

      const child = arr[j];
      if (!child) return null;

      node = child as Expr;
      i++; // skip index segment
      continue;
    }

    if (seg === "expr") {
      const child = getExprChild(node);
      if (!child) return null;

      keyInParent = "expr";
      indexInParent = null;

      node = child as Expr;
      continue;
    }

    // If you ever add more shapes, extend here.
    return null;
  }

  return { node, parent, keyInParent, indexInParent };
}

export function listChildren(
  node: Expr
): { label: string; pathSuffix: string }[] {
  switch (node.type) {
    case "Number":
    case "Var":
      return [];

    case "Neg":
    case "Group":
      return [{ label: "expr", pathSuffix: "expr" }];

    case "Mul":
      return node.factors.map((f, i) => ({
        label: `factors[${i}] · ${short(f)}`,
        pathSuffix: `factors.${i}`,
      }));

    case "Add":
      return node.terms.map((t, i) => ({
        label: `terms[${i}] ${i === 0 ? "" : "+"} ${short(t)}`.trim(),
        pathSuffix: `terms.${i}`,
      }));
  }
}

export function short(node: Expr): string {
  switch (node.type) {
    case "Number":
      return String(node.value);
    case "Var":
      return node.name;
    case "Neg":
      return `-(…)`;
    case "Group":
      return `(…)`;
    case "Mul":
      return `Mul(${node.factors.length})`;
    case "Add":
      return `Add(${node.terms.length})`;
  }
}

export function getByPath(expr: Expr, path: string): Expr | null {
  return getNodeAtPath(expr, path)?.node ?? null;
}
export function setByPath(expr: Expr, path: string, newNode: Expr): Expr {
  if (path === "root") return newNode;

  const parts = path.split(".").slice(1); // drop "root"
  return setRec(expr, parts, newNode);

  function setRec(node: Expr, p: string[], v: Expr): Expr {
    if (p.length === 0) return v;

    const [head, ...rest] = p;

    if (head === "expr") {
      if (node.type !== "Neg" && node.type !== "Group") return node;
      return { ...node, expr: setRec(node.expr, rest, v) };
    }

    if (head === "terms") {
      if (node.type !== "Add") return node;
      const idx = Number(rest[0]);
      if (!Number.isFinite(idx) || idx < 0 || idx >= node.terms.length)
        return node;

      const nextRest = rest.slice(1);
      const terms = node.terms.slice();
      terms[idx] = setRec(terms[idx], nextRest, v);
      return { ...node, terms };
    }

    if (head === "factors") {
      if (node.type !== "Mul") return node;
      const idx = Number(rest[0]);
      if (!Number.isFinite(idx) || idx < 0 || idx >= node.factors.length)
        return node;

      const nextRest = rest.slice(1);
      const factors = node.factors.slice();
      factors[idx] = setRec(factors[idx], nextRest, v);
      return { ...node, factors };
    }

    return node;
  }
}
