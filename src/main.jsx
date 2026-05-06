import React from 'react';
import { createRoot } from 'react-dom/client';
import { AlertTriangle, CheckCircle2, RotateCcw, RotateCw, Table2 } from 'lucide-react';
import './styles.css';

const ROWS = 10;
const COLS = 10;
const MAX_RECALC_STEPS = ROWS * COLS * 4;
const CELL_REF_PATTERN = /\b([A-J](?:10|[1-9]))\b/g;

const createInitialCells = () => {
  const cells = {};

  for (let row = 1; row <= ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const id = `${String.fromCharCode(65 + col)}${row}`;
      cells[id] = { raw: '', display: '', error: null, dependencies: [] };
    }
  }

  return cells;
};

const getCellIds = () => Object.keys(createInitialCells());
const CELL_IDS = getCellIds();
const EMPTY_CELLS = createInitialCells();

const isCellRef = (value) => Object.prototype.hasOwnProperty.call(EMPTY_CELLS, value);

const getCellValue = (cell) => {
  if (!cell || cell.error) return 0;
  if (cell.display === '') return 0;
  const numericValue = Number(cell.display);
  return Number.isFinite(numericValue) ? numericValue : 0;
};

class FormulaParser {
  constructor(expression, resolveCellValue) {
    this.expression = expression;
    this.resolveCellValue = resolveCellValue;
    this.index = 0;
  }

  parse() {
    const value = this.parseExpression();
    this.skipSpaces();

    if (this.index !== this.expression.length) {
      throw new Error('Unexpected input');
    }

    if (!Number.isFinite(value)) {
      throw new Error('Invalid result');
    }

    return value;
  }

  parseExpression() {
    let value = this.parseTerm();

    while (true) {
      this.skipSpaces();
      const operator = this.peek();

      if (operator !== '+' && operator !== '-') break;

      this.index += 1;
      const nextValue = this.parseTerm();
      value = operator === '+' ? value + nextValue : value - nextValue;
    }

    return value;
  }

  parseTerm() {
    let value = this.parseFactor();

    while (true) {
      this.skipSpaces();
      const operator = this.peek();

      if (operator !== '*' && operator !== '/') break;

      this.index += 1;
      const nextValue = this.parseFactor();
      value = operator === '*' ? value * nextValue : value / nextValue;
    }

    return value;
  }

  parseFactor() {
    this.skipSpaces();
    const current = this.peek();

    if (current === '+') {
      this.index += 1;
      return this.parseFactor();
    }

    if (current === '-') {
      this.index += 1;
      return -this.parseFactor();
    }

    if (current === '(') {
      this.index += 1;
      const value = this.parseExpression();
      this.skipSpaces();

      if (this.peek() !== ')') {
        throw new Error('Missing closing parenthesis');
      }

      this.index += 1;
      return value;
    }

    if (/[A-Z]/.test(current ?? '')) {
      return this.parseCellReference();
    }

    return this.parseNumber();
  }

  parseCellReference() {
    const refMatch = this.expression.slice(this.index).match(/^([A-Z]+[0-9]+)/);

    if (!refMatch) {
      throw new Error('Invalid cell reference');
    }

    const cellRef = refMatch[1].toUpperCase();
    this.index += refMatch[1].length;

    if (!isCellRef(cellRef)) {
      throw new Error('Unknown cell reference');
    }

    return this.resolveCellValue(cellRef);
  }

  parseNumber() {
    const numberMatch = this.expression.slice(this.index).match(/^(?:\d+\.?\d*|\.\d+)/);

    if (!numberMatch) {
      throw new Error('Expected number');
    }

    this.index += numberMatch[0].length;
    return Number(numberMatch[0]);
  }

  skipSpaces() {
    while (/\s/.test(this.peek() ?? '')) {
      this.index += 1;
    }
  }

  peek() {
    return this.expression[this.index];
  }
}

const extractDependencies = (raw) => {
  if (!raw.trim().startsWith('=')) return [];

  const dependencies = new Set();
  for (const match of raw.toUpperCase().matchAll(CELL_REF_PATTERN)) {
    dependencies.add(match[1]);
  }

  return [...dependencies];
};

