import { dbg } from "../debug";
import type { Expr } from "./nodes";
import { num } from "./nodes";
import { getByPath, setByPath } from "./path";
import {
  simplify,
  lightSimplify,
  normalizeGroups,
  rebuildMul,
  scaleBy,
  splitCoeff,
  exprEq,
} from "./simplify";

dbg("[move.ts] LOADED", { file: "ast/move.ts", time: Date.now() });

export type MoveReq = {
  fromPath: string;
  toParentPath: string;
  insertIndex: number;
  combineIntoPath?: string;
};

/**
 * Router:
 * 1) reorder inside same Add
 * 2) push term into k*(...) => divide by k
 * 3) pull term out of k*(...) => multiply by k
 */
export function applyMove(root: Expr, req: MoveReq): Expr {
  dbg("[applyMove] ENTER", {
    req,
    where: typeof window === "undefined" ? "SERVER" : "BROWSER",
    time: new Date().toISOString(),
    rootType: root.type,
  });

  const r0 = combineLikeTerms(root, req);
  if (r0 !== root) return normalizeGroups(lightSimplify(r0));

  const r1 = moveInAdd(root, req);
  if (r1 !== root) return normalizeGroups(simplify(r1));

  const r2 = pushTermIntoScaledGroup(root, req);
  if (r2 !== root) return normalizeGroups(simplify(r2));

  const r3 = pullTermOutOfScaledGroup(root, req);
  if (r3 !== root) return normalizeGroups(simplify(r3));

  return root;
}

// ---------- existing: reorder only within same Add ----------
export function moveInAdd(root: Expr, req: MoveReq): Expr {
  const fromMatch = req.fromPath.match(/^(.*)\.terms\.(\d+)$/);
  if (!fromMatch) return root;

  const fromParentPath = fromMatch[1];
  const fromIndex = Number(fromMatch[2]);

  const fromParent = getByPath(root, fromParentPath);
  const toParent = getByPath(root, req.toParentPath);

  if (!fromParent || !toParent) return root;
  if (fromParent.type !== "Add" || toParent.type !== "Add") return root;

  // reorder only (same Add)
  if (req.toParentPath !== fromParentPath) return root;

  const terms = [...fromParent.terms];
  if (fromIndex < 0 || fromIndex >= terms.length) return root;

  const [moved] = terms.splice(fromIndex, 1);

  // if removing earlier shifts insertion index down
  const insert =
    req.insertIndex > fromIndex ? req.insertIndex - 1 : req.insertIndex;
  const clamped = Math.max(0, Math.min(insert, terms.length));
  terms.splice(clamped, 0, moved);

  return setByPath(root, fromParentPath, { ...fromParent, terms });
}

function combineLikeTerms(root: Expr, req: MoveReq): Expr {
  dbg("[combineLikeTerms] ENTER", {
    hasCombineIntoPath: !!req.combineIntoPath,
    combineIntoPath: req.combineIntoPath,
    where: typeof window === "undefined" ? "SERVER" : "BROWSER",
  });
  if (!req.combineIntoPath) return root;

  const fromMatch = req.fromPath.match(/^(.*)\.terms\.(\d+)$/);
  const toMatch = req.combineIntoPath.match(/^(.*)\.terms\.(\d+)$/);
  if (!fromMatch || !toMatch) return root;

  const fromAddPath = fromMatch[1];
  const toAddPath = toMatch[1];
  if (fromAddPath !== toAddPath) return root; // ✅ for now: only same Add

  const fromIndex = Number(fromMatch[2]);
  const toIndex = Number(toMatch[2]);
  if (fromIndex === toIndex) return root;

  const addNode = getByPath(root, fromAddPath);
  if (!addNode || addNode.type !== "Add") return root;

  const terms = addNode.terms.slice();
  if (
    fromIndex < 0 ||
    fromIndex >= terms.length ||
    toIndex < 0 ||
    toIndex >= terms.length
  )
    return root;

  const fromTerm = terms[fromIndex];
  const toTerm = terms[toIndex];

  const A = splitCoeff(fromTerm);
  const B = splitCoeff(toTerm);

  dbg("COMBINE DEBUG", {
    fromPath: req.fromPath,
    into: req.combineIntoPath,
    fromTerm,
    toTerm,
    A,
    B,
    baseEq: exprEq(A.base, B.base),
  });
  // only combine if “base” matches
  if (!exprEq(A.base, B.base)) return root;

  const sum = A.coeff + B.coeff;

  // build combined term
  let combined: Expr;
  if (sum === 0) {
    combined = num(0);
  } else {
    combined = scaleBy(A.base, sum); // reuse your scaleBy
  }

  // replace target, remove source (careful with indices)
  terms[toIndex] = combined;
  terms.splice(fromIndex, 1);

  // if fromIndex < toIndex, target shifted left by 1 after splice
  // but since we already assigned before splice, it’s fine.

  return setByPath(root, fromAddPath, { ...addNode, terms });
}

