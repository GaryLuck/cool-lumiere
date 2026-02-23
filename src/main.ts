// ---------------------------------------------------------------------------
// Maze Solver – TypeScript / Canvas
//
// The canvas starts fully filled (walls). The user clicks/drags to carve
// paths. Press S to animate a BFS solution; press R to reset.
// ---------------------------------------------------------------------------

// ── Cell states ──────────────────────────────────────────────────────────────
const WALL     = 0;
const PATH     = 1;
const EXPLORED = 2;
const SOLUTION = 3;

// ── Visual constants ─────────────────────────────────────────────────────────
const CELL_SIZE = 10;          // pixels per grid cell
const MIN_BRUSH  = 0;          // minimum brush radius (1 cell = 0 radius)
const MAX_BRUSH  = 4;          // maximum brush radius
const EXPLORE_BATCH = 10;      // BFS cells processed per animation frame

const COLOR_WALL     = '#1a1a2e';
const COLOR_PATH     = '#e8e8e8';
const COLOR_EXPLORED = '#4a9eff';
const COLOR_SOLUTION = '#ffd700';
const COLOR_START    = '#00c851';
const COLOR_END      = '#ff4444';
const COLOR_CURSOR   = 'rgba(255, 255, 255, 0.22)';

// ── Status helpers ────────────────────────────────────────────────────────────
type StatusClass = 'info' | 'success' | 'error' | '';

