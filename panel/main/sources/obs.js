const { t } = require('../i18n');
'use strict';
// Controls OBS on the main PC through the WebSocket server built into OBS (protocol 5).
// Nothing extra runs on the main PC. While OBS is closed, only an occasional connection is attempted.
const crypto = require('node:crypto');

const sha = text => crypto.createHash('sha256').update(text).digest('base64');
const answer = (password, { salt, challenge }) => sha(sha(password + salt) + challenge);

// General, Config, Scenes, Inputs, Outputs and SceneItems events
const EVENTS = 1 | 2 | 4 | 8 | 64 | 128;
const SECOND = 1000;

// OBS stores volume as a multiplier. The cubic curve makes the slider sound even to the ear.
const toPercent = mul => Math.round(Math.cbrt(Math.min(1, Math.max(0, Number(mul) || 0))) * 100);
const toMul = percent => (Math.min(100, Math.max(0, Number(percent) || 0)) / 100) ** 3;

class Obs {
  constructor({ publish, notice, shot }) {
    this.publish = publish;
    this.notice = notice;
    this.shot = shot;
    this.pending = new Map();
    this.next = 1;
    this.run = 0;
    this.pause = 5 * SECOND;
    this.options = { host: '', port: 4455, password: '' };
    this.state = { setup: true };
  }

  set(patch, whole = false) {
    this.state = whole ? patch : { ...this.state, ...patch };
    this.publish(this.state);
  }

  // Connects from scratch when the address or password changes.
  connect(options) {
    this.options = options;
    this.pause = 5 * SECOND;
    this.close();
    if (!options.host) { this.set({ setup: true }, true); return; }
    this.set({ on: false, error: '' }, true);
    this.open();
  }

