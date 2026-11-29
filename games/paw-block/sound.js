// 音源は同梱の sound-data.js に格納。ローカルのHTMLからも読み込めます。
const sound = (() => {
  let context, musicGain, effectsGain, music, loading;
  let offset = 0, startedAt = 0, playing = false, muted = false, session = 0;
  const buffers = {};
  const voices = new Set();
  function prepare() {
    if (!context) {
      const AudioEngine = window.AudioContext || window.webkitAudioContext;
      if (!AudioEngine) return;
      context = new AudioEngine();
      musicGain = context.createGain();
      effectsGain = context.createGain();
      musicGain.connect(context.destination);
      effectsGain.connect(context.destination);
      volume();
      loading = Promise.all(Object.entries(soundData).map(async ([name, encoded]) => {
        const bytes = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0));
        buffers[name] = await context.decodeAudioData(bytes.buffer);
      })).then(playMusic).catch(() => {});
    }
    context.resume().then(playMusic).catch(() => {});
  }
  function volume() {
    if (!context) return;
    musicGain.gain.value = muted ? 0 : 0.32;
    effectsGain.gain.value = muted ? 0 : 0.6;
  }
  function playMusic() {
    if (!playing || music || !buffers.bgm || context.state !== 'running') return;
    music = context.createBufferSource();
    music.buffer = buffers.bgm;
    music.loop = true;
    music.connect(musicGain);
    music.start(0, offset);
    startedAt = context.currentTime;
  }
  function stop() {
    session++;
    playing = false;
    if (music) {
      offset = (offset + context.currentTime - startedAt) % music.buffer.duration;
      music.stop();
      music.disconnect();
      music = null;
    }
    for (const voice of voices) voice.stop();
    voices.clear();
  }
  function resume() { playing = true; prepare(); }
  function effect(name) {
    if (!context || muted) return;
    const token = session;
    const emit = () => {
      if (session !== token || muted || !buffers[name]) return;
      const voice = context.createBufferSource();
      voice.buffer = buffers[name];
      voice.connect(effectsGain);
      voices.add(voice);
      voice.onended = () => { voices.delete(voice); voice.disconnect(); };
      voice.start();
    };
    if (buffers[name]) emit();
    else if (name === 'over') loading.then(emit);
  }
  document.getElementById('sound-toggle').onclick = e => {
    muted = !muted;
    volume();
    e.currentTarget.textContent = muted ? 'サウンド OFF' : 'サウンド ON';
    e.currentTarget.setAttribute('aria-pressed', String(!muted));
    if (!muted && playing) prepare();
  };
  return { start() { stop(); offset = 0; resume(); }, resume, stop, effect };
})();
