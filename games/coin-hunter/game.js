/*
 * 巧みなネコ COIN HUNTER / 青空ステージ
 * HTML Canvasで動く、PC・スマホ対応のコイン集めゲームです。
 */
(() => {
  "use strict";

  const canvas = document.querySelector("#game");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const WORLD_WIDTH = 2600;
  const FLOOR_Y = 455;

  // ルールの設定（変更したい場合はここを編集）
  const GAME_SECONDS = 60;
  const MOVE_SPEED = 320;
  const JUMP_SPEED = 720;
  const GRAVITY = 1700;
  const ITEM_INTERVAL = 0.65;
  const POINTS = { coin: 10, fish: 20, can: 50 };
  // 出現率はゲーム内部のみで使用し、UIには表示しません。
  const WEIGHTS = { coin: 0.60, fish: 0.30, can: 0.10 };

  const ui = {
    score: document.querySelector("#score"),
    time: document.querySelector("#time"),
    best: document.querySelector("#best"),
    overlay: document.querySelector("#overlay"),
    title: document.querySelector("#overlay-title"),
    message: document.querySelector("#overlay-text"),
    start: document.querySelector("#start"),
    pause: document.querySelector("#pause"),
    musicToggle: document.querySelector("#music-toggle"),
    seToggle: document.querySelector("#se-toggle"),
    bgm: document.querySelector("#bgm"),
  };

  // 8bit BGM：120 BPM、60秒のオリジナル曲（ループなし）。
  // 再生は「GAME START」ボタンの操作から始め、ブラウザの自動再生制限に対応。
  let musicEnabled = true;
  ui.bgm.loop = false;
  ui.bgm.volume = 0.28; // BGMはSEより控えめ（28%）

  function playBgm(resetToStart = false) {
    if (resetToStart) {
      ui.bgm.pause();
      try { ui.bgm.currentTime = 0; } catch (_) { /* メディア未読み込み時 */ }
    }
    ui.bgm.muted = !musicEnabled;
    const attempt = ui.bgm.play();
    if (attempt && typeof attempt.catch === "function") {
      attempt.catch(error => {
        // 音声を許可しない環境でもゲーム本体はそのまま動かす。
        console.warn("BGMを再生できませんでした:", error.message);
      });
    }
  }

  function pauseBgm() { ui.bgm.pause(); }
  function stopBgm() {
    ui.bgm.pause();
    try { ui.bgm.currentTime = 0; } catch (_) { /* メディア未読み込み時 */ }
  }

  function toggleMusic() {
    musicEnabled = !musicEnabled;
    ui.bgm.muted = !musicEnabled;
    ui.musicToggle.textContent = musicEnabled ? "♪ ON" : "♪ OFF";
    ui.musicToggle.setAttribute("aria-pressed", String(musicEnabled));
    ui.musicToggle.setAttribute("aria-label", musicEnabled ? "BGMをオフにする" : "BGMをオンにする");
  }

  // 効果音：ユーザーが用意した魔王魂の音声ファイルを使います。
  // 取得：すべてレトロ16、ジャンプ：レトロ08、着地：音なし、開始：音なし。
  // レコード時はジングル06を優先し、通常終了時はワンポイント04を鳴らします。
  const SOUND_PATHS = {
    pickup: "assets/maou_se_8bit16.mp3",
    jump: "assets/maou_se_8bit08.mp3",
    timeup: "assets/maou_se_onepoint04.mp3",
    record: "assets/maou_se_jingle06.mp3",
  };
  const SOUND_VOLUMES = { pickup: 0.30, jump: 0.30, timeup: 0.40, record: 0.45 };
  let seEnabled = true;
  let bestAtStart = 0;

  // 同時に2個以上取っても音が途切れないよう、取得音を4チャンネル用意。
  const soundPools = {};
  const soundPositions = {};
  for (const [key, path] of Object.entries(SOUND_PATHS)) {
    const count = key === "pickup" ? 4 : 1;
    soundPools[key] = Array.from({ length: count }, () => {
      const sound = new Audio(path);
      sound.preload = "auto";
      sound.volume = SOUND_VOLUMES[key];
      return sound;
    });
    soundPositions[key] = 0;
  }

  function playEffect(key) {
    if (!seEnabled) return;
    const pool = soundPools[key];
    if (!pool) return;
    const index = soundPositions[key]++ % pool.length;
    const sound = pool[index];
    sound.pause();
    try { sound.currentTime = 0; } catch (_) { /* 未読み込み中 */ }
    const attempt = sound.play();
    if (attempt && typeof attempt.catch === "function") {
      attempt.catch(() => { /* 音声が使えなくてもゲームは継続 */ });
    }
  }

  function stopEffects() {
    for (const pool of Object.values(soundPools)) {
      for (const sound of pool) {
        sound.pause();
        try { sound.currentTime = 0; } catch (_) { /* 未読み込み中 */ }
      }
    }
  }

  function toggleEffects() {
    seEnabled = !seEnabled;
    if (!seEnabled) stopEffects();
    ui.seToggle.textContent = seEnabled ? "SE ON" : "SE OFF";
    ui.seToggle.setAttribute("aria-pressed", String(seEnabled));
    ui.seToggle.setAttribute("aria-label", seEnabled ? "効果音をオフにする" : "効果音をオンにする");
  }

  const paths = {
    sky: "assets/blue-sky-ruins.png",
    platform: "assets/platform.png",
    coin: "assets/coin.png",
    fish: "assets/fish.png",
    can: "assets/cat-can.png",
  };
  const frames = {
    idle: 4,
    walk_right: 6,
    walk_left: 6,
    jump_right_up: 2,
    jump_right_peak: 1,
    jump_right_down: 2,
    jump_left_up: 2,
    jump_left_peak: 1,
    jump_left_down: 2,
    land_right: 2,
    land_left: 2,
  };
  for (const [action, count] of Object.entries(frames)) {
    for (let i = 0; i < count; i++) {
      paths[`${action}_${i}`] = `assets/sprites/${action}_${i}.png`;
    }
  }

  const images = {};
  function getImage(path) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("画像を読み込めません: " + path));
      image.src = path;
    });
  }

  let state = "loading"; // loading / ready / playing / paused / ended
  let player;
  let items = [];
  let particles = [];
  let score = 0;
  let best = 0;
  let timeLeft = GAME_SECONDS;
  let camera = 0;
  let elapsed = 0;
  let spawnTimer = 0;
  let jumpWasDown = false;
  let lastTime = 0;
  let frameHandle = null;
  const input = { left: false, right: false, jump: false };
  const platforms = [
    { x: 0, y: FLOOR_Y, w: WORLD_WIDTH, h: 100 },
    { x: 195, y: 362, w: 165, h: 56 },
    { x: 475, y: 321, w: 165, h: 56 },
    { x: 755, y: 365, w: 185, h: 56 },
    { x: 1070, y: 318, w: 176, h: 56 },
    { x: 1390, y: 360, w: 195, h: 56 },
    { x: 1680, y: 314, w: 180, h: 56 },
    { x: 1950, y: 368, w: 186, h: 56 },
    { x: 2240, y: 315, w: 198, h: 56 },
  ];

  try {
    best = Number(localStorage.getItem("takumina-neko-coin-best")) || 0;
  } catch (_) { /* プライベートモード等では保存なし */ }

  function updateHud() {
    ui.score.textContent = String(score).padStart(6, "0");
    ui.best.textContent = String(best).padStart(6, "0");
    ui.time.textContent = String(Math.ceil(timeLeft)).padStart(2, "0");
  }

  function resetGame() {
    player = {
      x: 85, y: FLOOR_Y - 101,
      width: 75, height: 101,
      vy: 0, onGround: true, direction: "right",
      walkTime: 0, landTime: 0, wasMoving: false,
    };
    items = [];
    particles = [];
    score = 0;
    bestAtStart = best;
    timeLeft = GAME_SECONDS;
    camera = 0;
    elapsed = 0;
    spawnTimer = 0;
    jumpWasDown = false;
    Object.keys(input).forEach(key => input[key] = false);
    updateHud();
  }

  function showOverlay(title, message, buttonText) {
    ui.title.textContent = title;
    ui.message.textContent = message;
    ui.start.textContent = buttonText;
    ui.overlay.classList.remove("hidden");
  }

  function startGame() {
    if (state === "loading") return;
    if (state === "paused") {
      nekoAnalytics.pause(false);
      state = "playing";
      ui.overlay.classList.add("hidden");
      ui.pause.disabled = false;
      lastTime = performance.now();
      playBgm(); // 一時停止前の位置から再開
      frameHandle = requestAnimationFrame(loop);
      return;
    }
    if (frameHandle !== null) cancelAnimationFrame(frameHandle);
    stopEffects(); // 前回のゲーム終了ジングルを止める
    resetGame();
    nekoAnalytics.start();
    window.TakuRanking?.begin("coin-hunter");
    state = "playing";
    ui.overlay.classList.add("hidden");
    ui.pause.disabled = false;
    ui.pause.textContent = "Ⅱ";
    lastTime = performance.now();
    playBgm(true); // 新しいゲームはBGMの冒頭から再生
    frameHandle = requestAnimationFrame(loop);
  }

  function pauseGame() {
    if (state !== "playing") return;
    state = "paused";
    nekoAnalytics.pause(true);
    pauseBgm();
    stopEffects();
    if (frameHandle !== null) cancelAnimationFrame(frameHandle);
    frameHandle = null;
    ui.pause.disabled = true;
    Object.keys(input).forEach(key => input[key] = false);
    showOverlay("PAUSE", "一時停止中です。再開すると続きから遊べます。", "▶ 再開する");
  }

  function finishGame() {
    nekoAnalytics.end("finish", {score});
    state = "ended";
    stopBgm();
    stopEffects();
    // 新記録ならジングル06。新記録でなければ終了音04。
    // 両方を重ねて鳴らさず、タイムアップの直後に1つだけ再生。
    if (score > 0 && score > bestAtStart) playEffect("record");
    else playEffect("timeup");
    ui.pause.disabled = true;
    showOverlay("TIME UP!", `スコア ${score} 点！ ベスト ${best} 点！`, "▶ もう一度遊ぶ");
    window.TakuRanking?.finish(score);
  }

  const random = (min, max) => min + Math.random() * (max - min);

  function spawnItem() {
    const chance = Math.random();
    const type = chance < WEIGHTS.coin ? "coin"
      : chance < WEIGHTS.coin + WEIGHTS.fish ? "fish" : "can";
    const radius = type === "coin" ? 17 : type === "fish" ? 25 : 20;
    // プレイヤーの周辺にも落ちるため、取り逃がしにくい配置
    const nearPlayer = Math.random() < 0.45;
    const center = player.x + player.width / 2;
    const x = nearPlayer ? center + random(-180, 180) : camera + random(45, W - 45);
    items.push({
      x: Math.max(28, Math.min(WORLD_WIDTH - 28, x)),
      y: -35,
      vy: random(135, 220),
      radius, type,
      resting: false, restAge: 0, age: 0,
      bob: random(0, 6.28), collected: false,
    });
  }

  function sparkle(x, y, color, amount = 12) {
    for (let i = 0; i < amount; i++) {
      particles.push({
        x, y, vx: random(-150, 150), vy: random(-170, 10),
        color, life: 0.55, size: Math.round(random(3, 7)),
      });
    }
  }

  function collect(item) {
    score += POINTS[item.type];
    playEffect("pickup"); // コイン・魚・ネコの缶詰で共通
    sparkle(item.x, item.y, item.type === "coin" ? "#ffe676" : item.type === "fish" ? "#66e0ff" : "#eabaff");
    item.collected = true;
    if (score > best) {
      best = score;
      try { localStorage.setItem("takumina-neko-coin-best", String(best)); } catch (_) {}
    }
  }

  function update(dt) {
    elapsed += dt;
    timeLeft = Math.max(0, timeLeft - dt);
    if (timeLeft <= 0) { finishGame(); updateHud(); return; }

    const axis = Number(input.right) - Number(input.left);
    if (axis !== 0) {
      player.x += axis * MOVE_SPEED * dt;
      player.direction = axis < 0 ? "left" : "right";
      player.walkTime += dt;
      player.wasMoving = true;
    } else { player.walkTime = 0; player.wasMoving = false; }
    player.x = Math.max(3, Math.min(WORLD_WIDTH - player.width - 3, player.x));

    if (input.jump && !jumpWasDown && player.onGround) {
      player.vy = -JUMP_SPEED;
      player.onGround = false;
      player.landTime = 0;
      playEffect("jump"); // ジャンプ開始時の1回のみ。着地音はなし。
      sparkle(player.x + player.width / 2, player.y + player.height, "#fff0d0", 6);
    }
    jumpWasDown = input.jump;
    const previousBottom = player.y + player.height;
    player.vy += GRAVITY * dt;
    player.y += player.vy * dt;
    let grounded = false;
    if (player.vy >= 0) {
      for (const p of platforms) {
        const overlap = player.x + player.width - 12 > p.x && player.x + 12 < p.x + p.w;
        if (overlap && previousBottom <= p.y + 8 && player.y + player.height >= p.y) {
          const landing = !player.onGround;
          player.y = p.y - player.height;
          player.vy = 0;
          grounded = true;
          if (landing) { player.landTime = 0.16; sparkle(player.x + player.width / 2, p.y, "#e2f7ff", 7); }
          break;
        }
      }
    }
    player.onGround = grounded;
    if (player.landTime > 0) player.landTime -= dt;
    if (player.y > H + 80) {
      player.y = FLOOR_Y - player.height;
      player.vy = 0;
      player.onGround = true;
    }

    camera = Math.max(0, Math.min(WORLD_WIDTH - W, player.x - W * 0.38));
    spawnTimer += dt;
    while (spawnTimer >= ITEM_INTERVAL) { spawnTimer -= ITEM_INTERVAL; spawnItem(); }

    for (const item of items) {
      item.age += dt;
      if (!item.resting) {
        const oldY = item.y;
        item.vy += 360 * dt;
        item.y += item.vy * dt;
        for (const p of platforms) {
          if (item.x > p.x + 4 && item.x < p.x + p.w - 4 &&
              oldY + item.radius <= p.y + 8 && item.y + item.radius >= p.y) {
            item.y = p.y - item.radius;
            item.vy = 0;
            item.resting = true;
            break;
          }
        }
      } else item.restAge += dt;

      if (Math.abs(item.x - (player.x + player.width / 2)) < player.width / 2 + item.radius - 6 &&
          Math.abs(item.y - (player.y + player.height / 2)) < player.height / 2 + item.radius - 7) {
        collect(item);
      }
    }
    items = items.filter(item => !item.collected && item.y < H + 60 && item.restAge < 4 && item.age < 14);
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 290 * dt;
      p.life -= dt;
    }
    particles = particles.filter(p => p.life > 0);
    updateHud();
  }

  function paintImage(key, x, y, w, h) {
    const img = images[key];
    if (!img || !img.complete || !img.naturalWidth) return;
    ctx.drawImage(img, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function drawPlatforms() {
    const tile = images.platform;
    for (const p of platforms) {
      const sx = p.x - camera;
      if (sx + p.w < 0 || sx > W) continue;
      for (let i = 0; i < p.w; i += 128) {
        const partWidth = Math.min(128, p.w - i);
        if (tile && tile.complete && tile.naturalWidth) {
          ctx.drawImage(tile, 0, 0, partWidth, 56, Math.round(sx + i), p.y, partWidth, 56);
        }
      }
      if (p.y === FLOOR_Y) {
        ctx.fillStyle = "#617a6e";
        const x = Math.max(0, sx);
        const width = Math.max(0, Math.min(W, sx + p.w) - x);
        ctx.fillRect(x, FLOOR_Y + 56, width, H - (FLOOR_Y + 56));
      }
    }
  }

  function playerSprite() {
    const d = player.direction;
    if (!player.onGround) {
      if (player.vy < -190) return `jump_${d}_up_${Math.floor(elapsed * 11) % 2}`;
      if (player.vy < 200) return `jump_${d}_peak_0`;
      return `jump_${d}_down_${Math.floor(elapsed * 11) % 2}`;
    }
    if (player.landTime > 0) return `land_${d}_${Math.floor(elapsed * 11) % 2}`;
    if (player.wasMoving) return `walk_${d}_${Math.floor(player.walkTime * 12) % 6}`;
    return `idle_${Math.floor(elapsed * 4) % 4}`;
  }

  function drawPlayer() {
    const center = player.x + player.width / 2 - camera;
    ctx.fillStyle = "#24364455";
    ctx.beginPath();
    ctx.ellipse(center, FLOOR_Y + 4, player.onGround ? 27 : 17, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // 128×144pxのポーズ画像を足元が揃うように描画
    paintImage(playerSprite(), center - 57, player.y + player.height - 128, 114, 128);
  }

  function drawDrops() {
    const widths = { coin: [42, 42], fish: [70, 44], can: [50, 50] };
    for (const item of items) {
      const sx = item.x - camera;
      if (sx < -80 || sx > W + 80) continue;
      const [w, h] = widths[item.type];
      const bob = item.resting ? Math.sin(elapsed * 5 + item.bob) * 2 : 0;
      ctx.save();
      ctx.shadowColor = item.type === "coin" ? "#ffeb80" : item.type === "fish" ? "#9ceaff" : "#e2a8ff";
      ctx.shadowBlur = 9;
      paintImage(item.type, sx - w / 2, item.y + bob - h / 2, w, h);
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / 0.55);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - camera), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    paintImage("sky", 0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    drawPlatforms();
    drawDrops();
    if (player) drawPlayer();
    drawParticles();
  }

  function loop(timestamp) {
    if (state !== "playing") { frameHandle = null; return; }
    const dt = Math.min(0.045, Math.max(0, (timestamp - lastTime) / 1000));
    lastTime = timestamp;
    update(dt);
    draw();
    frameHandle = state === "playing" ? requestAnimationFrame(loop) : null;
  }

  function bindControl(button) {
    const key = button.dataset.control;
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      // タッチ入力に対応。疑似イベントなどポインターが無い場合も落とさない。
      try { button.setPointerCapture(event.pointerId); } catch (_) {}
      input[key] = true;
    });
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
      button.addEventListener(event, () => input[key] = false);
    }
  }
  document.querySelectorAll("[data-control]").forEach(bindControl);
  const keymap = {
    ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
    Space: "jump", ArrowUp: "jump", KeyW: "jump",
  };
  window.addEventListener("keydown", event => {if(document.querySelector("#tk-result[open]"))return;
    const key = keymap[event.code];
    if (key) { event.preventDefault(); input[key] = true; }
  });
  window.addEventListener("keyup", event => {if(document.querySelector("#tk-result[open]"))return;
    const key = keymap[event.code];
    if (key) { event.preventDefault(); input[key] = false; }
  });
  window.addEventListener("blur", () => Object.keys(input).forEach(key => input[key] = false));
  ui.start.addEventListener("click", startGame);
  ui.pause.addEventListener("click", pauseGame);
  ui.musicToggle.addEventListener("click", toggleMusic);
  ui.seToggle.addEventListener("click", toggleEffects);
  // タブから離れた時はゲーム/BGMを停止し、意図せず時間が減るのを防ぐ。
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") pauseGame();
  });
  window.addEventListener("pagehide", () => { pauseBgm(); stopEffects(); });

  resetGame();
  Promise.all(Object.entries(paths).map(async ([key, path]) => [key, await getImage(path)]))
    .then(loaded => {
      loaded.forEach(([key, img]) => images[key] = img);
      state = "ready";
      ui.start.disabled = false;
      ui.start.textContent = "▶ GAME START";
      draw();
    })
    .catch(error => {
      console.error(error);
      ui.title.textContent = "画像の読み込みエラー";
      ui.message.textContent = "assetsフォルダのファイルを確認してください。";
      ui.start.textContent = "画像が見つかりません";
    });
})();
