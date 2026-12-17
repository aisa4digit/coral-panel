const { t } = require('../i18n');
'use strict';
// Kick chat and live status. No account is needed, it uses public data from kick.com.
const crypto = require('node:crypto');

const REALTIME = 'https://web.kick.com/api/v1/realtime/connection';
// If Kick does not return a current key, the last known value is tried.
const FALLBACK = { key: '34bf7a0ff419a2a775b9', cluster: 'us2' };

const slugOf = name => String(name || '').trim().toLowerCase().replace(/_/g, '-');

async function getChannel(name) {
  const res = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(slugOf(name))}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (res.status === 404) throw new Error(t('Kick channel not found'));
  if (!res.ok) throw new Error(`Kick HTTP ${res.status}`);
  return res.json();
}

function parseLive(channel) {
  const stream = channel?.livestream;
  if (!stream?.is_live) return { known: true, live: false };
  const since = Date.parse(`${String(stream.start_time || stream.created_at).replace(' ', 'T')}Z`);
  return { known: true, live: true, title: stream.session_title || '', game: stream.categories?.[0]?.name || '', viewers: stream.viewer_count || 0, since: Number.isFinite(since) ? since : Date.now() };
}

function parseCredentials(body) {
  const found = Array.isArray(body?.data?.connections) ? body.data.connections.find(c => c?.provider === 'pusher')?.credentials : null;
  return found && /^[a-z0-9]{8,40}$/i.test(found.app_key) && /^[a-z0-9-]{1,12}$/i.test(found.cluster) ? { key: found.app_key, cluster: found.cluster } : null;
}

async function credentials() {
  try {
    const res = await fetch(REALTIME, {
      method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ client: { id: crypto.randomUUID(), type: 'web' }, capabilities: { accepted_providers: [{ provider: 'pusher' }] } }),
    });
    return (res.ok && parseCredentials(await res.json())) || FALLBACK;
  } catch {
    return FALLBACK;
  }
}

// Applies a chat event to the message list. Returns the same array if nothing changed.
function applyEvent(messages, event) {
  let data;
  try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return messages; }
  switch (event.event) {
    case 'App\\Events\\ChatMessageEvent': {
      const text = String(data?.content || '').replace(/\[emote:\d+:([^\]]*)\]/g, '$1').trim().slice(0, 500);
      const user = String(data?.sender?.username || '').slice(0, 40);
      if (!text || !user) return messages;
      return [...messages, { id: String(data.id), login: String(data.sender.id), user, text }].slice(-40);
    }
    case 'App\\Events\\MessageDeletedEvent': return messages.filter(m => m.id !== String(data?.message?.id));
    case 'App\\Events\\UserBannedEvent': return messages.filter(m => m.login !== String(data?.user?.id));
    case 'App\\Events\\ChatroomClearEvent': return [];
    default: return messages;
  }
}

class KickChat {
  constructor(onChange) {
    this.onChange = onChange;
    this.messages = [];
    this.channel = '';
    this.wait = 2000;
  }

  join(channel) {
    if (channel === this.channel) return;
    this.close();
    this.channel = channel;
    this.messages = [];
    this.room = 0;
    this.wait = 2000;
    this.onChange(this.messages);
    if (channel) this.open();
  }

  retry() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.open(), this.wait);
    this.wait = Math.min(this.wait * 2, 60000);
  }

  async open() {
    const run = this.run = Symbol('connection');
    try {
      const room = this.room || Number((await getChannel(this.channel)).chatroom?.id);
      if (this.run !== run) return;
      if (!room) throw new Error(t('No chat room'));
      this.room = room;
      const { key, cluster } = await credentials();
      if (this.run !== run) return;
      this.listen(new WebSocket(`wss://ws-${cluster}.pusher.com/app/${key}?protocol=7&client=js&version=8.4.0&flash=false`));
    } catch {
      if (this.run === run) this.retry();
    }
  }

  // If Wi-Fi drops silently the socket does not close. After two minutes of silence it is pinged, and reconnected if no reply comes.
  watch(ws) {
    clearTimeout(this.alive);
    this.alive = setTimeout(() => {
      if (this.ws !== ws) return;
      try { ws.send(JSON.stringify({ event: 'pusher:ping', data: {} })); } catch { /* renewed below */ }
      this.alive = setTimeout(() => {
        if (this.ws !== ws) return;
        this.ws = null;
        ws.close();
        this.retry();
      }, 20000);
    }, 120000);
  }

  listen(ws) {
    this.ws = ws;
    this.watch(ws);
    ws.onmessage = raw => {
      if (this.ws !== ws) return;
      this.watch(ws);
      let event;
      try { event = JSON.parse(raw.data); } catch { return; }
      if (event.event === 'pusher:connection_established') ws.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel: `chatrooms.${this.room}.v2` } }));
      else if (event.event === 'pusher_internal:subscription_succeeded') this.wait = 2000;
      else if (event.event === 'pusher:ping') ws.send(JSON.stringify({ event: 'pusher:pong', data: {} }));
      else if (event.event === 'pusher:error') ws.close();
      else {
        const next = applyEvent(this.messages, event);
        if (next === this.messages) return;
        this.messages = next;
        this.flush();
      }
    };
    ws.onerror = () => {};
    ws.onclose = () => { if (this.ws === ws && this.channel) this.retry(); };
  }

  // Busy streams send dozens of messages per second. The screen updates at most 5 times per second.
  flush() {
    if (this.pending) return;
    this.pending = setTimeout(() => { this.pending = null; this.onChange(this.messages); }, 200);
  }

  close() {
    this.run = null;
    this.channel = '';
    clearTimeout(this.timer);
    clearTimeout(this.pending);
    clearTimeout(this.alive);
    this.pending = null;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}

const readLive = async channel => (channel ? parseLive(await getChannel(channel)) : { known: false, live: false });

module.exports = { KickChat, readLive, parseLive, parseCredentials, applyEvent, slugOf };
