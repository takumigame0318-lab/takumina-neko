/* 操作、画面表示、タイム計測。ゲームのルールは maze.js にあります。 */
"use strict";

(() => {
  const get = id => document.getElementById(id);
  const pad = [...document.querySelectorAll("[data-dir]")];
  const levels = [...document.querySelectorAll("[data-level]")];
  const board = get("board");
  const help = get("help");
  const victory = get("victory");
  const keyDirections = {
    ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
    KeyW: "up", KeyS: "down", KeyA: "left", KeyD: "right"
  };

  function formattedTime(ms) {
    const tenths = Math.floor(ms / 100);
    const minutes = String(Math.floor(tenths / 600)).padStart(2, "0");
    const seconds = String(Math.floor(tenths / 10) % 60).padStart(2, "0");
    return minutes + ":" + seconds + "." + (tenths % 10);
  }

  function imageReady(img) {
    if (img.complete) {
      return img.naturalWidth ? Promise.resolve() : Promise.reject(new Error("画像を読み込めません。"));
    }
    return new Promise((resolve, reject) => {
      img.addEventListener("load", resolve, { once: true });
      img.addEventListener("error", reject, { once: true });
    });
  }

  async function start() {
    const atlas = get("atlas-source"), cat = get("cat-source");
    await Promise.all([imageReady(atlas), imageReady(cat)]);
    const renderer = new PyramidRenderer(board, atlas, cat);
    const audio = new PyramidAudio();
    document.querySelectorAll("[data-sprite]").forEach(canvas => renderer.icon(canvas, canvas.dataset.sprite));
    const time = get("time"), notice = get("notice");
    const mobileTime = get("mobile-time");
    let level, run, zoom, manualZoom = null;
    let nextRepeat = Infinity, noticeUntil = Infinity, lastTime = "";
    const held = new Map();

    function freshSeed() {
      let seed;
      if (globalThis.crypto?.getRandomValues) {
        seed = crypto.getRandomValues(new Uint32Array(1))[0];
      } else {
        seed = (Math.random() * 4294967296) >>> 0;
      }
      if (level && seed === level.seed) seed = (seed + 1) >>> 0;
      return seed;
    }

    function setNotice(message, tone, until = Infinity) {
      if (notice.textContent !== message) notice.textContent = message;
      notice.dataset.tone = tone;
      noticeUntil = until;
    }

    function usualNotice() {
      if (!run.steps) return "カギを拾って宝箱へ。最初の一歩で計測開始。";
      return run.hasKey ? "カギを手に、宝箱へ向かおう。" : "金のカギを探そう。護符を拾うと番人を倒せます。";
    }

    function updateClock(now) {
      const label = formattedTime(PyramidMaze.timeMs(run, now));
      if (lastTime !== label) {
        time.textContent = label;
        mobileTime.textContent = label;
        lastTime = label;
      }
    }

    function updateRecord(now) {
      updateClock(now);
      PyramidMaze.ITEMS.forEach((item, i) => {
        get("stock-" + item.art).textContent = String(run.inventory[i]);
      });
      get("guard-count").textContent = "番人 " + (level.guards.length - run.defeated.size) + "体";
      get("mission-label").textContent = run.won ? "探索クリア" : (run.hasKey ? "カギ取得済み" : "探索目標");
      get("mission-text").textContent = run.won ? "宝箱を開けた！" : (run.hasKey ? "宝箱へ向かおう" : "カギを見つけよう");
      get("mission-text").closest(".mission").classList.toggle("done", run.won);
      const missionArt = run.won ? "chest-open" : (run.hasKey ? "chest-closed" : "key");
      const icon = get("mission-icon");
      if (icon.dataset.current !== missionArt) {
        renderer.icon(icon, missionArt);
        icon.dataset.current = missionArt;
      }
      const x = run.player % level.size + 1, y = Math.floor(run.player / level.size) + 1;
      board.setAttribute("aria-label", "迷路。ネコは左から" + x + "、上から" + y + "マス目。"
        + get("mission-text").textContent + "。矢印キーまたは方向ボタンで移動。");
    }

    function showZoom() {
      renderer.setZoom(zoom);
      get("zoom-button").setAttribute("aria-pressed", String(zoom));
      get("zoom-label").textContent = zoom ? "全体表示" : "拡大表示";
      renderer.render(run, performance.now(), true);
    }

    function markHeld(direction) {
      for (const b of pad) b.classList.toggle("held", b.dataset.dir === direction);
    }

    function releaseAll() {
      held.clear();
      nextRepeat = Infinity;
      markHeld(null);
    }

    function resetRun(message) {
      nekoAnalytics.end("abandon");
      audio.reset();
      releaseAll();
      if (victory.open) victory.close();
      run = PyramidMaze.newRun(level);
      renderer.resetMotion();
      updateRecord(performance.now());
      setNotice(message || usualNotice(), "normal");
      showZoom();
    }

    function newMaze(difficulty) {
      level = PyramidMaze.generate(difficulty, freshSeed());
      renderer.setLevel(level);
      zoom = manualZoom ?? (window.matchMedia("(max-width: 760px)").matches && level.size > 15);
      get("map-level").textContent = PyramidMaze.DIFFICULTIES[difficulty].name;
      get("map-size").textContent = level.size + " × " + level.size;
      get("guard-count").textContent = "番人 " + level.guards.length + "体";
      levels.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.level === difficulty)));
      resetRun();
    }

    function step(direction) {
      if (help.open || document.hidden || run.won) return;
      const now = performance.now();
      const event = PyramidMaze.move(run, direction, now);
      if (!event) return;
      if (run.steps > 0) nekoAnalytics.ensure({difficulty:level.difficulty});
      if (run.steps === 1) window.TakuRanking?.begin("pyramid-" + level.difficulty);
      audio.step(event);
      renderer.animateStep(event, now);
      updateRecord(now);
      if (event.chest === "open") {
        nekoAnalytics.end("clear", {clear_seconds: Math.round(PyramidMaze.timeMs(run, now)/1000)});
        releaseAll();
        setNotice("クリア！  " + time.textContent, "success");
        get("victory-time").textContent = time.textContent;
        victory.showModal();
        window.TakuRanking?.finish(Math.round(PyramidMaze.timeMs(run, now)));
      } else if (event.chest === "locked") {
        setNotice("宝箱にはカギがかかっている。金のカギを探そう。", "normal", now + 2800);
      } else if (event.key) {
        setNotice("カギを手に入れた！ 宝箱を開けに行こう。", "success", now + 2800);
      } else if (event.defeated) {
        const { kind, amulet } = event.defeated;
        setNotice(amulet + "で" + PyramidMaze.GUARDS[kind].name + "を倒した！", "success", now + 2300);
      } else if (event.hit) {
        setNotice(PyramidMaze.GUARDS[event.hit].name + "に接触！ +3秒。次の2歩は大丈夫。", "hit", now + 2300);
      } else if (event.item) {
        setNotice(event.item.name + "を入手！ " + event.item.targets.map(k => PyramidMaze.GUARDS[k].name).join("・") + "に有効。", "success", now + 1700);
      } else if (noticeUntil === Infinity) {
        setNotice(usualNotice(), "normal");
      }
      renderer.render(run, now, true);
    }

    function press(id, direction) {
      if (held.has(id) || help.open || run.won || document.hidden) return;
      audio.unlock();
      held.set(id, direction);
      markHeld(direction);
      nextRepeat = performance.now() + 220;
      step(direction);
    }

    function release(id) {
      if (!held.delete(id)) return;
      const direction = [...held.values()].pop();
      markHeld(direction);
      nextRepeat = direction ? performance.now() + 140 : Infinity;
    }

    window.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing || help.open || victory.open) return;
      const direction = keyDirections[event.code] || keyDirections[event.key];
      if (!direction) return;
      event.preventDefault();
      if (!event.repeat) press("key-" + (event.code || event.key), direction);
    });
    window.addEventListener("keyup", event => release("key-" + (event.code || event.key)));
    for (const button of pad) {
      button.addEventListener("pointerdown", event => {
        if (event.button !== 0) return;
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        press("pointer-" + event.pointerId, button.dataset.dir);
      });
      const end = event => release("pointer-" + event.pointerId);
      button.addEventListener("pointerup", event => {
        audio.unlock();
        end(event);
      });
      button.addEventListener("pointercancel", end);
      button.addEventListener("lostpointercapture", end);
      // キーボードでボタンを決定した場合や支援技術からの click にも対応。
      button.addEventListener("click", event => {
        audio.unlock();
        if (event.detail === 0) step(button.dataset.dir);
      });
      button.addEventListener("contextmenu", event => event.preventDefault());
    }
    window.addEventListener("blur", releaseAll);
    document.addEventListener("visibilitychange", () => {
      releaseAll();
      if (document.hidden) audio.pause();
      else audio.syncMusic();
    });
    window.addEventListener("pagehide", () => { releaseAll(); audio.pause(); });
    window.addEventListener("pageshow", () => audio.syncMusic());

    function returnToMap() {
      board.focus({ preventScroll: true });
      if (window.matchMedia("(max-width: 760px)").matches) {
        board.closest(".field").scrollIntoView({ block: "start", behavior: "auto" });
      }
    }
    function playNewMaze() {
      newMaze(level.difficulty);
      returnToMap();
    }
    function restartMaze() {
      resetRun("同じ迷路で再挑戦。最初の一歩で計測開始。");
      returnToMap();
    }
    get("new-maze").addEventListener("click", playNewMaze);
    get("victory-new").addEventListener("click", playNewMaze);
    get("restart").addEventListener("click", restartMaze);
    get("victory-restart").addEventListener("click", restartMaze);
    get("victory-close").addEventListener("click", () => {
      victory.close();
      returnToMap();
    });
    levels.forEach(button => button.addEventListener("click", () => {
      if (button.dataset.level !== level.difficulty) {
        newMaze(button.dataset.level);
        returnToMap();
      }
    }));
    get("zoom-button").addEventListener("click", () => {
      zoom = !zoom;
      manualZoom = zoom;
      showZoom();
    });
    get("help-open").addEventListener("click", () => { releaseAll(); nekoAnalytics.pause(true); help.showModal(); });
    get("help-close").addEventListener("click", () => help.close());
    help.addEventListener("close", () => {releaseAll(); nekoAnalytics.pause(false);});

    newMaze("easy");
    get("load-note").hidden = true;
    function tick(now) {
      if (held.size && now >= nextRepeat) {
        nextRepeat = now + 135;
        step([...held.values()].pop());
      }
      if (now >= noticeUntil && !run.won) setNotice(usualNotice(), "normal");
      updateClock(now);
      renderer.render(run, now);
      window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  start().catch(error => {
    console.error(error);
    get("load-note").textContent = "ゲームを読み込めません。単体HTMLをブラウザで開くか、ZIPを展開して index.html と assets フォルダを一緒に置いてください。";
  });
})();