  close() {
    this.run++;
    for (const name of ['retryTimer', 'openTimer', 'pollTimer', 'refreshTimer', 'shotTimer']) clearTimeout(this[name]);
    // Forget the preview rate, so that the next publish starts the preview again after a reconnect.
    this.every = 0;
    for (const { reject } of this.pending.values()) reject(new Error(t('The OBS connection closed')));
    this.pending.clear();
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(); } catch { /* already closed */ }
  }

  open() {
    const run = this.run;
    let ws;
    try { ws = new WebSocket(`ws://${this.options.host}:${this.options.port}`, 'obswebsocket.json'); } catch { this.lost(run, t('Invalid address')); return; }
    this.ws = ws;
    // A switched-off PC never replies, so this gives up instead of waiting.
    this.openTimer = setTimeout(() => this.lost(run, ''), 6 * SECOND);
    ws.onmessage = event => { if (run === this.run) this.receive(run, event.data); };
    ws.onerror = () => {};
    ws.onclose = event => this.lost(run, event.code === 4009 ? t('Wrong OBS password') : '');
  }

  lost(run, error) {
    if (run !== this.run) return;
    this.close();
    this.set({ on: false, error }, true);
    // Do not bother OBS with endless attempts using a wrong password.
    if (error) this.pause = 60 * SECOND;
    this.retryTimer = setTimeout(() => this.open(), this.pause);
    this.pause = Math.min(this.pause * 1.5, 30 * SECOND);
  }

  receive(run, data) {
    let message;
    try { message = JSON.parse(data); } catch { return; }
    const { op, d } = message;
    if (op === 0) {
      const identify = { rpcVersion: 1, eventSubscriptions: EVENTS };
      if (d.authentication) {
        if (!this.options.password) { this.lost(run, t('OBS asks for a password')); return; }
        identify.authentication = answer(this.options.password, d.authentication);
      }
      this.ws.send(JSON.stringify({ op: 1, d: identify }));
    } else if (op === 2) {
      clearTimeout(this.openTimer);
      this.pause = 5 * SECOND;
      this.refresh().catch(() => {});
      this.poll();
    } else if (op === 5) {
      this.event(d.eventType, d.eventData || {});
    } else if (op === 7) {
      const waiting = this.pending.get(d.requestId);
      if (!waiting) return;
      this.pending.delete(d.requestId);
      clearTimeout(waiting.timer);
      if (d.requestStatus.result) waiting.resolve(d.responseData || {});
      else waiting.reject(Object.assign(new Error(d.requestStatus.comment || `OBS refused the request (${d.requestStatus.code})`), { code: d.requestStatus.code }));
    }
  }

  ask(requestType, requestData) {
    return new Promise((resolve, reject) => {
      if (this.ws?.readyState !== 1) { reject(new Error(t('OBS is not connected'))); return; }
      const requestId = String(this.next++);
      const timer = setTimeout(() => { this.pending.delete(requestId); reject(new Error(t('OBS did not reply'))); }, 8 * SECOND);
      this.pending.set(requestId, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
  }

  quiet(type, data) {
    return this.ask(type, data).catch(() => null);
  }

  async refresh() {
    const run = this.run;
    const [list, inputs, special, stream, record, replay] = await Promise.all([
      this.ask('GetSceneList'), this.ask('GetInputList'), this.quiet('GetSpecialInputs'),
      this.quiet('GetStreamStatus'), this.quiet('GetRecordStatus'), this.quiet('GetReplayBufferStatus'),
    ]);
    const scene = list.currentProgramSceneName || '';
    const first = Object.values(special || {}).filter(Boolean);
    const names = inputs.inputs.map(i => i.inputName).sort((a, b) => first.includes(b) - first.includes(a));
    const [items, ...sounds] = await Promise.all([
      this.quiet('GetSceneItemList', { sceneName: scene }),
      // Sources without sound refuse this request, so only audio sources remain in the list.
      ...names.map(async inputName => {
        const [mute, volume] = await Promise.all([this.quiet('GetInputMute', { inputName }), this.quiet('GetInputVolume', { inputName })]);
        return mute && volume && { name: inputName, muted: mute.inputMuted, volume: toPercent(volume.inputVolumeMul) };
      }),
    ]);
    if (run !== this.run) return;
    const now = Date.now();
    this.set({
      on: true, error: '', scene,
      // OBS lists them from bottom to top.
      scenes: list.scenes.map(s => s.sceneName).reverse(),
      items: (items?.sceneItems || []).map(i => ({ id: i.sceneItemId, name: i.sourceName, on: i.sceneItemEnabled })).reverse(),
      sounds: sounds.filter(Boolean),
      stream: { on: Boolean(stream?.outputActive), since: now - (stream?.outputDuration || 0) },
      record: { on: Boolean(record?.outputActive), paused: Boolean(record?.outputPaused), ms: record?.outputDuration || 0, at: now },
      replay: replay ? { on: replay.outputActive } : null,
    });
  }

  soon() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refresh().catch(() => {}), 150);
  }

  event(type, d) {
    if (type === 'InputMuteStateChanged' || type === 'InputVolumeChanged') {
      const patch = type === 'InputVolumeChanged' ? { volume: toPercent(d.inputVolumeMul) } : { muted: d.inputMuted };
      if (this.state.sounds) this.set({ sounds: this.state.sounds.map(s => (s.name === d.inputName ? { ...s, ...patch } : s)) });
    } else if (type === 'SceneItemEnableStateChanged') {
      if (d.sceneName === this.state.scene) this.set({ items: this.state.items.map(i => (i.id === d.sceneItemId ? { ...i, on: d.sceneItemEnabled } : i)) });
    } else if (type === 'ReplayBufferSaved') {
      this.notice(t('Replay saved'));
    } else if (type === 'ExitStarted') {
      this.lost(this.run, '');
    } else if (/^(CurrentProgramScene|SceneList|SceneName|Input(Created|Removed|Name)|SceneItem(Created|Removed|List)|CurrentSceneCollectionChanged|StreamState|RecordState|ReplayBufferState)/.test(type)) {
      if (type === 'CurrentProgramSceneChanged') this.set({ scene: d.sceneName });
      if (type === 'RecordStateChanged' && d.outputState === 'OBS_WEBSOCKET_OUTPUT_STOPPED') this.notice(d.outputPath ? `Recording finished: ${d.outputPath.split(/[\\/]/).pop()}` : t('Recording finished'));
      this.soon();
      if (/^(Stream|Record)/.test(type)) { clearTimeout(this.pollTimer); this.pollTimer = setTimeout(() => this.poll(), SECOND); }
    }
  }

  // Health is read every five seconds during a stream or recording, and every half minute otherwise.
  async poll() {
    const run = this.run;
    clearTimeout(this.pollTimer);
    const [stats, stream, record] = await Promise.all([this.quiet('GetStats'), this.quiet('GetStreamStatus'), this.quiet('GetRecordStatus')]);
    if (run !== this.run) return;
    // If the PC shuts down suddenly no close event arrives. An unanswered request reveals it.
    if (!stats) { this.lost(run, ''); return; }
    const now = Date.now();
    const before = this.sent;
    this.sent = stream?.outputActive ? { bytes: stream.outputBytes, at: now } : null;
    if (stats) {
      const kbps = before && this.sent && now > before.at ? Math.max(0, Math.round(((this.sent.bytes - before.bytes) * 8) / (now - before.at))) : null;
      const total = stream?.outputActive ? stream.outputTotalFrames : stats.outputTotalFrames;
      const lost = stream?.outputActive ? stream.outputSkippedFrames : stats.outputSkippedFrames;
      const health = { fps: Math.round(stats.activeFps), cpu: Math.round(stats.cpuUsage), free: Math.round(stats.availableDiskSpace) * 1024 ** 2, dropped: total ? Math.round((lost / total) * 1000) / 10 : 0, kbps };
      const patch = { health };
      if (record && this.state.record) patch.record = { on: record.outputActive, paused: record.outputPaused, ms: record.outputDuration || 0, at: now };
      this.set(patch);
    }
    this.pollTimer = setTimeout(() => this.poll(), (stream?.outputActive || record?.outputActive ? 5 : 30) * SECOND);
  }

  // The preview is taken only on request and while the stream page is on screen. Passing 0 seconds stops it.
  preview(seconds) {
    clearTimeout(this.shotTimer);
    this.every = seconds;
    if (seconds) this.look();
    else this.shot('');
  }

  async look() {
    const every = this.every;
    const start = Date.now();
    const ready = this.state.on && this.state.scene;
    // The smooth preview uses a smaller picture. A new request waits for the previous reply, so the rate drops by itself if OBS cannot keep up.
    const size = every < 1 ? { imageWidth: 640, imageCompressionQuality: 60 } : { imageWidth: 960, imageCompressionQuality: 70 };
    const image = ready ? await this.quiet('GetSourceScreenshot', { sourceName: this.state.scene, imageFormat: 'jpg', ...size }) : null;
    if (!this.every || this.every !== every) return;
    this.shot(image?.imageData?.startsWith('data:image/') ? image.imageData : '');
    clearTimeout(this.shotTimer);
    this.shotTimer = setTimeout(() => this.look(), image ? Math.max(30, every * SECOND - (Date.now() - start)) : 2 * SECOND);
  }

  async act(action, target, value) {
    const s = this.state;
    if (!s.on) throw new Error(t('OBS is not connected'));
    const sound = () => { if (!s.sounds.some(i => i.name === target)) throw new Error(t('Audio source not found')); return target; };
    switch (action) {
      case 'scene': {
        if (!s.scenes.includes(target)) throw new Error(t('Scene not found'));
        await this.ask('SetCurrentProgramScene', { sceneName: target });
        return;
      }
      case 'item': {
        if (!s.items.some(i => i.id === target)) throw new Error(t('Source not found'));
        await this.ask('SetSceneItemEnabled', { sceneName: s.scene, sceneItemId: target, sceneItemEnabled: Boolean(value) });
        return;
      }
      case 'mute': await this.ask('SetInputMute', { inputName: sound(), inputMuted: Boolean(value) }); return;
      case 'volume': await this.ask('SetInputVolume', { inputName: sound(), inputVolumeMul: toMul(value) }); return;
      case 'stream': await this.ask(target ? 'StartStream' : 'StopStream'); return;
      case 'record': await this.ask(target ? 'StartRecord' : 'StopRecord'); return;
      case 'pause': await this.ask(target ? 'PauseRecord' : 'ResumeRecord'); return;
      case 'chapter': {
        try { await this.ask('CreateRecordChapter'); } catch { throw new Error('Markers need the OBS recording format "Hybrid MP4" '); }
        this.notice(t('Marker added to the recording'));
        return;
      }
      case 'replay': {
        if (!s.replay) throw new Error(t('Replay Buffer is turned off in the OBS settings'));
        await this.ask(s.replay.on ? 'SaveReplayBuffer' : 'StartReplayBuffer');
        return;
      }
      default: throw new Error(t('Unknown OBS request'));
    }
  }
}

module.exports = { Obs, answer, toPercent, toMul };