const evaluateRawValue = (raw, resolveCellValue) => {
  const trimmed = raw.trim();

  if (trimmed === '') return { display: '', error: null };
  if (!trimmed.startsWith('=')) return { display: raw, error: null };

  const expression = trimmed.slice(1);
  if (expression.trim() === '') return { display: '#ERROR', error: 'Formula is empty' };

  try {
    const value = new FormulaParser(expression.toUpperCase(), resolveCellValue).parse();
    const rounded = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(10)));
    return { display: rounded, error: null };
  } catch (error) {
    return { display: '#ERROR', error: error.message };
  }
};

const buildDependentsMap = (cells) => {
  const dependents = Object.fromEntries(CELL_IDS.map((id) => [id, new Set()]));

  CELL_IDS.forEach((id) => {
    cells[id].dependencies.forEach((dependency) => {
      if (dependents[dependency]) {
        dependents[dependency].add(id);
      }
    });
  });

  return dependents;
};

const getAffectedCells = (cellId, dependents) => {
  const affected = new Set([cellId]);
  const queue = [cellId];
  let steps = 0;

  while (queue.length > 0 && steps < MAX_RECALC_STEPS) {
    steps += 1;
    const current = queue.shift();

    dependents[current]?.forEach((dependent) => {
      if (!affected.has(dependent)) {
        affected.add(dependent);
        queue.push(dependent);
      }
    });
  }

  return affected;
};

const findCircularCells = (cells) => {
  const visiting = new Set();
  const visited = new Set();
  const circular = new Set();

  const visit = (id, path) => {
    if (visiting.has(id)) {
      const loopStart = path.indexOf(id);
      path.slice(loopStart).forEach((loopCell) => circular.add(loopCell));
      return;
    }

    if (visited.has(id)) return;

    visiting.add(id);
    const nextPath = [...path, id];

    cells[id].dependencies.forEach((dependency) => {
      if (cells[dependency]) {
        visit(dependency, nextPath);
      }
    });

    visiting.delete(id);
    visited.add(id);
  };

  CELL_IDS.forEach((id) => visit(id, []));
  return circular;
};

const recalculateCells = (currentCells, editedCellId = null) => {
  const cells = Object.fromEntries(
    CELL_IDS.map((id) => [
      id,
      {
        ...currentCells[id],
        dependencies: extractDependencies(currentCells[id].raw),
      },
    ]),
  );
  const dependents = buildDependentsMap(cells);
  const affected = editedCellId ? getAffectedCells(editedCellId, dependents) : new Set(CELL_IDS);
  const circularCells = findCircularCells(cells);
  const evaluated = new Set();

  circularCells.forEach((id) => affected.add(id));

  const evaluateCell = (id) => {
    if (!affected.has(id) || evaluated.has(id)) return cells[id];

    evaluated.add(id);

    if (circularCells.has(id)) {
      cells[id] = { ...cells[id], display: '#CIRCULAR', error: 'Circular reference detected' };
      return cells[id];
    }

    const result = evaluateRawValue(cells[id].raw, (dependencyId) => {
      const dependencyCell = evaluateCell(dependencyId);

      if (dependencyCell.error) {
        throw new Error(
          dependencyCell.display === '#CIRCULAR'
            ? 'Circular reference in dependency'
            : 'Referenced cell has an error',
        );
      }

      return getCellValue(dependencyCell);
    });

    cells[id] = { ...cells[id], ...result };
    return cells[id];
  };

  CELL_IDS.forEach((id) => {
    if (!affected.has(id)) return;
    evaluateCell(id);
  });

  return cells;
};

const formatCellClass = (cell) => {
  const classes = ['cell-input'];
  if (cell.raw.trim().startsWith('=')) classes.push('formula-cell');
  if (cell.error) classes.push('error-cell');
  return classes.join(' ');
};

