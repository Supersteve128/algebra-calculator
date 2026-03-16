# Algebra Calculator

An interactive algebra sandbox built with Next.js and FastAPI.

The frontend represents expressions as an abstract syntax tree (AST), renders them visually, and lets users manipulate terms directly with drag-and-drop. The backend uses SymPy for symbolic operations like simplification, expansion, factoring, and solving equations.

## What It Does

- Renders algebra expressions from a typed AST
- Supports direct manipulation of terms in the UI
- Combines like terms and handles distribution-style moves
- Preserves step history so previous states can be revisited
- Exposes a Python API for `simplify`, `expand`, `factor`, and `solve`

## Tech Stack

- Next.js 16
- React 19
- TypeScript
- MathLive
- KaTeX
- FastAPI
- SymPy

## Project Structure

- `web/`: Next.js frontend and AST interaction logic
- `backend/`: FastAPI service backed by SymPy

## Run Locally

Frontend:

```bash
cd web
pnpm dev
```

Backend:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Open `http://localhost:3000` for the frontend. The API is served at `http://localhost:8000`.

## Notes

- The current frontend focuses on AST-based interaction and local algebra moves.
- The FastAPI backend exists separately and can be wired into the UI for full symbolic workflows.
