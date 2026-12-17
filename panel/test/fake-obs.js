'use strict';
// Sınamalar için OBS'in WebSocket sunucusunu taklit eder. Yalnızca panelin kullandığı istekleri bilir.
const crypto = require('node:crypto');
const http = require('node:http');
const { answer } = require('../main/sources/obs');

function encode(text) {
  const body = Buffer.from(text);
  const head = body.length < 126 ? Buffer.from([0x81, body.length]) : body.length < 65536 ? Buffer.from([0x81, 126, body.length >> 8, body.length & 255]) : null;
  if (head) return Buffer.concat([head, body]);
  const long = Buffer.alloc(10);
  long[0] = 0x81; long[1] = 127; long.writeBigUInt64BE(BigInt(body.length), 2);
  return Buffer.concat([long, body]);
}

function fakeObs(password, image = '') {
  const s = {
    scene: 'Oyun', scenes: ['Kapanış', 'Ara', 'Sohbet', 'Oyun', 'Başlıyor'],
    items: [{ sceneItemId: 1, sourceName: 'Oyun yakalama', sceneItemEnabled: true }, { sceneItemId: 2, sourceName: 'Kamera', sceneItemEnabled: true }, { sceneItemId: 3, sourceName: 'Uyarılar', sceneItemEnabled: false }],
    sounds: { Mikrofon: { m: false, v: 1 }, Masaüstü: { m: false, v: 0.2 }, Müzik: { m: true, v: 0.05 } }, stream: false, record: false, paused: false, replay: false, log: [], at: Date.now(),
  };
  const sockets = new Set();
  const wires = new Set();
  const event = (eventType, eventData = {}) => { for (const send of sockets) send({ op: 5, d: { eventType, eventData } }); };
  s.event = event;
  const answers = {
    GetSceneList: () => ({ currentProgramSceneName: s.scene, scenes: s.scenes.map(sceneName => ({ sceneName })) }),
    GetInputList: () => ({ inputs: [...Object.keys(s.sounds), 'Kamera'].map(inputName => ({ inputName })) }),
    GetSpecialInputs: () => ({ desktop1: 'Masaüstü', mic1: 'Mikrofon' }),
    GetStreamStatus: () => ({ outputActive: s.stream, outputDuration: s.stream ? Date.now() - s.at : 0, outputBytes: s.stream ? (Date.now() - s.at) * 750 : 0, outputSkippedFrames: 3, outputTotalFrames: 6000 }),
    GetRecordStatus: () => ({ outputActive: s.record, outputPaused: s.paused, outputDuration: s.record ? 65000 : 0 }),
    GetReplayBufferStatus: () => ({ outputActive: s.replay }),
    GetSceneItemList: () => ({ sceneItems: s.items }),
    GetInputMute: d => s.sounds[d.inputName] && { inputMuted: s.sounds[d.inputName].m },
    GetInputVolume: d => s.sounds[d.inputName] && { inputVolumeMul: s.sounds[d.inputName].v },
    GetStats: () => ({ activeFps: 60, cpuUsage: 2.4, availableDiskSpace: 350000, outputTotalFrames: 100, outputSkippedFrames: 0 }),
    GetSourceScreenshot: () => ({ imageData: image }),
    SetCurrentProgramScene: d => { s.scene = d.sceneName; event('CurrentProgramSceneChanged', { sceneName: d.sceneName }); return {}; },
    SetSceneItemEnabled: d => { s.items.find(i => i.sceneItemId === d.sceneItemId).sceneItemEnabled = d.sceneItemEnabled; event('SceneItemEnableStateChanged', { sceneName: s.scene, ...d }); return {}; },
    SetInputMute: d => { s.sounds[d.inputName].m = d.inputMuted; event('InputMuteStateChanged', d); return {}; },
    SetInputVolume: d => { s.sounds[d.inputName].v = d.inputVolumeMul; event('InputVolumeChanged', d); return {}; },
    StartStream: () => { s.stream = true; s.at = Date.now(); event('StreamStateChanged', { outputActive: true }); return {}; },
    StopStream: () => { s.stream = false; event('StreamStateChanged', { outputActive: false }); return {}; },
    StartRecord: () => { s.record = true; event('RecordStateChanged', { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_STARTED' }); return {}; },
    StopRecord: () => { s.record = false; event('RecordStateChanged', { outputActive: false, outputState: 'OBS_WEBSOCKET_OUTPUT_STOPPED', outputPath: 'C:\\Videolar\\kayit.mp4' }); return {}; },
    PauseRecord: () => { s.paused = true; event('RecordStateChanged', { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_PAUSED' }); return {}; },
    ResumeRecord: () => { s.paused = false; event('RecordStateChanged', { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_RESUMED' }); return {}; },
    CreateRecordChapter: () => ({}),
  };
  const server = http.createServer();
  server.on('upgrade', (req, socket) => {
    const accept = crypto.createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: obswebsocket.json\r\n\r\n`);
    const send = value => { if (!socket.destroyed) socket.write(encode(JSON.stringify(value))); };
    const authentication = { challenge: 'deneme-sorusu', salt: 'deneme-tuzu' };
    let buffer = Buffer.alloc(0);
    wires.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => { sockets.delete(send); wires.delete(socket); });
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 6) {
        let size = buffer[1] & 127;
        let at = 2;
        if (size === 126) { size = buffer.readUInt16BE(2); at = 4; }
        if (buffer.length < at + 4 + size) return;
        const mask = buffer.subarray(at, at + 4);
        const body = Buffer.from(buffer.subarray(at + 4, at + 4 + size).map((v, i) => v ^ mask[i % 4]));
        const kind = buffer[0] & 15;
        buffer = buffer.subarray(at + 4 + size);
        if (kind === 8) { socket.end(); return; }
        if (kind !== 1) continue;
        const { op, d } = JSON.parse(body.toString());
        if (op === 1) {
          if (d.authentication !== answer(password, authentication)) { socket.end(Buffer.from([0x88, 2, 4009 >> 8, 4009 & 255])); return; }
          sockets.add(send);
          send({ op: 2, d: { negotiatedRpcVersion: 1 } });
        } else if (op === 6) {
          s.log.push(d.requestType);
          const responseData = answers[d.requestType]?.(d.requestData || {});
          send({ op: 7, d: { requestType: d.requestType, requestId: d.requestId, requestStatus: responseData ? { result: true, code: 100 } : { result: false, code: 600 }, responseData } });
        }
      }
    });
    send({ op: 0, d: { obsWebSocketVersion: '5.6.0', rpcVersion: 1, authentication } });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, s, stop: () => { server.close(); for (const w of wires) w.destroy(); } })));
}

module.exports = { fakeObs };
