const { t } = require('../i18n');
'use strict';
// Sources that need a linked account: GitHub, Spotify and Twitch.
const crypto = require('node:crypto');
const http = require('node:http');

// ---------- GitHub (read-only) ----------
async function githubApi(token, path) {
  const res = await fetch(`https://api.github.com${path}`, {
    signal: AbortSignal.timeout(15000),
    headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'home-panel', authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new Error(t('The GitHub token is not valid'));
  if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
  return res.json();
}

const RUN = run => (!run ? 'none' : run.status !== 'completed' ? 'running' : ['success', 'skipped', 'neutral'].includes(run.conclusion) ? 'ok' : 'failed');
const firstLine = s => String(s || '').split('\n')[0].slice(0, 160);
const dayKey = d => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function buildGithub(repos, now = new Date()) {
  const feed = [];
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - 6 + i);
    return { key: dayKey(d), at: d.getTime(), count: 0 };
  });
  for (const r of repos) {
    for (const c of r.commits) {
      const at = new Date(c.commit.author?.date || c.commit.committer?.date);
      const day = days.find(d => d.key === dayKey(at));
      if (day) day.count++;
      feed.push({ kind: 'commit', title: firstLine(c.commit.message), repo: r.name, at: at.getTime() });
    }
    // Only the latest run of each workflow counts, because an old failure may have been fixed since.
    if (RUN(r.run) === 'failed') feed.push({ kind: 'failed', title: t('{name} failed', { name: r.run.name }), repo: r.name, at: Date.parse(r.run.updated_at) });
    for (const i of r.issues) feed.push({ kind: i.pull_request ? 'pr' : 'issue', title: firstLine(i.title), repo: r.name, at: Date.parse(i.created_at) });
  }
  return {
    repos: repos.map(r => ({
      name: r.name, last: firstLine(r.commits[0]?.commit.message) || t('No commits this week'), run: RUN(r.run), runName: r.run?.name || '', branch: r.run?.head_branch || '', runAt: r.run ? Date.parse(r.run.updated_at) : 0,
      prs: r.issues.filter(i => i.pull_request).length, issues: r.issues.filter(i => !i.pull_request).length,
    })),
    feed: feed.sort((a, b) => (b.kind === 'failed') - (a.kind === 'failed') || b.at - a.at).slice(0, 12),
    week: days.map(({ at, count }) => ({ at, count })),
  };
}

async function github(token, names) {
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const settled = await Promise.allSettled(names.map(async full => {
    const [commits, runs, issues] = await Promise.all([
      // An empty repository returns 409, which is not an error.
      githubApi(token, `/repos/${full}/commits?since=${since}&per_page=100`).catch(e => { if (/409/.test(e.message)) return []; throw e; }),
      githubApi(token, `/repos/${full}/actions/runs?per_page=1`).catch(() => ({ workflow_runs: [] })),
      githubApi(token, `/repos/${full}/issues?state=open&per_page=100`).catch(() => []),
    ]);
    return { name: full.split('/')[1], commits, run: runs.workflow_runs?.[0], issues };
  }));
  const ok = settled.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!ok.length) throw settled[0].reason;
  return { ...buildGithub(ok), missing: names.filter((_, i) => settled[i].status === 'rejected') };
}

// ---------- Spotify (PKCE, remote control only) ----------
const SPOTIFY_PORT = 43879;
const REDIRECT = `http://127.0.0.1:${SPOTIFY_PORT}/callback`;
const SCOPES = 'user-read-playback-state user-modify-playback-state';

class Spotify {
  constructor(secrets, artwork) {
    this.secrets = secrets;
    this.artwork = artwork;
    this.token = null;
    this.retryAt = 0;
    this.art = { url: '', image: '', color: '#3a3a40' };
  }

  get linked() {
    return Boolean(this.secrets.get('spotifyClientId') && this.secrets.get('spotifyRefresh'));
  }

  async exchange(params) {
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({ client_id: this.secrets.get('spotifyClientId'), ...params }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (body.error === 'invalid_grant') this.unlink();
      throw new Error(t('Could not open the Spotify session'));
    }
    this.token = { value: body.access_token, until: Date.now() + (body.expires_in - 60) * 1000 };
    if (body.refresh_token) this.secrets.set('spotifyRefresh', body.refresh_token);
  }

