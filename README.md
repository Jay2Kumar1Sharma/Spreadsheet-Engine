# Spreadsheet Engine with Formula Evaluation

A React spreadsheet grid for Task 2. It supports direct cell entry, formulas, dependency updates, error handling, circular reference detection, and undo/redo.

## Live Demo

[Open the deployed app](https://spreadsheet-engine-8wnvsrnnk-jay-kumar-sharmas-projects.vercel.app)

## Features

- 10 x 10 editable grid labeled A-J and 1-10.
- Numeric values, text values, and formulas beginning with `=`.
- Arithmetic formulas with `+`, `-`, `*`, `/`, parentheses, unary signs, and multiple cell references.
- Dependency graph recalculation so dependent cells update automatically.
- Circular references display `#CIRCULAR` without freezing the UI.
- Malformed formulas and unknown references display `#ERROR`.
- Undo and redo for cell edits.

## Examples

```text
A1 = 5
B1 = =A1 + 3
C1 = =B1 * 2
```

Changing `A1` to `10` updates `B1` to `13` and `C1` to `26`.

```text
A2 = =B2
B2 = =A2
```

Both cells display `#CIRCULAR`.

## Install and Run

```bash
npm install --cache .npm-cache
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

This keeps the npm cache in the project folder, similar to using a virtual environment for a Python project. Dependencies are installed locally in `node_modules/`, not globally.

## Build

```bash
npm run build
```