// ---------- NEW: outside -> inside : k*(...) + t  =>  k*(... + t/k) ----------
function pushTermIntoScaledGroup(root: Expr, req: MoveReq): Expr {
  const fromMatch = req.fromPath.match(/^(.*)\.terms\.(\d+)$/);
  if (!fromMatch) return root;

  const outerAddPath = fromMatch[1];
  const fromIndex = Number(fromMatch[2]);

  const outerAdd = getByPath(root, outerAddPath);
  const innerAdd = getByPath(root, req.toParentPath);

  if (!outerAdd || outerAdd.type !== "Add") return root;
  if (!innerAdd || innerAdd.type !== "Add") return root;

  if (req.toParentPath === outerAddPath) return root;

  const mulPath = findNearestMulPath(req.toParentPath);
  if (!mulPath) return root;

  const mulNode = getByPath(root, mulPath);
  if (!mulNode || mulNode.type !== "Mul") return root;

  const k = findNumericCoefficient(mulNode);
  if (k === null || k === 0) return root;

  // ensure that Mul is a term of THIS outer add
  const mulTermMatch = mulPath.match(/^(.*)\.terms\.(\d+)$/);
  if (!mulTermMatch) return root;
  const mulOuterAddPath = mulTermMatch[1];
  if (mulOuterAddPath !== outerAddPath) return root;

  // grab the moved term from the ORIGINAL outer add (for scaling)
  if (fromIndex < 0 || fromIndex >= outerAdd.terms.length) return root;
  const moved = outerAdd.terms[fromIndex];

  // 1) update inner first
  const innerTerms = innerAdd.terms.slice();
  const scaled = scaleBy(moved, 1 / k);
  const idx = Math.max(0, Math.min(req.insertIndex, innerTerms.length));
  innerTerms.splice(idx, 0, scaled);

  let next = root;
  next = setByPath(next, req.toParentPath, { ...innerAdd, terms: innerTerms });

  // 2) NOW remove from the OUTER add using the FRESH tree (so Mul isn't stale)
  const freshOuterAdd = getByPath(next, outerAddPath);
  if (!freshOuterAdd || freshOuterAdd.type !== "Add") return root;

  const freshOuterTerms = freshOuterAdd.terms.slice();
  if (fromIndex < 0 || fromIndex >= freshOuterTerms.length) return root;
  freshOuterTerms.splice(fromIndex, 1);

  next = setByPath(next, outerAddPath, {
    ...freshOuterAdd,
    terms: freshOuterTerms,
  });
  return next;
}

// ---------- NEW: inside -> outside : k*(... + t + ...)  =>  k*(...) + k*t ----------
function pullTermOutOfScaledGroup(root: Expr, req: MoveReq): Expr {
  const fromMatch = req.fromPath.match(/^(.*)\.terms\.(\d+)$/);
  if (!fromMatch) return root;

  const innerAddPath = fromMatch[1];
  const fromIndex = Number(fromMatch[2]);

  const innerAdd = getByPath(root, innerAddPath);
  if (!innerAdd || innerAdd.type !== "Add") return root;

  // find enclosing Mul
  const mulPath = findNearestMulPath(innerAddPath);
  if (!mulPath) return root;

  const mulNode = getByPath(root, mulPath);
  if (!mulNode || mulNode.type !== "Mul") return root;

  const k = findNumericCoefficient(mulNode);
  if (k === null || k === 0) return root;

  // outer add is the parent that contains this Mul as a term
  const mulTermMatch = mulPath.match(/^(.*)\.terms\.(\d+)$/);
  if (!mulTermMatch) return root;

  const outerAddPath = mulTermMatch[1];

  // only allow dropping onto that outer Add
  if (req.toParentPath !== outerAddPath) return root;

  // ---- 1) remove from inner FIRST (while the path is valid) ----
  if (fromIndex < 0 || fromIndex >= innerAdd.terms.length) return root;

  const moved = innerAdd.terms[fromIndex];
  const newInnerTerms = innerAdd.terms.slice();
  newInnerTerms.splice(fromIndex, 1);

  let next = root;
  next = setByPath(next, innerAddPath, { ...innerAdd, terms: newInnerTerms });

  // ---- 2) insert into outer using the FRESH tree (so we keep updated Mul) ----
  const freshOuterAdd = getByPath(next, outerAddPath);
  if (!freshOuterAdd || freshOuterAdd.type !== "Add") return root;

  const outerTerms = freshOuterAdd.terms.slice();
  const scaled = scaleBy(moved, k);

  const idx = Math.max(0, Math.min(req.insertIndex, outerTerms.length));
  outerTerms.splice(idx, 0, scaled);

  next = setByPath(next, outerAddPath, { ...freshOuterAdd, terms: outerTerms });
  return next;
}
// ---------- helpers ----------

