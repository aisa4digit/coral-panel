// Panel başka bir bilgisayarın tarayıcısında açıldığında window.panel'in yerini tutar.
const KEY = 'coral-panel-anahtar';

export async function connect() {
  const given = location.hash.slice(1);
  if (/^[0-9a-f]{64}$/.test(given)) {
    sessionStorage.setItem(KEY, given);
    history.replaceState(null, '', location.pathname);
  }
  const headers = { authorization: `Bearer ${sessionStorage.getItem(KEY) || ''}` };
  const listeners = { state: [], event: [] };
  let initial;
  let first;
  const opened = new Promise(resolve => { first = resolve; });

  const cover = document.createElement('div');
  cover.className = 'offline';
  cover.textContent = 'Coral’a bağlanılıyor';
  document.body.append(cover);

  async function listen() {
    for (;;) {
      try {
        const res = await fetch('/api/stream', { headers });
        if (res.status === 401) { cover.textContent = 'Bu pencerenin izni yok. Coral Panel kısayolundan yeniden aç.'; return; }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let rest = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const lines = (rest + value).split('\n');
          rest = lines.pop();
          for (const line of lines.filter(Boolean)) {
            const [type, ...data] = JSON.parse(line);
            if (type === 'init') {
              cover.hidden = true;
              if (initial) for (const l of listeners.state) l(data[0]);
              initial = data[0];
              first();
            } else if (type === 'state') for (const l of listeners.state) l(data[0]);
            else for (const l of listeners.event) l(...data);
          }
        }
      } catch { /* bağlantı koptu, aşağıda yeniden denenir */ }
      cover.hidden = false;
      cover.textContent = 'Coral ile bağlantı koptu, yeniden deneniyor';
      await new Promise(done => setTimeout(done, 2000));
    }
  }

  window.panel = {
    remote: true,
    async call(name, ...args) {
      if (name === 'init') return { ok: true, value: initial };
      try {
        const res = await fetch('/api/call', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify([name, ...args]) });
        return res.ok ? await res.json() : { ok: false, error: 'Coral isteği kabul etmedi' };
      } catch { return { ok: false, error: 'Coral’a ulaşılamadı' }; }
    },
    onState: listener => listeners.state.push(listener),
    onEvent: listener => listeners.event.push(listener),
  };
  listen();
  await opened;
}