  // Returns the login address to open in the browser. Waits for the reply only from this computer.
  async login(onDone) {
    this.stopLogin();
    const verifier = crypto.randomBytes(48).toString('base64url');
    const state = crypto.randomBytes(16).toString('hex');
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, REDIRECT);
      if (url.pathname !== '/callback' || url.searchParams.get('state') !== state) {
        res.writeHead(404).end();
        return;
      }
      let error = null;
      try {
        const code = url.searchParams.get('code');
        if (!code) throw new Error(t('Spotify permission was not granted'));
        await this.exchange({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: verifier });
      } catch (e) {
        error = e;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' });
      res.end(`<!doctype html><meta charset="utf-8"><body style="background:#0b0b0c;color:#f6f6f8;font:24px sans-serif;display:grid;place-items:center;height:100vh;margin:0">${error ? t('Spotify could not be connected. Try again from the panel.') : t('Spotify is connected. You can close this tab.')}`);
      this.stopLogin();
      onDone(error);
    });
    await new Promise((resolve, reject) => server.once('error', reject).listen(SPOTIFY_PORT, '127.0.0.1', resolve));
    this.server = server;
    this.loginTimer = setTimeout(() => this.stopLogin(), 10 * 60 * 1000);
    const q = new URLSearchParams({
      client_id: this.secrets.get('spotifyClientId'), response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES, state,
      code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    });
    return `https://accounts.spotify.com/authorize?${q}`;
  }

  stopLogin() {
    clearTimeout(this.loginTimer);
    this.server?.close();
    this.server = null;
  }

  unlink() {
    this.token = null;
    this.secrets.set('spotifyRefresh', '');
  }

  async call(method, path, body) {
    if (Date.now() < this.retryAt) throw new Error(t('Spotify asks to wait a moment'));
    if (!this.token || Date.now() > this.token.until) {
      // Two refresh requests at once could invalidate the refresh token.
      this.refreshing ||= this.exchange({ grant_type: 'refresh_token', refresh_token: this.secrets.get('spotifyRefresh') }).finally(() => { this.refreshing = null; });
      await this.refreshing;
    }
    const res = await fetch(`https://api.spotify.com/v1/me/player${path}`, {
      method, signal: AbortSignal.timeout(12000), body: body ? JSON.stringify(body) : undefined,
      headers: { authorization: `Bearer ${this.token.value}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    });
    if (res.status === 429) {
      this.retryAt = Date.now() + (Number(res.headers.get('retry-after')) || 30) * 1000;
      throw new Error(t('Spotify asks to wait a moment'));
    }
    if (res.status === 401) this.token = null;
    if (res.status === 404) throw new Error(t('There is no active Spotify device'));
    if (res.status === 403) throw new Error(t('Spotify did not allow this action'));
    if (!res.ok) throw new Error(`Spotify HTTP ${res.status}`);
    const raw = await res.text();
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
  }

  async read() {
    const [player, list] = await Promise.all([this.call('GET', '?additional_types=track,episode'), this.call('GET', '/devices')]);
    const devices = (list?.devices || []).filter(d => d.id && !d.is_restricted).map(d => ({ id: d.id, name: d.name, active: d.is_active }));
    const item = player?.item;
    if (!item) return { title: '', devices };
    const images = item.album?.images || item.images || [];
    // The cover fills the card, so Spotify's largest size (640 pixels) is used.
    const url = images.reduce((best, i) => (!best || (i.width || 0) > (best.width || 0) ? i : best), null)?.url || '';
    if (url && url !== this.art.url) this.art = { url, ...(await this.artwork(url).catch(() => ({ image: '', color: '#3a3a40' }))) };
    return {
      title: item.name, artist: item.artists?.map(a => a.name).join(', ') || item.show?.name || '', cover: url, color: this.art.color,
      playing: player.is_playing, position: player.progress_ms || 0, duration: item.duration_ms || 0, at: Date.now(),
      volume: player.device?.supports_volume === false ? null : player.device?.volume_percent ?? null, device: player.device?.name || '', devices,
    };
  }

  act(action, value) {
    switch (action) {
      case 'play': return this.call('PUT', '/play');
      case 'pause': return this.call('PUT', '/pause');
      case 'next': return this.call('POST', '/next');
      case 'previous': return this.call('POST', '/previous');
      case 'volume': return this.call('PUT', `/volume?volume_percent=${Math.min(100, Math.max(0, Math.round(Number(value)) || 0))}`);
      case 'seek': return this.call('PUT', `/seek?position_ms=${Math.max(0, Math.round(Number(value)) || 0)}`);
      case 'device':
        if (!/^[A-Za-z0-9]{1,80}$/.test(String(value))) throw new Error(t('Invalid device'));
        return this.call('PUT', '', { device_ids: [value] });
      default: throw new Error(t('Invalid action'));
    }
  }
}

// ---------- Twitch ----------
function parseIrc(line) {
  const match = /^(?:@(\S+) )?:(\S+?)!\S+ PRIVMSG #\S+ :(.*)$/.exec(line);
  if (!match) return null;
  const tags = Object.fromEntries((match[1] || '').split(';').map(t => { const i = t.indexOf('='); return [t.slice(0, i), t.slice(i + 1)]; }));
  const body = match[3].replace(/^\u0001ACTION (.*)\u0001$/, '$1').slice(0, 500);
  return { id: tags.id || crypto.randomUUID(), login: match[2], user: (tags['display-name'] || match[2]).slice(0, 40), text: body };
}

// Follows the chat read-only, without an account.
class TwitchChat {
  constructor(onChange) {
    this.onChange = onChange;
    this.messages = [];
    this.channel = '';
    this.wait = 2000;
  }

  join(channel) {
    if (channel === this.channel) return;
    this.channel = channel;
    this.messages = [];
    this.close();
    this.onChange(this.messages);
    if (channel) this.open();
  }

  open() {
    const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    this.ws = ws;
    // Twitch sends a ping every five minutes. A longer silence means the connection is lost.
    const watch = () => {
      clearTimeout(this.alive);
      this.alive = setTimeout(() => {
        if (this.ws !== ws) return;
        this.ws = null;
        ws.close();
        this.open();
      }, 7 * 60000);
    };
    watch();
    ws.onopen = () => {
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws.send(`NICK justinfan${crypto.randomInt(10000, 99999)}`);
      ws.send(`JOIN #${this.channel}`);
      this.wait = 2000;
    };
    ws.onmessage = event => {
      watch();
      let changed = false;
      for (const line of String(event.data).split('\r\n')) {
        if (line.startsWith('PING')) ws.send(line.replace('PING', 'PONG'));
        // Only the server's own lines count, so text typed in chat cannot trigger this.
        const order = /^(?:@(\S+) )?:tmi\.twitch\.tv (CLEARMSG|CLEARCHAT) #\S+(?: :(.*))?$/.exec(line);
        if (order) {
          const target = /(?:^|;)target-msg-id=([^;]+)/.exec(order[1] || '')?.[1];
          this.messages = order[2] === 'CLEARMSG' ? this.messages.filter(m => m.id !== target) : order[3] ? this.messages.filter(m => m.login !== order[3]) : [];
          changed = true;
        }
        const message = parseIrc(line);
        if (message) { this.messages = [...this.messages, message].slice(-40); changed = true; }
      }
      if (changed) this.onChange(this.messages);
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.ws !== ws || !this.channel) return;
      this.timer = setTimeout(() => this.open(), this.wait);
      this.wait = Math.min(this.wait * 2, 60000);
    };
  }

  close() {
    clearTimeout(this.timer);
    clearTimeout(this.alive);
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}

class TwitchLive {
  constructor(secrets) {
    this.secrets = secrets;
    this.token = null;
  }

  async read(channel) {
    const id = this.secrets.get('twitchClientId');
    const secret = this.secrets.get('twitchClientSecret');
    if (!channel || !id || !secret) return { known: false, live: false };
    if (!this.token || Date.now() > this.token.until) {
      const res = await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', signal: AbortSignal.timeout(15000), body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'client_credentials' }) });
      if (!res.ok) throw new Error(t('The Twitch details are not valid'));
      const body = await res.json();
      this.token = { value: body.access_token, until: Date.now() + (body.expires_in - 300) * 1000 };
    }
    const res = await fetch(`https://api.twitch.tv/helix/streams?user_login=${encodeURIComponent(channel)}`, { signal: AbortSignal.timeout(15000), headers: { 'client-id': id, authorization: `Bearer ${this.token.value}` } });
    if (res.status === 401) this.token = null;
    if (!res.ok) throw new Error(`Twitch HTTP ${res.status}`);
    const stream = (await res.json()).data?.[0];
    return stream ? { known: true, live: true, title: stream.title, game: stream.game_name, viewers: stream.viewer_count, since: Date.parse(stream.started_at) } : { known: true, live: false };
  }

  reset() {
    this.token = null;
  }
}

module.exports = { github, buildGithub, Spotify, TwitchChat, TwitchLive, parseIrc, REDIRECT };
