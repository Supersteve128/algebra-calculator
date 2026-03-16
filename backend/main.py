from sympy.parsing.sympy_parser import (
    parse_expr,
    standard_transformations,
    implicit_multiplication_application,
    convert_xor,
)
from sympy import simplify as sp_simplify, expand as sp_expand, factor as sp_factor
from sympy import Eq, symbols
from sympy import latex as sp_latex
from sympy.parsing.latex import parse_latex

from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from fastapi import FastAPI

app = FastAPI(title="Algebra Calculator API")

# Allow Next.js dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

TRANSFORMS = standard_transformations + (
    implicit_multiplication_application,  # lets users type: 2x, x(x+1)
    convert_xor,                          # lets users type: x^2 (maps to **)
)


def safe_parse(s: str):
    # Keep it simple for MVP; later we can restrict allowed symbols/functions more tightly.
    return parse_expr(s, transformations=TRANSFORMS, evaluate=True)



class ExprIn(BaseModel):
    expr: str | None = None
    latex: str | None = None


class SolveIn(BaseModel):
    equation: str | None = None
    equation_latex: str | None = None
    variable: str = "x"


def parse_any(expr: str | None, latex_str: str | None):
    if latex_str:
        return parse_latex(latex_str)
    if expr:
        return safe_parse(expr)
    raise ValueError("Provide either 'expr' or 'latex'.")

@app.get("/health")
def health():
    return {"ok": True}


@app.post("/simplify")
def api_simplify(data: ExprIn):
    e = parse_any(data.expr, data.latex)
    r = sp_simplify(e)
    return {"result": str(r), "latex": sp_latex(r)}


@app.post("/expand")
def api_expand(data: ExprIn):
    e = parse_any(data.expr, data.latex)
    r = sp_expand(e)
    return {"result": str(r), "latex": sp_latex(r)}


@app.post("/factor")
def api_factor(data: ExprIn):
    # if you’re still using expr strings:
    if data.expr:
        reject_equations(data.expr, "factor")
        # also fix ".5" -> "0.5" so parse_expr won't crash
        fixed = data.expr.replace("**.", "**0.")
        e = safe_parse(fixed)
    else:
        e = parse_any(data.expr, data.latex)

    r = sp_factor(e)
    return {"result": str(r), "latex": sp_latex(r)}


@app.post("/solve")
def api_solve(data: SolveIn):
    if data.equation_latex:
        # Expect something like: "2x+5=11" but in LaTeX, with "="
        if "=" not in data.equation_latex:
            return {"error": "Equation LaTeX must contain '='"}
        left_ltx, right_ltx = data.equation_latex.split("=", 1)
        L = parse_latex(left_ltx)
        R = parse_latex(right_ltx)
    else:
        if not data.equation or "=" not in data.equation:
            return {"error": "Equation must contain '=' (example: 2x+5=11)"}
        left, right = data.equation.split("=", 1)
        L = safe_parse(left)
        R = safe_parse(right)

    x = symbols(data.variable)
    from sympy import solve
    sols = solve(Eq(L, R), x)
    return {
        "result": [str(s) for s in sols],
        "latex": [sp_latex(s) for s in sols],
    }


def reject_equations(s: str, endpoint_name: str):
    if "=" in s:
        raise ValueError(
            f"{endpoint_name} expects an expression, not an equation. Remove '=' or use /solve.")