function SpreadsheetApp() {
  const [cells, setCells] = React.useState(() => recalculateCells(EMPTY_CELLS));
  const [activeCell, setActiveCell] = React.useState('A1');
  const [editingCell, setEditingCell] = React.useState(null);
  const [draftValue, setDraftValue] = React.useState('');
  const [undoStack, setUndoStack] = React.useState([]);
  const [redoStack, setRedoStack] = React.useState([]);

  const commitCellValue = React.useCallback(
    (cellId, nextRaw) => {
      const previousRaw = cells[cellId].raw;
      if (previousRaw === nextRaw) return;

      setUndoStack((history) => [...history, cells]);
      setRedoStack([]);
      setCells((currentCells) =>
        recalculateCells(
          {
            ...currentCells,
            [cellId]: {
              ...currentCells[cellId],
              raw: nextRaw,
            },
          },
          cellId,
        ),
      );
    },
    [cells],
  );

  const beginEdit = (cellId) => {
    setActiveCell(cellId);
    setEditingCell(cellId);
    setDraftValue(cells[cellId].raw);
  };

  const finishEdit = () => {
    if (!editingCell) return;
    commitCellValue(editingCell, draftValue);
    setEditingCell(null);
  };

  const cancelEdit = () => {
    setEditingCell(null);
    setDraftValue('');
  };

  const handleUndo = () => {
    setUndoStack((history) => {
      if (history.length === 0) return history;

      const previousCells = history[history.length - 1];
      setRedoStack((future) => [cells, ...future]);
      setCells(previousCells);
      return history.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((future) => {
      if (future.length === 0) return future;

      const nextCells = future[0];
      setUndoStack((history) => [...history, cells]);
      setCells(nextCells);
      return future.slice(1);
    });
  };

  const active = cells[activeCell];

  return (
    <main className="app-shell">
      <section className="toolbar" aria-label="Spreadsheet controls">
        <div className="title-group">
          <div className="brand-mark" aria-hidden="true">
            <Table2 size={22} />
          </div>
          <div>
            <h1>Spreadsheet Engine</h1>
            <p>
              10 x 10 editable grid with formulas, dependencies, and circular reference handling.
              Press Enter or click away to show the calculated result.
            </p>
          </div>
        </div>

        <div className="actions">
          <button type="button" onClick={handleUndo} disabled={undoStack.length === 0} title="Undo">
            <RotateCcw size={18} />
            Undo
          </button>
          <button type="button" onClick={handleRedo} disabled={redoStack.length === 0} title="Redo">
            <RotateCw size={18} />
            Redo
          </button>
        </div>
      </section>

      <section className="sheet-panel">
        <section className="formula-bar" aria-label="Formula bar">
          <span className="active-cell">{activeCell}</span>
          <span className="formula-prefix" aria-hidden="true">
            fx
          </span>
          <input
            aria-label={`Formula input for ${activeCell}`}
            value={editingCell === activeCell ? draftValue : active.raw}
            onChange={(event) => {
              setEditingCell(activeCell);
              setDraftValue(event.target.value);
            }}
            onFocus={() => {
              setEditingCell(activeCell);
              setDraftValue(active.raw);
            }}
            onBlur={finishEdit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.currentTarget.blur();
              }

              if (event.key === 'Escape') {
                cancelEdit();
                event.currentTarget.blur();
              }
            }}
            placeholder="Type a value or formula, for example =A1+B2"
          />
          <span className={active.error ? 'status error-status' : 'status'}>
            {active.error ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
            {active.error ?? 'Ready'}
          </span>
        </section>

        <section className="grid-wrap" aria-label="Spreadsheet grid">
          <div className="spreadsheet-grid" role="grid" aria-rowcount={ROWS + 1} aria-colcount={COLS + 1}>
            <div className="corner-cell" />
            {Array.from({ length: COLS }, (_, index) => (
              <div className="column-header" key={`col-${index}`}>
                {String.fromCharCode(65 + index)}
              </div>
            ))}

            {Array.from({ length: ROWS }, (_, rowIndex) => (
              <React.Fragment key={`row-${rowIndex + 1}`}>
                <div className="row-header">{rowIndex + 1}</div>
                {Array.from({ length: COLS }, (_, colIndex) => {
                  const id = `${String.fromCharCode(65 + colIndex)}${rowIndex + 1}`;
                  const cell = cells[id];
                  const isEditing = editingCell === id;

                  return (
                    <input
                      aria-label={`Cell ${id}`}
                      className={formatCellClass(cell)}
                      data-active={activeCell === id}
                      data-filled={cell.raw !== ''}
                      key={id}
                      value={isEditing ? draftValue : cell.display}
                      title={cell.error ? `${id}: ${cell.error}` : `${id}: ${cell.raw || cell.display}`}
                      onChange={(event) => setDraftValue(event.target.value)}
                      onFocus={() => beginEdit(id)}
                      onBlur={finishEdit}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.currentTarget.blur();
                        }

                        if (event.key === 'Escape') {
                          cancelEdit();
                          event.currentTarget.blur();
                        }
                      }}
                    />
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </section>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<SpreadsheetApp />);
