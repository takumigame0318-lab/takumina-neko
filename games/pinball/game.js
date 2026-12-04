/* 巧みなネコ PIXEL PINBALL — HTML5 Canvas trial game.
 * キャラクター画像: ユーザー提供 cat0.png ～ cat5.png をそのまま使用。
 * 操作: ←/A 左、→/D 右、Space / 発射ボタンを長押し→離して発射。
 */
(() => {
  'use strict';

  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d', { alpha: false });
  const W = 480, H = 720, RAD = 9, STEP = 1 / 120;
  ctx.imageSmoothingEnabled = false;
  const $ = id => document.getElementById(id);
  const el = {
    score: $('score'), best: $('best'), balls: $('balls'), msg: $('message'),
    overlay: $('board-overlay'), title: $('overlay-title'), desc: $('overlay-desc'),
    action: $('overlay-action'), restart: $('restart-btn'),
    left: $('left-btn'), right: $('right-btn'), launch: $('launch-btn'),
    cat: $('cat-character'), line: $('cat-line'), sound: $('sound-btn'),
    bgm: $('bgm-btn'), bgmAudio: $('bgm-player'), bgmVolume: $('bgm-volume'), bgmVolumeValue: $('bgm-volume-value'),
    mobBgm: $('mobile-bgm-btn'), mobSfx: $('mobile-sfx-btn'), mobVolume: $('mobile-volume'), mobVolumeValue: $('mobile-volume-value'),
    mobReactImg: $('mobile-reaction-character'), mobReactLine: $('mobile-reaction-line'),
    powerValue: $('power-value'), powerFill: $('power-fill'), powerGauge: $('power-gauge')
  };

  const names = [
    'cat0', 'cat1', 'cat2', 'cat3', 'cat4', 'cat5',
    'ball_still', 'ball_silver', 'flipper_left', 'flipper_right', 'bumper_large',
    'bumper_medium', 'star_medium', 'star_round', 'cat_can_face',
    'launcher_lane', 'launcher_plunger',
    'paw_button', 'board_art'
  ];
  const images = {};
  for (const key of names) {
    const im = new Image();
    im.src = `assets/${key}.png`;
    images[key] = im;
  }

  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const fmt = n => String(Math.floor(n)).padStart(6, '0');
  const circle = (x, y, r, col) => {
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill();
  };
  const sprite = (key, x, y, w, h) => {
    const im = images[key];
    if (im && im.complete && im.naturalWidth) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(im, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    }
  };
  const write = (str, x, y, size = 14, color = '#fbefff') => {
    ctx.font = `900 ${size}px ui-monospace, monospace`;
    ctx.textAlign = 'center'; ctx.fillStyle = '#2a103e'; ctx.fillText(str, x + 2, y + 2);
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  };

  let state = 'intro'; // intro / ready / launching / playing / over
  let score = 0, best = 0, remaining = 3;
  try { best = Number(localStorage.getItem('takumi_neko_pinball_pixel_best_v2')) || 0; } catch (_) {}
  let ball = null;
  // オリジナル8bit効果音：発射・全ターゲット共通・ゲームオーバー。
  // 好みで切り替え可能。ブラウザの仕様で最初のユーザー操作まで再生されません。
  let soundOn = true;
  const SFX_URLS = {
    launch: 'assets/sfx_launch.wav',
    hit: 'assets/sfx_hit.wav',
    gameover: 'assets/sfx_gameover.wav'
  };
  const SOUND_VOLUME = { launch: .58, hit: .40, gameover: .53 };
  const soundPools = { launch: [], hit: [], gameover: [] };
  const MAX_SOUND_CHANNELS = { launch: 2, hit: 5, gameover: 1 };
  let lastHitSoundMs = -1000;
  function primeSounds() {
    if (!soundOn) return;
    for (const type of Object.keys(SFX_URLS)) {
      if (soundPools[type].length) continue;
      const a = new Audio(SFX_URLS[type]);
      a.volume = SOUND_VOLUME[type];
      a.preload = 'auto';
      soundPools[type].push(a);
    }
  }
  function playEffect(type) {
    if (!soundOn || !SFX_URLS[type]) return;
    // 同フレームで重複する衝突音だけ間引き、電子音が割れないように。
    if (type === 'hit' && now - lastHitSoundMs < 60) return;
    if (type === 'hit') lastHitSoundMs = now;
    primeSounds();
    const pool = soundPools[type];
    let player = pool.find(a => a.paused || a.ended);
    if (!player) {
      if (pool.length >= MAX_SOUND_CHANNELS[type]) {
        player = pool[0];
        try { player.pause(); player.currentTime = 0; } catch (_) {}
      } else {
        player = new Audio(SFX_URLS[type]);
        pool.push(player);
      }
    }
    player.volume = SOUND_VOLUME[type];
    try {
      player.currentTime = 0;
      const result = player.play();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (_) { /* 音声が許可されない環境でもゲームは続行 */ }
  }
  function stopSounds() {
    for (const pool of Object.values(soundPools)) {
      for (const audio of pool) {
        try { audio.pause(); audio.currentTime = 0; } catch (_) {}
      }
    }
  }
  // 160 BPM・48秒のオリジナル8bit BGM（ループ）。効果音とは別に制御。
  // ブラウザの自動再生制限に配慮し、操作が行われた時だけ再生を開始する。
  let bgmOn = true;
  let bgmUnlocked = false;
  let bgmVolume = .30;
  el.bgmAudio.volume = bgmVolume;
  function updateBgmUi() {
    el.bgm.textContent = bgmOn ? '♫ BGM：ON' : '♫ BGM：OFF';
    el.bgm.setAttribute('aria-pressed', String(bgmOn));
    el.bgmVolume.value = String(Math.round(bgmVolume * 100));
    el.bgmVolumeValue.textContent = `${Math.round(bgmVolume * 100)}%`;
    el.mobBgm.textContent = bgmOn ? '♫ BGM ON' : '♫ BGM OFF';
    el.mobBgm.setAttribute('aria-pressed', String(bgmOn));
    el.mobVolume.value = String(Math.round(bgmVolume * 100));
    el.mobVolumeValue.textContent = `${Math.round(bgmVolume * 100)}%`;
  }
  function pauseBgm(rewind = false) {
    el.bgmAudio.pause();
    if (rewind) { try { el.bgmAudio.currentTime = 0; } catch (_) {} }
  }
  function syncBgm() {
    if (!bgmOn || !bgmUnlocked || state === 'over' || document.hidden) {
      pauseBgm(); return;
    }
    el.bgmAudio.volume = bgmVolume;
    const result = el.bgmAudio.play();
    if (result && typeof result.catch === 'function') result.catch(() => {
      // 自動再生制限がある端末では、次の操作で再試行する。
    });
  }
  function unlockBgm() {
    bgmUnlocked = true;
    syncBgm();
  }
  updateBgmUi();

  let now = 0, lastTime = 0, accumulator = 0;
  let effectUntil = 0, reaction = -1;
  let reactionUntil = 0, gateCooldown = 0;
  let launchDistance = 0;
  // ボールはバネの押し込みと一緒に動く。ボールの下端とバネ上部の皿が接する。
  // 発射台の外枠 (x=404〜457) の中心に揃える。
  const LAUNCHER_CENTER_X = 431;
  const SPRING_TOP_REST = 622;
  const SPRING_TRAVEL = 40;
  const SPRING_BALL_OFFSET = 20;
  const springTopAt = ratio => SPRING_TOP_REST + SPRING_TRAVEL * clamp(ratio, 0, 1);
  const springBallY = ratio => springTopAt(ratio) - SPRING_BALL_OFFSET;
  let springVisual = 0;
  const MAX_CHARGE_TIME = 1.7; // 1.7秒長押しで最大パワー
  const MIN_LAUNCH_SPEED = 430, MAX_LAUNCH_SPEED = 1260;
  let launchPower = MIN_LAUNCH_SPEED;
  let chargeSeconds = 0, charge = 0, lastLaunchCharge = 0;
  let chargeSource = null;
  let shownPowerPercent = -1;
  let bumperStreak = 0, lastBumperHit = -10000;
  let shake = 0;
  let pointsFlash = null;
  // 待機状態でも先端の間に約45pxの空間を確保（ボールの直径は18px）。
  const FLIPPER_LENGTH = 75;
  const fl = { left: { down: false, angle: .26, pivot: { x: 130, y: 624 }, lastShot: 0 },
               right: { down: false, angle: .26, pivot: { x: 320, y: 624 }, lastShot: 0 } };
  // フリッパーの中心と、盤面下側の落下口の中心を揃える。
  // 盤面背景の左右の柱は x=189 と x=261。中心は x=225。
  const DRAIN_CENTER_X = (fl.left.pivot.x + fl.right.pivot.x) / 2;
  const DRAIN_HALF_WIDTH = 36;
  const DRAIN_LEFT = DRAIN_CENTER_X - DRAIN_HALF_WIDTH;
  const DRAIN_RIGHT = DRAIN_CENTER_X + DRAIN_HALF_WIDTH;
  const DRAIN_RAIL_Y = 690;

  // 肉球バンパーは元の3個に戻す。
  const bumpers = [
    { x: 165, y: 262, r: 25, cooldown: 0, key: 'bumper_medium', size: 64 },
    { x: 302, y: 262, r: 25, cooldown: 0, key: 'bumper_medium', size: 64 },
    { x: 234, y: 332, r: 28, cooldown: 0, key: 'bumper_large', size: 74 }
  ];
  // スターは3個。左上に追加したものも含め、見た目は円形のスターターゲットに統一する。
  const stars = [
    { x: 112, y: 182, r: 22, cooldown: 0, key: 'star_round', size: 58, added: true },
    { x: 119, y: 397, r: 22, cooldown: 0, key: 'star_round', size: 58 },
    { x: 347, y: 397, r: 22, cooldown: 0, key: 'star_round', size: 58 }
  ];
  // ネコの顔が大きい新しい缶詰素材を使用する。
  // ネコ缶の左右間隔を広げる（描画幅40pxに対して約26pxの隙間）。
  const cans = [
    { x: 163, y: 484, r: 21, cooldown: 0 },
    { x: 234, y: 467, r: 21, cooldown: 0 },
    { x: 304, y: 484, r: 21, cooldown: 0 }
  ];
  const sideWalls = [
    [{ x: 47, y: 93 }, { x: 47, y: 512 }],
    [{ x: 399, y: 204 }, { x: 399, y: 510 }],
    [{ x: 47, y: 511 }, { x: 102, y: 578 }],
    [{ x: 399, y: 510 }, { x: 349, y: 578 }],
    [{ x: 102, y: 578 }, { x: 112, y: 624 }],
    [{ x: 349, y: 578 }, { x: 339, y: 624 }]
  ];

  // 台座外周に沿う発射レール。外枠の右辺 x459 に対してレール中心は x436。
  // 上枠 y46 に対して曲線レールの中心は y70。外縁が台座にぴったり接する。
  const curveStart = { x: 436, y: 137 };
  const curveControl1 = { x: 436, y: 88 };
  const curveControl2 = { x: 398, y: 70 };
  const curveEnd = { x: 346, y: 70 };
  const exitControl1 = { x: 325, y: 70 };
  const exitControl2 = { x: 306, y: 86 };
  const exitEnd = { x: 305, y: 102 };
  function cubicBetween(a, b, c, d, t) {
    const u = 1-t;
    return {
      x: u*u*u*a.x + 3*u*u*t*b.x + 3*u*t*t*c.x + t*t*t*d.x,
      y: u*u*u*a.y + 3*u*u*t*b.y + 3*u*t*t*c.y + t*t*t*d.y
    };
  }
  const launchPath = [{ x: LAUNCHER_CENTER_X, y: springBallY(0) }, curveStart];
  // 表示される外周レールと全く同じ2つの曲線を通る。
  for (let i = 1; i <= 40; i++) launchPath.push(cubicBetween(curveStart,curveControl1,curveControl2,curveEnd,i/40));
  for (let i = 1; i <= 16; i++) launchPath.push(cubicBetween(curveEnd,exitControl1,exitControl2,exitEnd,i/16));
  const lengths = [0];
  let totalLength = 0;
  // 充電量によって発射開始座標が変わるため、レールの距離を毎回計算する。
  function updateLaunchLengths() {
    lengths.length = 1;
    lengths[0] = 0;
    for (let i = 1; i < launchPath.length; i++) {
      lengths.push(lengths[i - 1] + Math.hypot(
        launchPath[i].x - launchPath[i - 1].x,
        launchPath[i].y - launchPath[i - 1].y
      ));
    }
    totalLength = lengths[lengths.length - 1];
  }
  updateLaunchLengths();
  function pointOnLaunch(d) {
    d = clamp(d, 0, totalLength);
    for (let i = 1; i < lengths.length; i++) {
      if (d <= lengths[i]) {
        const t = (d - lengths[i - 1]) / Math.max(0.001, lengths[i] - lengths[i - 1]);
        return {
          x: launchPath[i - 1].x + t * (launchPath[i].x - launchPath[i - 1].x),
          y: launchPath[i - 1].y + t * (launchPath[i].y - launchPath[i - 1].y)
        };
      }
    }
    return { ...launchPath[launchPath.length - 1] };
  }

  function updateHud() {
    el.score.textContent = fmt(score);
    el.best.textContent = fmt(best);
    el.balls.textContent = [0,1,2].map(i => i < remaining ? '●' : '○').join(' ');
  }
  function status(text) { el.msg.textContent = text; }
  function updateChargeMeter(force = false) {
    const percent = Math.round(charge * 100);
    if (!force && percent === shownPowerPercent) return;
    shownPowerPercent = percent;
    el.powerValue.textContent = `${percent}%`;
    el.powerFill.style.width = `${percent}%`;
    el.powerGauge.setAttribute('aria-valuenow', String(percent));
  }
  function resetCharge() {
    chargeSource = null; charge = 0; chargeSeconds = 0; springVisual = 0;
    el.launch.classList.remove('active');
    updateChargeMeter(true);
  }
  // PCのSpaceキー・スマホの長押しに共通の操作。
  function beginCharge(source) {
    if (state === 'intro' || state === 'over') start();
    if (state !== 'ready' || chargeSource !== null) return;
    chargeSource = source;
    chargeSeconds = 0; charge = 0;
    el.launch.classList.add('active');
    updateChargeMeter(true);
    status('Space / 発射ボタンを押し続けてパワーをためよう！');
    setCat(3, 'バネをぐぐっと縮めて…', 750);
  }
  function releaseCharge(source) {
    if (chargeSource !== source) return;
    chargeSource = null;
    el.launch.classList.remove('active');
    if (state !== 'ready') { resetCharge(); return; }
    // ごく短いタップにも発射力を付与する。ためた時間により発射速度が変わる。
    launch(Math.max(0.025, charge));
  }
  function cancelCharge(source = chargeSource) {
    if (chargeSource !== source) return;
    resetCharge();
    if (state === 'ready') status('準備OK！ Space / 発射を長押しして、離すと発射！');
  }
  function setCat(i, text, durationMs = 1200) {
    if (reaction !== i) {
      reaction = i;
      el.cat.src = `assets/cat${i}.png`;
      el.cat.alt = ['いつもの表情','目を閉じた表情','うれしい表情','びっくりした表情','心配そうな表情','手を振る表情'][i];
      el.mobReactImg.src = `assets/cat${i}.png`;
      el.mobReactImg.alt = el.cat.alt;
    }
    if (text) {
      el.line.textContent = text;
      el.mobReactLine.textContent = text;
    }
    reactionUntil = durationMs ? now + durationMs : 0;
  }
  function tickCat() {
    if (state === 'over') return;
    if (now < reactionUntil) return;
    const blink = (now % 3900) < 150;
    const idx = blink ? 1 : 0;
    if (reaction !== idx) setCat(idx, '', 0);
  }
  function points(n, text, x, y, catIndex = 2) {
    score += n;
    if (score > best) {
      best = score;
      try { localStorage.setItem('takumi_neko_pinball_pixel_best_v2', String(best)); } catch (_) {}
    }
    updateHud(); status(text);
    pointsFlash = { x, y, value: `+${n}`, until: now + 700 };
    setCat(catIndex, text, 800);
    shake = 3;
  }
  function showOverlay(title, desc, buttonText) {
    el.title.innerHTML = title;
    el.desc.textContent = desc;
    el.action.textContent = buttonText;
    el.overlay.classList.remove('hidden');
  }
  function hideOverlay() { el.overlay.classList.add('hidden'); }

  let rankingStarted = false;
  function start() {
    rankingStarted = false;
    nekoAnalytics.end("abandon");
    score = 0; remaining = 3; updateHud();
    state = 'ready'; ball = { x: LAUNCHER_CENTER_X, y: springBallY(0), vx: 0, vy: 0, r: RAD };
    launchDistance = 0; gateCooldown = 0; pointsFlash = null; bumperStreak = 0; lastBumperHit = -10000;
    resetCharge();
    bumpers.concat(stars, cans).forEach(o => { o.cooldown = 0; });
    fl.left.down = false; fl.right.down = false;
    status('準備OK！ Space / 発射を長押しして、離すと発射！');
    setCat(5, 'さあ、スタート！', 1700);
    hideOverlay();
    primeSounds();
    // 初期表示時はbgmUnlocked=falseなので自動再生しない。
    if (bgmUnlocked) { pauseBgm(true); syncBgm(); }
  }
  function launch(power) {
    if (state !== 'ready') return;
    nekoAnalytics.ensure();
    if (!rankingStarted) { rankingStarted = true; window.TakuRanking?.begin("pinball"); }
    lastLaunchCharge = clamp(power, 0, 1);
    charge = lastLaunchCharge; // メーターは発射時のパワーをしばらく表示
    launchPower = MIN_LAUNCH_SPEED + (MAX_LAUNCH_SPEED - MIN_LAUNCH_SPEED) * lastLaunchCharge;
    updateChargeMeter(true);
    state = 'launching'; launchDistance = 0;
    // キーを離した瞬間、縮んだバネ先端にある位置から連続して発射する。
    const releaseY = springBallY(lastLaunchCharge);
    launchPath[0].y = releaseY;
    updateLaunchLengths();
    springVisual = lastLaunchCharge;
    ball = { x: launchPath[0].x, y: releaseY, vx: 0, vy: 0, r: RAD, entering: true };
    status(`発射パワー ${Math.round(lastLaunchCharge * 100)}%！ レールを上昇中！`);
    setCat(3, 'いっけー！ 発射！', 1000);
    playEffect('launch');
  }
  function drain() {
    bumperStreak = 0;
    remaining--;
    updateHud();
    // ボールを1球失っただけではゲームオーバー音は鳴らさない。
    if (remaining <= 0) {
      state = 'over'; ball = null;
      nekoAnalytics.end('over',{score});
      pauseBgm(true);
      stopSounds();
      playEffect('gameover');
      status(`GAME OVER！ スコア ${score.toLocaleString()} 点`);
      setCat(4, 'またチャレンジしてね！', 0);
      showOverlay('GAME OVER', `スコア ${score.toLocaleString()} 点！ もう一回遊ぼう！`, 'もう一度遊ぶ');
      window.TakuRanking?.finish(score);
    } else {
      state = 'ready'; ball = { x: LAUNCHER_CENTER_X, y: springBallY(0), vx: 0, vy: 0, r: RAD };
      resetCharge();
      status(`あと ${remaining} 球！ Space / 発射を長押ししてね`);
      setCat(4, '次のボールで取り返そう！', 1600);
    }
  }
  function flipSeg(f, isLeft) {
    const x = f.pivot.x, y = f.pivot.y, length = FLIPPER_LENGTH;
    return {
      a: { x, y },
      b: { x: x + (isLeft ? 1 : -1) * Math.cos(f.angle) * length,
           y: y + Math.sin(f.angle) * length }
    };
  }
  function hitSegment(a, b, radius = RAD, bounce = .76, isFlipper = false, flipper = null, isLeft = true) {
    if (!ball) return false;
    const dx = b.x - a.x, dy = b.y - a.y;
    const p = clamp(((ball.x - a.x)*dx + (ball.y - a.y)*dy) / Math.max(1, dx*dx + dy*dy), 0, 1);
    const cx = a.x + p*dx, cy = a.y + p*dy;
    let nx = ball.x - cx, ny = ball.y - cy;
    const dist = Math.hypot(nx, ny);
    const minDist = radius + (isFlipper ? 7 : 4);
    if (dist >= minDist) return false;
    if (dist < 0.0001) { nx = 0; ny = -1; } else { nx /= dist; ny /= dist; }
    ball.x = cx + nx * (minDist + .2);
    ball.y = cy + ny * (minDist + .2);
    const normalVelocity = ball.vx * nx + ball.vy * ny;
    if (normalVelocity < 0) {
      ball.vx -= (1 + bounce) * normalVelocity * nx;
      ball.vy -= (1 + bounce) * normalVelocity * ny;
    }
    if (isFlipper) {
      if (flipper.down && now - flipper.lastShot > 70 && ball.y < 663) {
        flipper.lastShot = now;
        ball.vy = -Math.max(600, 690 - p * 60);
        ball.vx += (isLeft ? 1 : -1) * (45 + p * 115);
        // フリッパーは今回の3種類の効果音には含めない。
      } else if (!flipper.down) {
        // 押していない間は自動で打ち上げない。ボールは中央のすき間へ落下できる。
        ball.vx *= .96;
      }
    }
    return true;
  }
  // 肉球や缶詰に当たると、速度を上げて盤面上部まで跳ね上げる。
  function hitCircle(obj, value, caption, catIdx = 2, boost = 0) {
    if (!ball) return;
    let dx = ball.x - obj.x, dy = ball.y - obj.y;
    let distance = Math.hypot(dx, dy);
    const threshold = RAD + obj.r;
    if (distance >= threshold) return;
    if (distance < .01) { dx = 1; dy = -1; distance = Math.sqrt(2); }
    const nx = dx / distance, ny = dy / distance;
    ball.x = obj.x + nx * (threshold + .5);
    ball.y = obj.y + ny * (threshold + .5);
    if (now < obj.cooldown) return;
    const dot = ball.vx * nx + ball.vy * ny;
    if (dot < 0) {
      ball.vx -= 1.75 * dot * nx;
      ball.vy -= 1.75 * dot * ny;
    }
    if (boost > 0) {
      bumperStreak = now - lastBumperHit < 2300 ? Math.min(5, bumperStreak + 1) : 0;
      lastBumperHit = now;
      // 上まで届く跳ね返りを保ちつつ、壁に寄りすぎない横向き成分を加える。
      const centerward = obj.x > 255 ? -185 : obj.x < 175 ? 185 : (nx >= 0 ? 95 : -95);
      ball.vy = -Math.max(boost + bumperStreak * 13, Math.abs(ball.vy) * .72);
      ball.vx = clamp(ball.vx * .36 + centerward + nx * 36, -330, 330);
    } else {
      ball.vx = clamp(ball.vx * .72 + nx * 95, -390, 390);
      ball.vy = -Math.max(440, Math.abs(ball.vy) * .72);
    }
    points(value, caption, obj.x, obj.y - obj.r, catIdx);
    obj.cooldown = now + 340;
    playEffect('hit');
  }
  function update(dt) {
    // フリッパーは押した時に回転。グラフィックと衝突判定を同じ角度で更新。
    for (const f of [fl.left, fl.right]) {
      const target = f.down ? -.57 : .26;
      const rate = Math.min(1, dt * 20);
      f.angle += (target - f.angle) * rate;
    }
    if (state === 'ready' && ball) {
      if (chargeSource !== null) {
        chargeSeconds = Math.min(MAX_CHARGE_TIME, chargeSeconds + dt);
        charge = chargeSeconds / MAX_CHARGE_TIME;
        updateChargeMeter();
      }
      springVisual = charge;
      ball.x = LAUNCHER_CENTER_X;
      ball.y = springBallY(charge); // バネの縮み具合に完全追従
    } else if (state === 'launching' && ball) {
      springVisual = Math.max(0, springVisual - dt * 7); // 発射時には一気に伸びる
      launchDistance += launchPower * dt;
      if (launchDistance < totalLength) {
        const p = pointOnLaunch(launchDistance);
        ball.x = p.x; ball.y = p.y;
      } else {
        // 短いカーブの出口から左下へ。物理演算に切り替えて自然に落下させる。
        const p = launchPath[launchPath.length - 1];
        ball.x = p.x; ball.y = p.y;
        // 発射パワーで出口の飛び出し速度も変わる（弱=低速、強=高速）。
        ball.vx = -(165 + 365 * lastLaunchCharge);
        ball.vy = 120 + 60 * lastLaunchCharge;
        ball.entering = true;
        state = 'playing';
        status('緩やかなカーブを通過！ フリッパーで打ち返そう！');
      }
    } else if (state === 'playing' && ball) {
      // 重力を少し強め、長時間宙に浮いたような軌道を防ぐ。
      ball.vy += 1160 * dt;
      ball.vx *= 0.9997;
      ball.vy *= 0.9998;
      const sp = Math.hypot(ball.vx, ball.vy);
      if (sp > 1160) { ball.vx *= 1160 / sp; ball.vy *= 1160 / sp; }
      ball.x += ball.vx * dt; ball.y += ball.vy * dt;
      // 発射口を通過する間だけ右壁を開けておき、盤面に入ったら閉じる（再侵入なし）。
      if (ball.entering && ball.x < 385) ball.entering = false;
      if (ball.x < 48 + RAD) { ball.x = 48 + RAD; ball.vx = Math.abs(ball.vx) * .88; }
      if (!ball.entering && ball.x > 398 - RAD) { ball.x = 398 - RAD; ball.vx = -Math.abs(ball.vx) * .88; }
      if (ball.y < 87 + RAD) { ball.y = 87 + RAD; ball.vy = Math.abs(ball.vy) * .86; }
      for (let i = 0; i < sideWalls.length; i++) {
        if (i === 1 && ball.entering) continue; // 右側の発射口のみ一時的に開放
        const seg = sideWalls[i]; hitSegment(seg[0], seg[1], RAD, .8);
      }
      for (const b of bumpers) hitCircle(b, 100, '肉球バンパー BOOST +100！', 2, 805);
      for (const s of stars) hitCircle(s, 250, 'スターターゲット +250！', 5);
      for (const c of cans) hitCircle(c, 150, 'ネコの缶詰 BOOST +150！', 5, 930);
      const L = flipSeg(fl.left, true), R = flipSeg(fl.right, false);
      hitSegment(L.a, L.b, RAD, .26, true, fl.left, true);
      hitSegment(R.a, R.b, RAD, .26, true, fl.right, false);
      // 三角形オブジェの当たり判定・隠れた加速処理も削除済み。
      if (gateCooldown <= now && ball.y < 155 && ball.x > 194 && ball.x < 257 && ball.vy < 0) {
        gateCooldown = now + 1200;
        ball.vy = Math.abs(ball.vy) + 130;
        points(500, 'ネコゲート +500！', 225, 146, 5);
        playEffect('hit');
      }
      // 下枠の左右は壁、真ん中はボールが落ちる開口部。
      // 背景アートと同じ x=189..261 に合わせ、左右非対称な落下を防ぐ。
      if (ball.vy > 0 && ball.y + RAD >= DRAIN_RAIL_Y && ball.y <= DRAIN_RAIL_Y + RAD) {
        const insideHole = ball.x >= DRAIN_LEFT + RAD && ball.x <= DRAIN_RIGHT - RAD;
        if (!insideHole) {
          ball.y = DRAIN_RAIL_Y - RAD;
          ball.vy = -Math.max(80, ball.vy * .23);
          ball.vx += (ball.x < DRAIN_CENTER_X ? 145 : -145);
        }
      }
      if (ball.y > H + 12) drain();
    }
  }

  const starsBg = [];
  let seed = 20261123;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 75; i++) starsBg.push({ x: 60 + rand() * 322, y: 94 + rand() * 530,
    s: 1 + (rand() * 2 | 0), shift: rand() * 1000 });

  // Reference screenshot is used as an actual game-board texture. Moving parts
  // are drawn separately, avoiding static/animated duplicate flippers.
  function drawSpring() {
    // 添付画像と同じ縦長の発射台：紫の角丸枠、黒い溝、白いバネ、ピンクの押し込み板。
    // 背景画像の静止している古いバネ／ぼやけたボールを一度隠し、可動パーツだけを描画。
    const compression = clamp(springVisual, 0, 1);
    const springTop = Math.round(springTopAt(compression));
    const springBottom = 685;
    ctx.save();
    ctx.lineJoin = 'round';ctx.lineCap = 'round';
    // 既存の発射台外枠を維持しつつ、内部を塗り直してダブりを防ぐ。
    ctx.beginPath();ctx.roundRect(404,584,53,115,11);
    ctx.fillStyle = '#210e30'; ctx.fill();
    ctx.lineWidth=4;ctx.strokeStyle='#a640c8';ctx.stroke();
    ctx.beginPath();ctx.roundRect(406,585,49,112,10);
    ctx.lineWidth=2.3;ctx.strokeStyle='#f3a7ef';ctx.stroke();
    ctx.beginPath();ctx.roundRect(410,589,42,104,7);
    ctx.fillStyle='#170b24';ctx.fill();
    // 縦の溝と側面の反射
    ctx.fillStyle='#34193f';ctx.fillRect(414,604,4,78);
    ctx.fillStyle='#39134f';ctx.fillRect(451,600,2,84);
    // spring zig-zag: white, no purple overpaint on top
    ctx.lineWidth=4.2;ctx.strokeStyle='#f7f7ff';
    ctx.beginPath();ctx.moveTo(LAUNCHER_CENTER_X,springTop);
    const loops=12;
    for(let i=1;i<=loops;i++) {
      const yy=springTop+(springBottom-springTop)*i/loops;
      ctx.lineTo(i%2 ? 419 : 442,yy);
    }
    ctx.stroke();
    ctx.lineWidth=1.2;ctx.strokeStyle='#fff';ctx.stroke();
    // lower pink fixed platform
    ctx.fillStyle='#b84cc7';ctx.fillRect(415,683,32,9);
    ctx.fillStyle='#ec88ec';ctx.fillRect(417,683,28,3);
    // upper pink paddle: narrow enough to fit within housing, moves with spring
    const paddleY=springTop-9;
    ctx.fillStyle='#6b276d';ctx.fillRect(412,paddleY+2,37,12);
    ctx.fillStyle='#e978df';ctx.fillRect(414,paddleY,33,11);
    ctx.fillStyle='#ffb9f6';ctx.fillRect(416,paddleY+1,29,3);
    ctx.fillStyle='#bc58bf';ctx.fillRect(414,paddleY+9,33,2);
    ctx.restore();
  }
  function boardBase() {
    const art = images.board_art;
    if (art && art.complete && art.naturalWidth) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(art, 0, 0, W, H);
    } else {
      ctx.fillStyle = '#160821';ctx.fillRect(0,0,W,H);
    }
    drawSpring();
  }
  function boardObjects() {
    // 背景画像内の星を円形スターで上描きし、左上の追加オブジェクトも同じ見た目に統一する。
    // ネコゲートは先ほどの元デザイン（背景画像内の四角いゲート）をそのまま使用する。
    for (const star of stars) {
      sprite('star_round',
        star.x - star.size / 2,
        star.y - star.size / 2,
        star.size, star.size);
    }
    // 背景から旧缶を除去し、新しい黒ネコの顔の缶詰を3個描画。
    // 当たり判定も缶に合わせて拡大しており、同じ位置で+150点になる。
    for (const can of cans) {
      sprite('cat_can_face', can.x - 25, can.y - 29, 50, 58);
    }
    for (const o of [...bumpers, ...stars, ...cans]) {
      if (now < o.cooldown) {
        ctx.save();ctx.globalAlpha=.22;
        ctx.fillStyle = '#efb2ff';ctx.beginPath();ctx.arc(o.x,o.y,o.r+4,0,Math.PI*2);
        ctx.fill();ctx.restore();
      }
    }
    // Flipper pivots and moving art correspond to the reference image positions.
    const L = fl.left, R = fl.right;
    ctx.save();ctx.translate(L.pivot.x,L.pivot.y);ctx.rotate(L.angle);
    sprite('flipper_left', -25, -26, 102, 52);ctx.restore();
    ctx.save();ctx.translate(R.pivot.x,R.pivot.y);ctx.rotate(-R.angle);
    sprite('flipper_right', -77, -26, 102, 52);ctx.restore();
    if (ball) {
      if (state === 'launching') circle(ball.x,ball.y,12,'#e9b8ff77');
      // 発射台上もゲーム中も白銀色の球を使用。直径約20pxでバネの皿に収まる。
      sprite('ball_silver',ball.x-10,ball.y-10,20,20);
    }
    if (state === 'ready') {
      // The original mockup retains only this short launch instruction.
      ctx.save();
      ctx.fillStyle = '#ffe77b';ctx.shadowColor='#764110';ctx.shadowBlur=2;
      ctx.font = '900 15px system-ui,sans-serif';ctx.textAlign='center';
      ctx.fillText(chargeSource !== null ? `発射パワー ${Math.round(charge*100)}%` : '長押しして離して発射', 233, 661);
      ctx.restore();
    }
    if (pointsFlash && now < pointsFlash.until) {
      const alpha = (pointsFlash.until-now)/700;
      ctx.globalAlpha=alpha;
      write(pointsFlash.value,pointsFlash.x,pointsFlash.y-(1-alpha)*32,22,'#ffe37e');
      ctx.globalAlpha=1;
    }
  }
  function render() {
    ctx.save();
    // 小さなヒット演出。
    if (shake > 0) shake=Math.max(0,shake-.15);
    boardBase();boardObjects();ctx.restore();
  }

  function animationFrame(t) {
    if (!lastTime) lastTime = t;
    const delta = Math.min((t - lastTime) / 1000, .045);
    lastTime = t;now = t;
    if (!mobileModalOpen) {
      accumulator += delta;
      let steps = 0;
      while (accumulator >= STEP && steps < 6) {
        update(STEP);accumulator -= STEP;steps++;
      }
      tickCat();
    } else {
      accumulator = 0; // 案Cの情報・設定ダイアログ中はボールを一時停止
    }
    render();requestAnimationFrame(animationFrame);
  }
  function press(which, down) {
    const f = fl[which];
    // フリッパーの操作には今回音を追加しない。
    f.down = down;
    el[which].classList.toggle('active', down);
  }
  function bindButton(button, which) {
    button.addEventListener('pointerdown', e => {
      e.preventDefault();button.setPointerCapture(e.pointerId);press(which,true);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, () => press(which,false));
    }
    // キーボードの Tab + Enter でも押せるようにする。
    button.addEventListener('keydown', e => {if(document.querySelector("#tk-result[open]"))return; if (e.code === 'Enter') press(which,true); });
    button.addEventListener('keyup', e => {if(document.querySelector("#tk-result[open]"))return; if (e.code === 'Enter') press(which,false); });
  }
  // ゲームのボタン／盤面を触れた瞬間にBGMの再生許可を得る。
  document.addEventListener('pointerdown', e => {
    if (e.target === el.bgm || e.target === el.bgmVolume || e.target === el.mobBgm || e.target === el.mobVolume) return;
    unlockBgm();
  }, { passive: true });
  bindButton(el.left, 'left'); bindButton(el.right, 'right');
  // 発射ボタン: pointerdownから離すまでパワーをためる。pointercancel時は誤発射しない。
  let launchPointer = null;
  el.launch.addEventListener('pointerdown', e => {
    if (launchPointer !== null) return;
    e.preventDefault();
    launchPointer = e.pointerId;
    try { el.launch.setPointerCapture(e.pointerId); } catch (_) {}
    beginCharge('touch-button');
  });
  el.launch.addEventListener('pointerup', e => {
    if (e.pointerId !== launchPointer) return;
    launchPointer = null;
    releaseCharge('touch-button');
  });
  function cancelLaunchPointer(e) {
    if (e.pointerId !== launchPointer) return;
    launchPointer = null;
    cancelCharge('touch-button');
  }
  el.launch.addEventListener('pointercancel', cancelLaunchPointer);
  el.launch.addEventListener('lostpointercapture', cancelLaunchPointer);
  el.launch.addEventListener('keydown', e => {if(document.querySelector("#tk-result[open]"))return;
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) {
      e.preventDefault(); beginCharge('enter-button');
    }
  });
  el.launch.addEventListener('keyup', e => {if(document.querySelector("#tk-result[open]"))return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault(); releaseCharge('enter-button');
    }
  });
  el.action.addEventListener('click', () => { start(); unlockBgm(); });
  el.restart.addEventListener('click', () => { start(); unlockBgm(); });
  el.bgm.addEventListener('click', () => {
    bgmOn = !bgmOn;
    updateBgmUi();
    if (bgmOn) unlockBgm();
    else pauseBgm();
  });
  el.bgmVolume.addEventListener('input', () => {
    bgmVolume = Number(el.bgmVolume.value) / 100;
    el.bgmAudio.volume = bgmVolume;
    updateBgmUi();
    if (bgmOn) unlockBgm();
  });
  el.sound.addEventListener('click', () => {
    soundOn = !soundOn;
    el.sound.textContent = soundOn ? '♪ 効果音：ON' : '♪ 効果音：OFF';
    el.sound.setAttribute('aria-pressed', String(soundOn));
    el.mobSfx.textContent = soundOn ? '♪ 効果音 ON' : '♪ 効果音 OFF';
    el.mobSfx.setAttribute('aria-pressed', String(soundOn));
    if (soundOn) primeSounds(); else stopSounds();
  });
  // スマホ専用のコンパクトバーとモーダル。デスクトップ側の既存制御をそのまま利用する。
  el.mobBgm.addEventListener('click', () => el.bgm.click());
  el.mobSfx.addEventListener('click', () => el.sound.click());
  $('mobile-reset-btn').addEventListener('click', () => el.restart.click());
  $('mobile-settings-restart').addEventListener('click', () => { closeMobilePanels(); el.restart.click(); });
  el.mobVolume.addEventListener('input', () => {
    el.bgmVolume.value = el.mobVolume.value;
    el.bgmVolume.dispatchEvent(new Event('input', { bubbles: true }));
  });

  const mobilePanels = ['mobile-help-panel','mobile-reaction-panel','mobile-settings-panel'].map($);
  let lastMobileTrigger = null;
  let mobileModalOpen = false;
  function closeMobilePanels() {
    for (const panel of mobilePanels) panel.hidden = true;
    mobileModalOpen = false;
    $('mobile-help-toggle').setAttribute('aria-expanded', 'false');
    if (lastMobileTrigger && lastMobileTrigger.isConnected) lastMobileTrigger.focus({preventScroll:true});
    lastMobileTrigger = null;
  }
  function openMobilePanel(id, trigger) {
    closeMobilePanels();
    lastMobileTrigger = trigger;
    const panel = $(id);
    panel.hidden = false;
    mobileModalOpen = true;
    if (id === 'mobile-help-panel') $('mobile-help-toggle').setAttribute('aria-expanded', 'true');
    panel.querySelector('.modal-close').focus({preventScroll:true});
  }
  $('mobile-help-toggle').addEventListener('click', e => openMobilePanel('mobile-help-panel', e.currentTarget));
  $('mobile-reaction-open').addEventListener('click', e => openMobilePanel('mobile-reaction-panel', e.currentTarget));
  $('mobile-settings-btn').addEventListener('click', e => openMobilePanel('mobile-settings-panel', e.currentTarget));
  for (const panel of mobilePanels) {
    panel.addEventListener('click', e => {
      if (e.target === panel || e.target.closest('[data-close-modal]')) closeMobilePanels();
    });
  }
  window.addEventListener('keydown', e => {if(document.querySelector("#tk-result[open]"))return;
    if (e.key === 'Escape' && mobilePanels.some(panel => !panel.hidden)) { e.preventDefault(); closeMobilePanels(); }
  });

  // 縦幅に合わせて盤面を自動縮小。比率(480:720)を保持するので歪まず、画面スクロールが不要。
  function fitMobileBoard() {
    const wrap = document.querySelector('.board-wrap');
    if (!window.matchMedia('(max-width: 720px), (max-width: 960px) and (max-height: 500px) and (orientation: landscape)').matches) {
      wrap.style.removeProperty('--fitted-board-width');
      wrap.style.removeProperty('--fitted-board-height');
      return;
    }
    const app = document.querySelector('.app');
    const required = [document.querySelector('.header'), $('mobile-help-toggle'),
      document.querySelector('.touch-controls'), document.querySelector('.power-widget'),
      el.msg, document.querySelector('.mascot-card'), document.querySelector('.mobile-audio')];
    const outerPadding = parseFloat(getComputedStyle(app).paddingTop) + parseFloat(getComputedStyle(app).paddingBottom);
    const used = required.reduce((sum, item) => sum + item.getBoundingClientRect().height,0);
    // 3×上下グループ間のgap + 安全余白。iOSブラウザバーの変化でも高さに余裕を残す。
    const landscape = window.matchMedia('(max-width: 960px) and (max-height: 500px) and (orientation: landscape)').matches;
    const available = landscape ? Math.max(65, document.querySelector('.game-column').clientHeight - $('mobile-help-toggle').getBoundingClientRect().height - document.querySelector('.power-widget').getBoundingClientRect().height - 16) : Math.max(65, (window.visualViewport?.height || window.innerHeight) - used - outerPadding - 36);
    const maxWidth = landscape ? Math.max(90, document.querySelector('.game-column').clientWidth - 104) : Math.max(90, app.getBoundingClientRect().width - 4);
    const width = Math.min(maxWidth, available * 2 / 3);
    wrap.style.setProperty('--fitted-board-width', `${Math.floor(width)}px`);
    wrap.style.setProperty('--fitted-board-height', `${Math.floor(width * 1.5)}px`);
  }
  window.addEventListener('resize', fitMobileBoard, {passive:true});
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fitMobileBoard, {passive:true});
  window.addEventListener('orientationchange', fitMobileBoard, {passive:true});
  fitMobileBoard();

  window.addEventListener('keydown', e => {if(document.querySelector("#tk-result[open]"))return;
    if (['ArrowLeft','ArrowRight','KeyA','KeyD','Space'].includes(e.code)) unlockBgm();
    if (['ArrowLeft','ArrowRight','KeyA','KeyD','Space'].includes(e.code)) e.preventDefault();
    if (['ArrowLeft','KeyA'].includes(e.code)) press('left',true);
    if (['ArrowRight','KeyD'].includes(e.code)) press('right',true);
    if (e.code === 'Space' && !e.repeat) beginCharge('space-key');
  });
  window.addEventListener('keyup', e => {if(document.querySelector("#tk-result[open]"))return;
    if (['ArrowLeft','KeyA'].includes(e.code)) press('left',false);
    if (['ArrowRight','KeyD'].includes(e.code)) press('right',false);
    if (e.code === 'Space') { e.preventDefault(); releaseCharge('space-key'); }
  });
  window.addEventListener('blur', () => {
    press('left', false); press('right', false); cancelCharge(); launchPointer = null;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelCharge(); pauseBgm(); }
    else if (bgmUnlocked) syncBgm();
  });
  // 盤面右下の発射装置でも長押し可能。
  const pointerHalf = new Map();
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX-r.left) * W/r.width;
    if (x > 406 && state === 'ready') {
      pointerHalf.set(e.pointerId, 'charge');
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      beginCharge(`board-${e.pointerId}`); return;
    }
    const side = x < 240 ? 'left' : 'right';
    pointerHalf.set(e.pointerId, side);
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    press(side,true);
  });
  function releaseCanvas(e, canceled = false) {
    const side = pointerHalf.get(e.pointerId);
    if (!side) return;
    pointerHalf.delete(e.pointerId);
    if (side === 'charge') {
      if (canceled) cancelCharge(`board-${e.pointerId}`);
      else releaseCharge(`board-${e.pointerId}`);
    } else if (![...pointerHalf.values()].includes(side)) press(side, false);
  }
  canvas.addEventListener('pointerup', e => releaseCanvas(e));
  canvas.addEventListener('pointercancel', e => releaseCanvas(e, true));
  canvas.addEventListener('lostpointercapture', e => releaseCanvas(e, true));

  updateHud(); updateChargeMeter(true);
  setCat(0, 'ピンボールにチャレンジ！', 0);
  start(); // Show the playable board immediately, like the supplied screenshot.
  requestAnimationFrame(animationFrame);
})();
