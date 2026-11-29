/* 迷路の生成とゲームのルール。描画や入力は別ファイルで扱います。 */
"use strict";

const PyramidMaze = (() => {
  const DIFFICULTIES = {
    easy:   { name: "やさしい", size: 15, guardCount: 7, amuletCount: 4 },
    normal: { name: "ふつう", size: 23, guardCount: 13, amuletCount: 6 },
    hard:   { name: "むずかしい", size: 31, guardCount: 19, amuletCount: 6 }
  };
  const ITEMS = [
    { art: "wedjat-eye", name: "ウジャトの眼", targets: ["set", "horus"] },
    { art: "djed-pillar", name: "ジェド柱", targets: ["mummy", "anubis"] },
    { art: "heart-scarab", name: "ハートスカラベ", targets: ["medjed", "sobek"] }
  ];
  const GUARDS = {
    mummy:  { name: "ミイラ",   every: 2 },
    medjed: { name: "メジェド", every: 4 },
    anubis: { name: "アヌビス", every: 1 },
    set: { name: "セト", every: 4 },
    sobek: { name: "セベク", every: 6 },
    horus: { name: "ホルス", every: 4 },
    ra: { name: "ラー", every: 4 }
  };
  const HIT_MS = 3000;
  const GRACE_STEPS = 2;
  const VECTORS = { up: [0,-1], down: [0,1], left: [-1,0], right: [1,0] };

  // 同じ種から同じ地形・配置・床模様を再現できます。
  function randomFor(seed) {
    let state = seed >>> 0;
    return function random() {
      state = (state + 0x6D2B79F5) >>> 0;
      let value = Math.imul(state ^ (state >>> 15), state | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function sample(values, random) {
    return values[Math.floor(random() * values.length)];
  }

  function shuffled(values, random) {
    const copy = [...values];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function adjacent(cell, size) {
    return [cell - size, cell + 1, cell + size, cell - 1];
  }

  // 外周を残し、2マス先の部屋へ通路を掘る。少数の壁に抜け道も作る。
  function carve(size, random, bridgeCount) {
    const grid = new Uint8Array(size * size).fill(1);
    const start = size + 1;
    grid[start] = 0;
    const stack = [start];
    while (stack.length) {
      const here = stack[stack.length - 1];
      const x = here % size;
      const y = Math.floor(here / size);
      const next = [];
      if (y > 2 && grid[here - 2 * size]) next.push(here - 2 * size);
      if (x < size - 3 && grid[here + 2]) next.push(here + 2);
      if (y < size - 3 && grid[here + 2 * size]) next.push(here + 2 * size);
      if (x > 2 && grid[here - 2]) next.push(here - 2);
      if (!next.length) {
        stack.pop();
        continue;
      }
      const there = sample(next, random);
      grid[(here + there) / 2] = 0;
      grid[there] = 0;
      stack.push(there);
    }
    const bridges = [];
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const cell = y * size + x;
        if (grid[cell] && (x % 2 !== y % 2)) bridges.push(cell);
      }
    }
    for (const cell of shuffled(bridges, random).slice(0, bridgeCount)) grid[cell] = 0;
    return grid;
  }

  // 幅優先探索で、通路の距離と、戻り道をたどるための親マスを求める。
  function explore(grid, size, start) {
    const distance = new Int16Array(grid.length).fill(-1);
    const parent = new Int16Array(grid.length).fill(-1);
    const queue = [start];
    distance[start] = 0;
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      for (const next of adjacent(current, size)) {
        if (grid[next] !== 0 || distance[next] !== -1) continue;
        parent[next] = current;
        distance[next] = distance[current] + 1;
        queue.push(next);
      }
    }
    return { distance, parent, cells: queue };
  }

  function protectPath(set, parent, end) {
    for (let cell = end; cell !== -1; cell = parent[cell]) set.add(cell);
  }

  function placeGuards(floors, size, safe, distanceToChest, roster, random) {
    const free = new Set(floors.filter(cell => !safe.has(cell)));
    // 分岐は元の通路の形で判定する。安全ルートには巡回先も置かない。
    const junctions = new Set([...free].filter(cell =>
      adjacent(cell, size).filter(next => distanceToChest[next] >= 0).length >= 3));
    const kinds = Object.keys(GUARDS);
    if (junctions.size < roster.length) return null;

    const patrols = Object.fromEntries(kinds.map(kind => [kind, []]));
    function reserve(kind, cells) {
      patrols[kind].push({ kind, cells });
      for (const cell of cells) free.delete(cell);
    }

    // 宝箱から通路で2歩以内の2マスを、護衛のアヌビス1体に先に確保する。
    const sentryRoutes = [];
    for (const start of junctions) {
      if (distanceToChest[start] > 2) continue;
      for (const next of adjacent(start, size)) {
        if (free.has(next) && distanceToChest[next] <= 2) sentryRoutes.push([start, next]);
      }
    }
    const nearChest = [...free].filter(cell => distanceToChest[cell] <= 3);
    const nearby = new Set(nearChest);
    const routes = nearChest.flatMap(start => adjacent(start, size)
      .filter(next => nearby.has(next)).map(next => [start, next]));
    const placements = sentryRoutes.flatMap(sentry => routes
      .filter(route => route.every(cell => !sentry.includes(cell)))
      .map(route => ({ sentry, route })));
    if (!placements.length) return null;
    const { sentry, route } = sample(placements, random);
    reserve("anubis", sentry);
    reserve("ra", route);

    // 光線と周囲攻撃の範囲も予約し、安全ルートや別の番人と重ならないようにする。
    const ray = [];
    const direction = route[0] - route[1];
    for (let n = 1; n <= 3; n++) {
      const cell = route[0] + direction * n;
      if (!free.has(cell)) break;
      ray.push(cell);
    }
    // 前方が壁なら、次の巡回先へ向かって光線を放つ。
    if (!ray.length) {
      ray.push(route[1]);
      for (let n = 2; n <= 3; n++) {
        const cell = route[0] - direction * n;
        if (!free.has(cell)) break;
        ray.push(cell);
      }
    }
    const flare = adjacent(route[1], size).filter(cell => cell === route[0] || free.has(cell));
    patrols.ra[0].ray = ray;
    patrols.ra[0].flare = flare;
    for (const cell of [...ray, ...flare]) free.delete(cell);

    // 直線3マスが必要なセト・セベクを先に置く。アヌビスは宝箱に近い候補を使う。
    for (const kind of ["set", "sobek", "anubis", "mummy"]) {
      const count = roster.filter(name => name === kind).length - patrols[kind].length;
      if (!count) continue;
      const longPatrol = ["set", "sobek"].includes(kind);
      const routes = [];
      for (const start of junctions) {
        if (!free.has(start)) continue;
        for (const step of [-size, 1, size, -1]) {
          const cells = [start, start + step];
          if (longPatrol) cells.push(start + 2 * step);
          if (cells.every(cell => free.has(cell))) routes.push(cells);
        }
      }
      for (let i = 0; i < count; i++) {
        let options = routes.filter(cells => cells.every(cell => free.has(cell)));
        if (!options.length) return null;
        if (longPatrol) {
          // 往復の端でもう一つの分岐を使うのは、ほかに候補がない場合だけ。
          const spareJunctions = options.filter(cells => !junctions.has(cells[2]));
          if (spareJunctions.length) options = spareJunctions;
        }
        if (kind === "anubis") {
          const nearest = Math.min(...options.map(cells => distanceToChest[cells[0]]));
          options = options.filter(cells => distanceToChest[cells[0]] <= nearest + 3);
        }
        reserve(kind, sample(options, random));
      }
    }

    const flyers = roster.filter(kind => kind === "medjed" || kind === "horus");
    for (let i = 0; i < flyers.length; i++) {
      const starts = [...junctions].filter(cell => free.has(cell));
      const remaining = flyers.length - i;
      if (starts.length < remaining) return null;
      const start = sample(starts, random);
      // 次のメジェドの初期位置を残したうえで、近くの分岐へのワープを優先する。
      const candidates = [...free].filter(cell => cell !== start
        && (starts.length > remaining || !junctions.has(cell)));
      if (!candidates.length) return null;
      const nearby = candidates.filter(cell => {
        const distance = Math.abs(cell % size - start % size)
          + Math.abs(Math.floor(cell / size) - Math.floor(start / size));
        return distance >= 2 && distance <= 6;
      });
      const options = nearby.length ? nearby : candidates;
      const branches = options.filter(cell => junctions.has(cell));
      reserve(flyers[i], [start, sample(branches.length ? branches : options, random)]);
    }
    return kinds.flatMap(kind => patrols[kind]);
  }

  function decorate(grid, random) {
    // atlas.png の0〜2は砂の通路。壁はすべて同じ砂岩ブロック。
    return Uint8Array.from(grid, solid => {
      if (solid) return 3;
      const r = random();
      return r < 0.77 ? 0 : (r < 0.92 ? 1 : 2);
    });
  }

  function generate(difficulty = "easy", seed = (Math.random() * 4294967296) >>> 0) {
    const { size, guardCount, amuletCount } = DIFFICULTIES[difficulty];
    const start = size + 1;
    const random = randomFor(seed);
    const roster = [];
    const regularKinds = Object.keys(GUARDS).filter(kind => kind !== "ra");
    while (roster.length < guardCount - 1) {
      roster.push(...shuffled(regularKinds, random).slice(0, guardCount - 1 - roster.length));
    }
    for (let attempt = 0; attempt <= 24; attempt++) {
      // 分岐が足りなければ、再生成時に少しずつ抜け道を増やす。
      // 最後は柱の間をすべてつなぎ、必要な数の分岐と安全な外周の通路を確保する。
      const fallback = attempt === 24;
      const bridgeCount = fallback ? Infinity : Math.ceil(size / 5) + 2 * Math.min(3, Math.floor(attempt / 3));
      const grid = carve(size, random, bridgeCount);
      const fromStart = explore(grid, size, start);
      const floors = fromStart.cells;
      const farthest = Math.max(...fromStart.distance);
      const farCells = floors.filter(c => fromStart.distance[c] >= farthest * 0.68);
      const chest = fallback ? (size - 4) * size + size - 4 : sample(farCells, random);
      const fromChest = explore(grid, size, chest);
      const keyOptions = floors.filter(c => c !== start && c !== chest
        && fromStart.distance[c] >= farthest * 0.2 && fromChest.distance[c] >= farthest * 0.25);
      const detours = keyOptions.filter(c =>
        fromStart.distance[c] + fromChest.distance[c] > fromStart.distance[chest] + 4);
      const key = fallback ? 2 * size - 2 : sample(detours.length ? detours : keyOptions, random);
      if (key === undefined) continue;

      const safe = new Set();
      protectPath(safe, fromStart.parent, key);
      protectPath(safe, fromChest.parent, key);
      const guards = placeGuards(floors, size, safe, fromChest.distance, roster, random);
      if (!guards) continue;

      const occupied = new Set([start, key, chest, ...guards.flatMap(g => g.cells.concat(g.ray || [], g.flare || []))]);
      const itemCells = shuffled(floors.filter(c => !occupied.has(c)), random);
      const items = itemCells.slice(0, amuletCount).map((cell, i) => ({ cell, type: i % ITEMS.length }));
      return { difficulty, seed, size, grid, tiles: decorate(grid, random), start, key, chest, guards, items };
    }
    throw new Error("迷路を生成できませんでした。");
  }

  // リスタートでは level をそのまま使い、プレイ中の状態だけを初期化する。
  function newRun(level) {
    return {
      level, player: level.start, facing: "front", steps: 0, inventory: ITEMS.map(() => 0), defeated: new Set(), hasKey: false,
      collected: new Set(), startedAt: null, endedAt: null, won: false,
      hits: 0, protectedUntil: 0
    };
  }

  function guardCell(guard, steps) {
    if (guard.kind === "set") return guard.cells[0];
    if (guard.kind === "sobek") return guard.cells[[0, 0, 2, 2, 1, 0][steps % 6]];
    const turn = Math.floor(steps / GUARDS[guard.kind].every);
    const last = guard.cells.length - 1;
    const phase = turn % (2 * last);
    return guard.cells[phase <= last ? phase : 2 * last - phase];
  }

  // 4歩ごとに隣のマスへ。移動の1歩後に予告し、その次の1歩で発動する。
  function raAttack(guard, steps) {
    const phase = steps % 4;
    if (phase !== 1 && phase !== 2) return null;
    const ray = Math.floor(steps / 4) % 2 === 0;
    return { cells: ray ? guard.ray : guard.flare, ray, active: phase === 2 };
  }

  function timeMs(run, now) {
    if (run.startedAt === null) return 0;
    return Math.max(0, (run.endedAt ?? now) - run.startedAt) + run.hits * HIT_MS;
  }

  function move(run, direction, now) {
    const vector = VECTORS[direction];
    if (!vector || run.won) return null;
    const level = run.level;
    const target = run.player + vector[0] + vector[1] * level.size;
    if (level.grid[target] !== 0) return null;

    const before = run.steps;
    const previous = run.player;
    run.startedAt ??= now;
    run.player = target;
    run.steps++;
    run.facing = direction;
    const event = { previous, hit: null, defeated: null, key: false, item: null, chest: null };

    const guard = level.guards.find(g => {
      if (run.defeated.has(g)) return false;
      if ((g.kind === "set" || g.kind === "sobek") && run.steps % GUARDS[g.kind].every === 2
          && g.cells.slice(1).includes(target)) return true;
      if (g.kind === "ra") {
        const attack = raAttack(g, run.steps);
        if (attack?.active && attack.cells.includes(target)) return true;
      }
      const was = guardCell(g, before);
      const next = guardCell(g, run.steps);
      return target === next || (target === was && previous === next);
    });
    if (guard) {
      const type = ITEMS.findIndex(item => item.targets.includes(guard.kind));
      if (type >= 0 && run.inventory[type] > 0) {
        run.inventory[type]--;
        run.defeated.add(guard);
        event.defeated = { kind: guard.kind, amulet: ITEMS[type].name };
      } else if (run.steps > run.protectedUntil) {
        run.hits++;
        run.protectedUntil = run.steps + GRACE_STEPS;
        event.hit = guard.kind;
      }
    }
    if (!run.hasKey && target === level.key) {
      run.hasKey = true;
      event.key = true;
    }
    const item = level.items.find(it => it.cell === target);
    if (item && !run.collected.has(target)) {
      run.collected.add(target);
      run.inventory[item.type]++;
      event.item = ITEMS[item.type];
    }
    if (target === level.chest) {
      event.chest = run.hasKey ? "open" : "locked";
      if (run.hasKey) {
        run.won = true;
        run.endedAt = now;
      }
    }
    return event;
  }

  return { DIFFICULTIES, ITEMS, GUARDS, HIT_MS, generate, newRun, guardCell, raAttack, timeMs, move };
})();

if (typeof module !== "undefined" && module.exports) module.exports = PyramidMaze;