function findNumericCoefficient(
  m: Extract<Expr, { type: "Mul" }>
): number | null {
  for (const f of m.factors) {
    if (f.type === "Number") return f.value;
  }
  return null;
}

function nearestAddLikeAncestor(
  root: Expr,
  p: string | null
): { kind: "Add"; path: string } | { kind: "GroupAdd"; path: string } | null {
  if (!p) return null;
  let cur = p;

  while (cur && cur !== "root") {
    const n = getByPath(root, cur);

    if (n?.type === "Add") return { kind: "Add", path: cur };
    if (n?.type === "Group" && n.expr?.type === "Add")
      return { kind: "GroupAdd", path: cur };

    const i = cur.lastIndexOf(".");
    if (i <= 0) break;
    cur = cur.slice(0, i);
  }
  return null;
}
function nearestMulFactorInfo(
  p: string | null
): { mulPath: string; factorIndex: number } | null {
  if (!p) return null;
  let cur = p;
  while (cur && cur !== "root") {
    const m = cur.match(/^(.*)\.factors\.(\d+)$/);
    if (m) return { mulPath: m[1], factorIndex: Number(m[2]) };
    const i = cur.lastIndexOf(".");
    if (i <= 0) break;
    cur = cur.slice(0, i);
  }
  return null;
}

// ---------- DISTRIBUTE ----------
export function canDistribute(
  root: Expr,
  selectedPath: string | null,
  pinnedScopePath: string | null
) {
  const focus = pinnedScopePath ?? selectedPath;
  if (!focus) return null;

  // 1) find the inside add (either Add directly, or Group(Add))
  const addLike = nearestAddLikeAncestor(root, focus);
  if (!addLike) return null;

  // 2) find enclosing Mul factor
  const factorInfo = nearestMulFactorInfo(addLike.path);
  if (!factorInfo) return null;

  const mulNode = getByPath(root, factorInfo.mulPath);
  if (!mulNode || mulNode.type !== "Mul") return null;

  // 3) figure out which factor we are distributing over
  const insideFactor = mulNode.factors[factorInfo.factorIndex];
  if (!insideFactor) return null;

  const innerAdd =
    insideFactor.type === "Add"
      ? insideFactor
      : insideFactor.type === "Group" && insideFactor.expr.type === "Add"
      ? insideFactor.expr
      : null;

  if (!innerAdd) return null;

  const outside = mulNode.factors.filter(
    (_, i) => i !== factorInfo.factorIndex
  );
  if (outside.length === 0) return null;

  return { mulPath: factorInfo.mulPath, factorIndex: factorInfo.factorIndex };
}

export function distribute(
  root: Expr,
  selectedPath: string | null,
  pinnedScopePath: string | null
): Expr {
  const info = canDistribute(root, selectedPath, pinnedScopePath);
  if (!info) return root;

  const mulNode = getByPath(root, info.mulPath);
  if (!mulNode || mulNode.type !== "Mul") return root;

  const insideFactor = mulNode.factors[info.factorIndex];
  if (!insideFactor) return root;

  const innerAdd =
    insideFactor.type === "Add"
      ? insideFactor
      : insideFactor.type === "Group" && insideFactor.expr.type === "Add"
      ? insideFactor.expr
      : null;

  if (!innerAdd) return root;

  const outside = mulNode.factors.filter((_, i) => i !== info.factorIndex);

  const newTerms = innerAdd.terms.map((t) => rebuildMul([...outside, t]));
  const replacement: Expr = { type: "Add", terms: newTerms };

  const next = setByPath(root, info.mulPath, replacement);

  // ✅ THIS is what you were missing:
  return normalizeGroups(simplify(next));
}
function findNearestMulPath(path: string): string | null {
  // walk upward until we see "...factors.<n>" and return its parent (the Mul path)
  let p = path;
  while (p && p !== "root") {
    const m = p.match(/^(.*)\.factors\.\d+$/);
    if (m) return m[1];
    const i = p.lastIndexOf(".");
    if (i <= 0) break;
    p = p.slice(0, i);
  }
  return null;
}