// ── Main application class ───────────────────────────────────────────────────
class MazeApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly statusEl: HTMLElement;

  private grid: Uint8Array = new Uint8Array(0);
  private cols = 0;
  private rows = 0;

  private start: [number, number] = [1, 1];
  private end:   [number, number] = [1, 1];  // set properly in setupCanvas

  private isDrawing  = false;
  private solving    = false;
  private solved     = false;
  private brushRadius = 1;

  private mouseCol = -1;
  private mouseRow = -1;
  private animId: number | null = null;

  constructor() {
    this.canvas   = document.getElementById('maze-canvas') as HTMLCanvasElement;
    this.ctx      = this.canvas.getContext('2d')!;
    this.statusEl = document.getElementById('status')!;

    this.setupCanvas();
    this.initGrid();
    this.setupEvents();
    this.render();

    this.setStatus(
      'Draw paths by clicking and dragging, then press S to solve.',
      'info',
    );
  }

  // ── Layout ────────────────────────────────────────────────────────────────

  private setupCanvas(): void {
    const container = document.getElementById('canvas-container')!;
    const rect = container.getBoundingClientRect();

    this.cols = Math.max(10, Math.floor(rect.width  / CELL_SIZE));
    this.rows = Math.max(10, Math.floor(rect.height / CELL_SIZE));

    this.canvas.width  = this.cols * CELL_SIZE;
    this.canvas.height = this.rows * CELL_SIZE;

    // Start = top-left area, End = bottom-right area
    this.start = [1, 1];
    this.end   = [this.cols - 2, this.rows - 2];
  }

  // ── Grid management ───────────────────────────────────────────────────────

  private initGrid(): void {
    this.grid = new Uint8Array(this.cols * this.rows); // all WALL (0)

    // Pre-carve the start and end so they're always accessible
    this.carveAt(this.start[0], this.start[1]);
    this.carveAt(this.end[0],   this.end[1]);

    this.solving = false;
    this.solved  = false;
  }

  private idx(c: number, r: number): number {
    return r * this.cols + c;
  }

  /** Carve a filled square centred on (col, row) with current brush radius. */
  private carveAt(col: number, row: number): void {
    const r = this.brushRadius;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nc = col + dx;
        const nr = row + dy;
        if (nc >= 0 && nc < this.cols && nr >= 0 && nr < this.rows) {
          this.grid[this.idx(nc, nr)] = PATH;
        }
      }
    }
  }

  /** Reset only the solving visualisation, keeping the carved paths. */
  private clearSolve(): void {
    for (let i = 0; i < this.grid.length; i++) {
      if (this.grid[i] === EXPLORED || this.grid[i] === SOLUTION) {
        this.grid[i] = PATH;
      }
    }
    this.solved = false;
    this.setStatus('');
  }

  // ── Event handling ────────────────────────────────────────────────────────

  private setupEvents(): void {
    // Mouse
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.solving) return;
      this.isDrawing = true;
      if (this.solved) this.clearSolve();
      const [c, r] = this.toGrid(e.clientX, e.clientY);
      this.mouseCol = c; this.mouseRow = r;
      this.carveAt(c, r);
      this.render();
    });

    this.canvas.addEventListener('mousemove', (e) => {
      const [c, r] = this.toGrid(e.clientX, e.clientY);
      this.mouseCol = c; this.mouseRow = r;
      if (this.isDrawing && !this.solving) {
        if (this.solved) this.clearSolve();
        this.carveAt(c, r);
      }
      this.render();
    });

    this.canvas.addEventListener('mouseup',    () => { this.isDrawing = false; });
    this.canvas.addEventListener('mouseleave', () => {
      this.isDrawing = false;
      this.mouseCol  = -1;
      this.render();
    });

    // Touch
    this.canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.solving) return;
      this.isDrawing = true;
      if (this.solved) this.clearSolve();
      const t = e.touches[0];
      const [c, r] = this.toGrid(t.clientX, t.clientY);
      this.mouseCol = c; this.mouseRow = r;
      this.carveAt(c, r);
      this.render();
    }, { passive: false });

    this.canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      if (!this.isDrawing || this.solving) return;
      const t = e.touches[0];
      const [c, r] = this.toGrid(t.clientX, t.clientY);
      this.mouseCol = c; this.mouseRow = r;
      if (this.solved) this.clearSolve();
      this.carveAt(c, r);
      this.render();
    }, { passive: false });

    this.canvas.addEventListener('touchend', () => { this.isDrawing = false; });

    // Keyboard
    document.addEventListener('keydown', (e) => {
      switch (e.key.toLowerCase()) {
        case 's': e.preventDefault(); this.solve();  break;
        case 'r': e.preventDefault(); this.reset();  break;
        case '[': this.setBrush(this.brushRadius - 1); break;
        case ']': this.setBrush(this.brushRadius + 1); break;
      }
    });

    // Resize – debounced
    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        this.cancelAnimation();
        this.setupCanvas();
        this.initGrid();
        this.setStatus('Draw paths by clicking and dragging, then press S to solve.', 'info');
        this.render();
      }, 200);
    });
  }

  private toGrid(clientX: number, clientY: number): [number, number] {
    const rect = this.canvas.getBoundingClientRect();
    return [
      Math.max(0, Math.min(this.cols - 1, Math.floor((clientX - rect.left) / CELL_SIZE))),
      Math.max(0, Math.min(this.rows - 1, Math.floor((clientY - rect.top)  / CELL_SIZE))),
    ];
  }

  private setBrush(r: number): void {
    this.brushRadius = Math.max(MIN_BRUSH, Math.min(MAX_BRUSH, r));
    this.render();
  }

  // ── Reset ─────────────────────────────────────────────────────────────────

  private reset(): void {
    this.cancelAnimation();
    this.initGrid();
    this.setStatus('Draw paths by clicking and dragging, then press S to solve.', 'info');
    this.render();
  }

  private cancelAnimation(): void {
    if (this.animId !== null) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
    this.solving = false;
  }

  // ── Solver ────────────────────────────────────────────────────────────────

  private solve(): void {
    if (this.solving) return;

    // Clear any previous solve visualisation
    this.clearSolve();

    const [sc, sr] = this.start;
    const [ec, er] = this.end;

    // Verify start cell is a path (it always is after initGrid, but guard anyway)
    if (this.grid[this.idx(sc, sr)] !== PATH) {
      this.setStatus('Start cell is blocked – reset and try again.', 'error');
      return;
    }

    this.solving = true;
    this.setStatus('Searching for a path…', 'info');

    // BFS using a flat integer key (col + row * cols)
    const startKey = this.idx(sc, sr);
    const endKey   = this.idx(ec, er);

    const visited = new Uint8Array(this.grid.length); // 0 = unvisited
    const parent  = new Int32Array(this.grid.length).fill(-1);

    // Efficient ring-buffer queue
    const queue     = new Int32Array(this.grid.length);
    let   head      = 0;
    let   tail      = 0;

    queue[tail++] = startKey;
    visited[startKey] = 1;

    let found = false;

    const step = () => {
      for (let batch = 0; batch < EXPLORE_BATCH; batch++) {
        if (head === tail) break; // queue empty

        const k  = queue[head++];
        const c  = k % this.cols;
        const r  = Math.floor(k / this.cols);

        if (k === endKey) {
          found = true;
          this.solving = false;
          this.animateSolution(parent, startKey, endKey);
          return;
        }

        // Mark explored (keep start visually green)
        if (k !== startKey) {
          this.grid[k] = EXPLORED;
        }

        // 4-directional neighbours
        const neighbours: number[] = [];
        if (c > 0)              neighbours.push(k - 1);           // left
        if (c < this.cols - 1) neighbours.push(k + 1);           // right
        if (r > 0)              neighbours.push(k - this.cols);   // up
        if (r < this.rows - 1) neighbours.push(k + this.cols);   // down

        for (const nk of neighbours) {
          if (!visited[nk] && this.grid[nk] !== WALL) {
            visited[nk]  = 1;
            parent[nk]   = k;
            queue[tail++] = nk;
          }
        }
      }

      this.render();

      if (head === tail && !found) {
        // Queue exhausted, no path
        this.solving = false;
        this.setStatus(
          'No path found – carve a connected route from green to red and try again.',
          'error',
        );
        this.render();
        return;
      }

      this.animId = requestAnimationFrame(step);
    };

    this.animId = requestAnimationFrame(step);
  }

  // ── Solution animation ────────────────────────────────────────────────────

  private animateSolution(parent: Int32Array, startKey: number, endKey: number): void {
    // Trace the path backwards from end to start
    const path: number[] = [];
    let k = endKey;
    while (k !== -1) {
      path.push(k);
      k = parent[k];
    }
    path.reverse();

    this.setStatus(`Path found (${path.length} cells) – animating solution…`, 'info');

    const [sc, sr] = this.start;
    const [ec, er] = this.end;
    const startIdx = this.idx(sc, sr);
    const endIdx   = this.idx(ec, er);

    let i = 0;
    const animate = () => {
      if (i >= path.length) {
        this.solved = true;
        this.setStatus(`Solved!  Shortest path: ${path.length} cells.`, 'success');
        this.render();
        return;
      }

      const cellKey = path[i];
      if (cellKey !== startIdx && cellKey !== endIdx) {
        this.grid[cellKey] = SOLUTION;
      }
      i++;

      this.render();
      this.animId = requestAnimationFrame(animate);
    };

    this.animId = requestAnimationFrame(animate);
  }

  // ── Rendering ─────────────────────────────────────────────────────────────

  private render(): void {
    const ctx  = this.ctx;
    const cs   = CELL_SIZE;
    const cols = this.cols;
    const rows = this.rows;
    const [sc, sr] = this.start;
    const [ec, er] = this.end;
    const startIdx = this.idx(sc, sr);
    const endIdx   = this.idx(ec, er);

    // Background (walls)
    ctx.fillStyle = COLOR_WALL;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Grid cells
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const k    = r * cols + c;
        const cell = this.grid[k];

        if (k === startIdx) {
          ctx.fillStyle = COLOR_START;
        } else if (k === endIdx) {
          ctx.fillStyle = COLOR_END;
        } else if (cell === WALL) {
          continue; // already filled with wall colour
        } else if (cell === PATH) {
          ctx.fillStyle = COLOR_PATH;
        } else if (cell === EXPLORED) {
          ctx.fillStyle = COLOR_EXPLORED;
        } else { // SOLUTION
          ctx.fillStyle = COLOR_SOLUTION;
        }

        ctx.fillRect(c * cs, r * cs, cs, cs);
      }
    }

    // Brush cursor preview (shown when not solving)
    if (this.mouseCol >= 0 && !this.solving) {
      ctx.fillStyle = COLOR_CURSOR;
      const br = this.brushRadius;
      for (let dy = -br; dy <= br; dy++) {
        for (let dx = -br; dx <= br; dx++) {
          const nc = this.mouseCol + dx;
          const nr = this.mouseRow + dy;
          if (nc >= 0 && nc < cols && nr >= 0 && nr < rows) {
            ctx.fillRect(nc * cs, nr * cs, cs, cs);
          }
        }
      }
    }
  }

  // ── Status bar ────────────────────────────────────────────────────────────

  private setStatus(msg: string, cls: StatusClass = ''): void {
    this.statusEl.textContent = msg;
    this.statusEl.className   = cls;
  }
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => { new MazeApp(); });
