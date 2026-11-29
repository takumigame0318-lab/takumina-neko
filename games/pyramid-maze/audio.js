"use strict";

// 通常アイテムや接触の音より小さいカギの原音に合わせ、再生時の音量を整える。
const PYRAMID_VOLUME = { music: 0.32, item: 0.62, key: 1.8, hit: 0.49, goal: 0.72 };
const PYRAMID_EFFECTS_GAIN = 0.8;

class PyramidAudio {
  constructor() {
    this.Engine = window.AudioContext || window.webkitAudioContext;
    this.ctx = null;
    this.buffers = new Map();
    this.voices = new Map();
    this.outputs = {};
    this.exploring = false;
    this.music = null;
    this.pendingMusic = null;
    this.offset = 0;
    this.enabled = {};

    for (const kind of ["music", "effects"]) {
      const button = document.getElementById(kind + "-toggle");
      const preference = "takumi-maze-" + kind;
      let enabled = true;
      try { enabled = window.localStorage.getItem(preference) !== "off"; } catch {}
      const update = on => {
        this.enabled[kind] = Boolean(this.Engine && on);
        button.setAttribute("aria-pressed", String(this.enabled[kind]));
        button.querySelector("b").textContent = this.enabled[kind] ? "オン" : "オフ";
      };
      update(enabled);
      button.disabled = !this.Engine;
      button.addEventListener("click", () => {
        update(!this.enabled[kind]);
        try { window.localStorage.setItem(preference, this.enabled[kind] ? "on" : "off"); } catch {}
        this.unlock();
        if (kind === "music") this.syncMusic();
        else if (!this.enabled.effects) this.stopEffects();
      });
    }
  }

  // タップやキー入力の中から開始する。読み込み中も迷路の操作は進められる。
  unlock() {
    if (!this.Engine || document.hidden || (!this.enabled.music && !this.enabled.effects)) return;
    if (!this.ctx) {
      try { this.ctx = new this.Engine(); } catch { return; }
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -4;
      limiter.knee.value = 2;
      limiter.ratio.value = 16;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      limiter.connect(this.ctx.destination);
      for (const [name, level] of Object.entries(PYRAMID_VOLUME)) {
        const gain = this.ctx.createGain();
        gain.gain.value = name === "music" ? level : level * PYRAMID_EFFECTS_GAIN;
        gain.connect(limiter);
        this.outputs[name] = gain;
      }
      if (this.enabled.effects) {
        for (const name of ["item", "key", "hit", "goal"]) this.buffer(name);
      }
    }
    if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
    this.syncMusic();
  }

  buffer(name) {
    if (!this.buffers.has(name)) {
      const decode = async () => {
        const encoded = atob(PYRAMID_AUDIO[name]);
        const bytes = new Uint8Array(encoded.length);
        for (let i = 0; i < bytes.length; i++) bytes[i] = encoded.charCodeAt(i);
        return this.ctx.decodeAudioData(bytes.buffer);
      };
      this.buffers.set(name, decode().catch(() => {
        this.buffers.delete(name);
        return null;
      }));
    }
    return this.buffers.get(name);
  }

  syncMusic() {
    if (!this.exploring || !this.enabled.music || document.hidden) {
      this.stopMusic(true);
      return;
    }
    if (!this.ctx || this.music || this.pendingMusic) return;
    const request = {};
    this.pendingMusic = request;
    this.buffer("music").then(buffer => {
      if (this.pendingMusic !== request) return;
      this.pendingMusic = null;
      if (!buffer) return;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      // 原曲は80秒ちょうど。MP3の末尾に残る1〜2フレーム分の余白だけを除く。
      const duration = buffer.duration;
      source.loopEnd = duration >= 80 && duration < 80.06 ? 80 : duration;
      source.connect(this.outputs.music);
      this.offset %= source.loopEnd;
      this.musicStarted = this.ctx.currentTime - this.offset;
      this.music = source;
      source.start(0, this.offset);
    });
  }

  stopMusic(remember) {
    this.pendingMusic = null;
    if (this.music) {
      this.offset = this.ctx.currentTime - this.musicStarted;
      this.music.stop();
      this.music.disconnect();
      this.music = null;
      const volume = this.outputs.music.gain;
      volume.cancelScheduledValues(this.ctx.currentTime);
      volume.setValueAtTime(PYRAMID_VOLUME.music, this.ctx.currentTime);
    }
    if (!remember) this.offset = 0;
  }

  effect(name) {
    if (!this.ctx || !this.enabled.effects || document.hidden) return;
    const previous = this.voices.get(name);
    if (previous?.source) previous.source.stop();
    const voice = { source: null };
    this.voices.set(name, voice);
    this.buffer(name).then(buffer => {
      if (this.voices.get(name) !== voice) return;
      if (!buffer) {
        this.voices.delete(name);
        return;
      }
      const source = this.ctx.createBufferSource();
      voice.source = source;
      source.buffer = buffer;
      source.connect(this.outputs[name]);
      source.onended = () => {
        source.disconnect();
        if (this.voices.get(name) === voice) this.voices.delete(name);
      };
      if (name === "key" && this.music) {
        const now = this.ctx.currentTime, volume = this.outputs.music.gain;
        volume.cancelScheduledValues(now);
        volume.setValueAtTime(volume.value, now);
        volume.linearRampToValueAtTime(0.13, now + 0.04);
        volume.setValueAtTime(0.13, now + 1.0);
        volume.linearRampToValueAtTime(PYRAMID_VOLUME.music, now + 1.35);
      }
      source.start();
    });
  }

  stopEffects() {
    for (const voice of this.voices.values()) {
      if (voice.source) voice.source.stop();
    }
    this.voices.clear();
  }

  step(event) {
    if (event.chest === "open") {
      this.reset();
      this.effect("goal");
      return;
    }
    if (!this.exploring) {
      this.exploring = true;
      this.syncMusic();
    }
    if (event.item) this.effect("item");
    if (event.key) this.effect("key");
    if (event.hit) this.effect("hit");
  }

  reset() {
    this.exploring = false;
    this.stopMusic(false);
    this.stopEffects();
  }

  pause() {
    this.stopMusic(true);
    this.stopEffects();
  }
}
