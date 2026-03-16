// app/ast/nodes.ts
export type Expr =
    | { type: "Number"; value: number }
    | { type: "Var"; name: string }
    | { type: "Add"; terms: Expr[] }
    | { type: "Mul"; factors: Expr[] }
    | { type: "Neg"; expr: Expr }
    | { type: "Group"; expr: Expr };

export function num(value: number): Expr {
    return { type: "Number", value };
}
export function v(name: string): Expr {
    return { type: "Var", name };
}
export function add(...terms: Expr[]): Expr {
    return { type: "Add", terms };
}
export function mul(...factors: Expr[]): Expr {
    return { type: "Mul", factors };
}
export function neg(expr: Expr): Expr {
    return { type: "Neg", expr };
}
export function group(expr: Expr): Expr {
    return { type: "Group", expr };
}