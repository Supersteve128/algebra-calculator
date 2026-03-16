// ast/simplify.ts
import type { Expr } from "./nodes";
import { mul, num, neg } from "./nodes";

export function simplify(e: Expr): Expr {
  switch (e.type) {
    case "Number":
    case "Var":
      return e;

    case "Neg": {
      const inner = simplify(e.expr);
      // --(a) => a
      if (inner.type === "Neg") return simplify(inner.expr);
      // -(number)
      if (inner.type === "Number") return num(-inner.value);
      return { type: "Neg", expr: inner };
    }

    case "Group":
      return { type: "Group", expr: simplify(e.expr) };

    case "Add": {
      const simplified = e.terms.map(simplify);

      // ✅ flatten nested adds: (a + (b + c) + d) -> (a + b + c + d)
      const flat = simplified.flatMap((t) =>
        t.type === "Add" ? t.terms : [t]
      );

      // (optional) drop +0 like your lightSimplify does
      const terms = flat.filter((t) => !(t.type === "Number" && t.value === 0));
      if (terms.length === 0) return num(0);
      if (terms.length === 1) return terms[0];

      return { type: "Add", terms };
    }

    case "Mul":
      return simplifyMul({ type: "Mul", factors: e.factors.map(simplify) });
  }
}

export function lightSimplify(e: Expr): Expr {
  switch (e.type) {
    case "Number":
    case "Var":
      return e;

    case "Neg": {
      const inner = lightSimplify(e.expr);
      if (inner.type === "Number") return num(-inner.value);
      return { type: "Neg", expr: inner };
    }

    case "Group":
      return { type: "Group", expr: lightSimplify(e.expr) };

    case "Mul": {
      const factors = e.factors.map(lightSimplify);

      // remove *1
      const kept = factors.filter(
        (f) => !(f.type === "Number" && f.value === 1)
      );

      // if any 0 => 0
      if (kept.some((f) => f.type === "Number" && f.value === 0)) return num(0);

      if (kept.length === 0) return num(1);
      if (kept.length === 1) return kept[0];
      return { type: "Mul", factors: kept };
    }

    case "Add": {
      const simplified = e.terms.map(lightSimplify);

      // ✅ flatten nested adds: (a + (b + c) + d) -> (a + b + c + d)
      const flat = simplified.flatMap((t) =>
        t.type === "Add" ? t.terms : [t]
      );

      // (optional) drop +0 like your lightSimplify does
      const terms = flat.filter((t) => !(t.type === "Number" && t.value === 0));
      if (terms.length === 0) return num(0);
      if (terms.length === 1) return terms[0];

      return { type: "Add", terms };
    }
  }
}
export function simplifyMul(m: Extract<Expr, { type: "Mul" }>): Expr {
  // flatten nested muls and combine numeric factors
  let coeff = 1;
  const factors: Expr[] = [];

  for (const f of m.factors) {
    const n = numericValue(f);
    if (n !== null) {
      coeff *= n;
      continue;
    }

    if (f.type === "Mul") {
      const flat = simplifyMul(f);
      if (flat.type === "Number") {
        coeff *= flat.value;
      } else if (flat.type === "Mul") {
        factors.push(...flat.factors);
      } else {
        factors.push(flat);
      }
      continue;
    }

    factors.push(f);
  }

  if (coeff === 0) return num(0);

  // drop coeff 1
  if (coeff === 1) return rebuildMul(factors);

  // normalize -1 into Neg(...)
  if (coeff === -1) return neg(rebuildMul(factors));

  // if there are no non-numeric factors, it's just a number
  if (factors.length === 0) return num(coeff);

  return mul(num(coeff), ...factors);
}
function numericValue(e: Expr): number | null {
  if (e.type === "Number") return e.value;
  if (e.type === "Group" && e.expr.type === "Number") return e.expr.value;
  return null;
}

