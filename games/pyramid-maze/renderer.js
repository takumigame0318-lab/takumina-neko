/* 64px の素材シートを使って、地形・キャラ・宝箱を重ね描きします。 */
"use strict";

class PyramidRenderer {
  static walkStart = { right: 4, left: 10, up: 16, down: 22 };
  static frames = [
    "sand", "sand-crack", "sand-ripples", "sandstone",
    "mummy-idle", "mummy-step", "medjed-idle", "medjed-step", "anubis-idle", "anubis-step",
    "chest-closed", "chest-open", "key", "wedjat-eye", "djed-pillar", "heart-scarab",
    "set-idle", "set-step", "sobek-idle", "sobek-step", "horus-idle", "horus-step", "ra-idle", "ra-sun"
  ];

  constructor(canvas, atlas, cat) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.atlas = atlas;
    this.cat = cat;
    this.terrain = document.createElement("canvas");
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.index = new Map(PyramidRenderer.frames.map((name, i) => [name, i]));
  }

  drawFrame(ctx, index, x, y, size = 64) {
    ctx.drawImage(this.atlas, (index % 6) * 64, Math.floor(index / 6) * 64, 64, 64,
      Math.round(x), Math.round(y), size, size);
  }

  icon(canvas, name) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    this.drawFrame(ctx, this.index.get(name), 0, 0, canvas.width);
  }

  setLevel(level) {
    this.level = level;
    // 地形は迷路が変わったときだけ描く。プレイ中はこの画像を再利用する。
    this.terrain.width = this.terrain.height = level.size * 64;
    const ctx = this.terrain.getContext("2d", { alpha: false });
    ctx.imageSmoothingEnabled = false;
    for (let cell = 0; cell < level.grid.length; cell++) {
      const x = (cell % level.size) * 64;
      const y = Math.floor(cell / level.size) * 64;
      this.drawFrame(ctx, level.tiles[cell], x, y);
      if (level.grid[cell]) continue;
      ctx.fillStyle = "rgba(77,47,31,0.18)";
      if (level.grid[cell - level.size]) ctx.fillRect(x, y, 64, 4);
      if (level.grid[cell - 1]) ctx.fillRect(x, y, 3, 64);
    }
    this.resetMotion();
  }

  setZoom(near) {
    this.near = near;
    const cells = near ? Math.min(11, this.level.size) : this.level.size;
    this.span = cells;
    const pixels = cells * 64;
    if (this.canvas.width !== pixels || this.canvas.height !== pixels) {
      this.canvas.width = this.canvas.height = pixels;
    }
    this.ctx.imageSmoothingEnabled = false;
    this.lastPose = "";
  }

  resetMotion() {
    this.motion = null;
    this.lastPose = "";
  }

  animateStep(event, now) {
    this.motion = { previous: event.previous, at: now, hit: event.hit };
    this.lastPose = "";
  }

  position(cell) {
    return { x: cell % this.level.size, y: Math.floor(cell / this.level.size) };
  }

  render(run, now, force = false) {
    const age = this.motion ? now - this.motion.at : Infinity;
    const progress = this.reducedMotion ? 1 : Math.max(0, Math.min(1, age / 100));
    const walking = age < 155 && !run.won;
    const blink = Math.floor(now / 135) % 29;
    const idleFrame = this.reducedMotion || blink < 26 ? 0 : blink - 25;
    const pose = walking ? "step" : "idle-" + idleFrame;
    const shimmer = Boolean(this.motion?.hit && age < 290);
    const stamp = [run.steps, pose, run.won, shimmer].join("/");
    if (!force && progress === 1 && !this.wasMoving && stamp === this.lastPose) return;
    this.wasMoving = progress < 1;
    this.lastPose = stamp;

    const size = this.level.size;
    const player = this.position(run.player);
    const previous = this.position(this.motion ? this.motion.previous : run.player);
    const px = previous.x + (player.x - previous.x) * progress;
    const py = previous.y + (player.y - previous.y) * progress;
    const clampOrigin = v => Math.round(64 * Math.max(0, Math.min(size - this.span, v - (this.span - 1) / 2)));
    const cameraX = clampOrigin(px), cameraY = clampOrigin(py);
    const w = this.span * 64, ctx = this.ctx;
    ctx.drawImage(this.terrain, cameraX, cameraY, w, w, 0, 0, w, w);
    const point = cell => {
      const pos = this.position(cell);
      return { x: pos.x * 64 - cameraX, y: pos.y * 64 - cameraY };
    };
    const sprite = (cell, name) => {
      const { x, y } = point(cell);
      this.drawFrame(ctx, this.index.get(name), x, y);
    };
    function corners(x, y, color) {
      ctx.fillStyle = color;
      for (const [a,b,sx,sy] of [[4,4,1,1],[59,4,-1,1],[4,59,1,-1],[59,59,-1,-1]]) {
        ctx.fillRect(Math.round(x + a + (sx < 0 ? -7 : 0)), Math.round(y + b), 9, 2);
        ctx.fillRect(Math.round(x + a), Math.round(y + b + (sy < 0 ? -7 : 0)), 2, 9);
      }
    }
    for (const item of this.level.items) {
      if (!run.collected.has(item.cell)) sprite(item.cell, PyramidMaze.ITEMS[item.type].art);
    }
    if (!run.hasKey) {
      const k = point(this.level.key);
      corners(k.x, k.y, "#895627");
      sprite(this.level.key, "key");
    }
    const goal = point(this.level.chest);
    if (run.hasKey) corners(goal.x, goal.y, "#087168");
    sprite(this.level.chest, run.won ? "chest-open" : "chest-closed");

    for (const guard of this.level.guards) {
      if (run.defeated.has(guard)) continue;
      const current = PyramidMaze.guardCell(guard, run.steps);
      const before = PyramidMaze.guardCell(guard, Math.max(0, run.steps - 1));
      const target = point(current), from = point(before);
      const moving = current !== before && walking;
      const mix = (guard.kind === "medjed" || guard.kind === "horus") ? (progress < 0.5 ? 0 : 1) : progress;
      const x = from.x + (target.x - from.x) * mix;
      const y = from.y + (target.y - from.y) * mix;
      const phase = run.steps % PyramidMaze.GUARDS[guard.kind].every;
      const strike = guard.kind === "set" || guard.kind === "sobek";
      const action = strike ? phase === 1 || phase === 2 : moving;
      const solar = guard.kind === "ra" ? PyramidMaze.raAttack(guard, run.steps) : null;
      const name = guard.kind === "ra" ? (solar ? "ra-sun" : "ra-idle")
        : guard.kind + (action ? "-step" : "-idle");
      if (solar) {
        for (const cell of solar.cells) {
          const mark = point(cell);
          ctx.fillStyle = solar.active ? "rgba(255,106,20,.55)" : "rgba(255,214,65,.23)";
          ctx.fillRect(mark.x + 3, mark.y + 3, 58, 58);
          corners(mark.x, mark.y, solar.active ? "#fff19d" : "#ffbd39");
          if (solar.active) {
            ctx.fillStyle = "#fff5ad";
            ctx.fillRect(mark.x + 26, mark.y + 26, 12, 12);
            ctx.fillRect(mark.x + 30, mark.y + 20, 4, 24);
            ctx.fillRect(mark.x + 20, mark.y + 30, 24, 4);
          }
        }
      }
      if (strike && (phase === 1 || phase === 2)) {
        for (const cell of guard.cells.slice(1)) {
          const mark = point(cell);
          corners(mark.x, mark.y, phase === 1 ? "#eeb447" : "#f88938");
          if (guard.kind === "set" && phase === 2) {
            ctx.fillStyle = "#a96529";
            ctx.fillRect(mark.x + 18, mark.y + 23, 26, 5);
            ctx.fillRect(mark.x + 24, mark.y + 31, 16, 5);
            ctx.fillRect(mark.x + 29, mark.y + 39, 7, 4);
          }
        }
      }
      if (guard.kind === "horus" && phase === 3) {
        const landing = point(PyramidMaze.guardCell(guard, run.steps + 1));
        ctx.fillStyle = "rgba(48,33,59,.75)";
        ctx.fillRect(landing.x+17, landing.y+40, 30, 4);
        ctx.fillRect(landing.x+12, landing.y+35, 9, 6);
        ctx.fillRect(landing.x+43, landing.y+35, 9, 6);
      }
      this.drawFrame(ctx, this.index.get(name), x, y);
    }

    const catX = px * 64 - cameraX, catY = py * 64 - cameraY;
    if (shimmer || (run.hits && run.steps <= run.protectedUntil)) {
      corners(catX, catY, "#a14b28");
    }
    const stride = (run.steps + 5) % 6;
    const start = PyramidRenderer.walkStart[run.facing];
    const restingFrame = run.facing === "up" ? start : idleFrame;
    const frame = walking ? start + stride : restingFrame;
    if (run.won && this.motion) {
      // 宝箱を開けた姿と中の宝物が重ならないよう、ネコは手前のマスに立つ。
      const beside = point(this.motion.previous);
      ctx.drawImage(this.cat, frame * 64, 0, 64, 64, beside.x, beside.y, 64, 64);
    } else {
      ctx.drawImage(this.cat, frame * 64, 0, 64, 64,
        Math.round(catX), Math.round(catY), 64, 64);
    }
  }
}