export function rebuildMul(factors: Expr[]): Expr {
  if (factors.length === 0) return { type: "Number", value: 1 };
  if (factors.length === 1) return factors[0];
  return { type: "Mul", factors };
}

export function normalizeGroups(e: Expr): Expr {
  switch (e.type) {
    case "Number":
    case "Var":
      return e;

    case "Neg": {
      const inner = normalizeGroups(e.expr);
      // if Neg(Group(Group(x))) collapse inside too
      return { type: "Neg", expr: inner };
    }

    case "Group": {
      let inner = normalizeGroups(e.expr);

      // ✅ collapse Group(Group(x)) => Group(x)
      while (inner.type === "Group") {
        inner = inner.expr;
      }
      if (inner.type === "Number" || inner.type === "Var") return inner;

      return { type: "Group", expr: inner };
    }

    case "Add":
      return { type: "Add", terms: e.terms.map(normalizeGroups) };

    case "Mul":
      return { type: "Mul", factors: e.factors.map(normalizeGroups) };
  }
}
export function scaleBy(term: Expr, c: number): Expr {
  if (c === 1) return term;
  if (c === 0) return num(0);

  // absorb into plain numbers
  if (term.type === "Number") return num(term.value * c);

  // absorb into existing Mul numeric coefficient(s)
  if (term.type === "Mul") {
    let coeff = c;
    const newFactors: Expr[] = [];

    for (const f of term.factors) {
      if (f.type === "Number") {
        coeff *= f.value; // fold all numeric factors into coeff
      } else {
        newFactors.push(f);
      }
    }

    // normalize sign so -1 becomes Neg(...)
    if (coeff === -1) {
      return neg(rebuildMul(newFactors));
    }

    // if coeff is 1, drop it
    if (coeff === 1) {
      return rebuildMul(newFactors);
    }

    return mul(num(coeff), ...newFactors);
  }

  // push scaling through Neg
  if (term.type === "Neg") {
    return scaleBy(term.expr, -c);
  }

  // default: represent as c * term (with Neg for -1)
  if (c === -1) return neg(term);
  return mul(num(c), term);
}

export function stripGroups(e: Expr): Expr {
  let cur = e;
  while (cur.type === "Group") cur = cur.expr;
  return cur;
}

export function splitCoeff(term: Expr): { coeff: number; base: Expr } {
  // ✅ ignore Group wrappers
  if (term.type === "Group") return splitCoeff(term.expr);

  if (term.type === "Neg") {
    const inner = splitCoeff(term.expr);
    return { coeff: -inner.coeff, base: inner.base };
  }

  if (term.type === "Number") {
    return { coeff: term.value, base: num(1) };
  }

  if (term.type === "Mul") {
    let coeff = 1;
    const rest: Expr[] = [];

    for (const f of term.factors) {
      const ff = stripGroups(f); // ✅ unwrap each factor too
      if (ff.type === "Number") coeff *= ff.value;
      else rest.push(ff);
    }

    const base = rebuildMul(rest);
    return { coeff, base };
  }

  return { coeff: 1, base: stripGroups(term) };
}

// Deep structural equality for Expr (enough for like-term matching).
export function exprEq(a: Expr, b: Expr): boolean {
  a = stripGroups(a);
  b = stripGroups(b);
  if (a.type !== b.type) return false;

  switch (a.type) {
    case "Number":
      return b.type === "Number" && a.value === b.value;
    case "Var":
      return b.type === "Var" && a.name === b.name;
    case "Neg":
      return b.type === "Neg" && exprEq(a.expr, b.expr);
    case "Group":
      return b.type === "Group" && exprEq(a.expr, b.expr);
    case "Mul":
      return (
        b.type === "Mul" &&
        a.factors.length === b.factors.length &&
        a.factors.every((x, i) => exprEq(x, b.factors[i]))
      );
    case "Add":
      return (
        b.type === "Add" &&
        a.terms.length === b.terms.length &&
        a.terms.every((x, i) => exprEq(x, b.terms[i]))
      );
  }
}
