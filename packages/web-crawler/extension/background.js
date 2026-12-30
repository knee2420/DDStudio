// Manifest V3 Service Worker: 로컬 CompanionBridge(ws://127.0.0.1:<port>/ws)와 양방향 RPC를 연결한다.
// 단순 읽기(readTab)는 chrome.scripting(allFrames: true)만 써서 디버거 경고 배너를 띄우지 않는다.

const PROTOCOL_VERSION = 1;
const KEEPALIVE_ALARM = 'companion-keepalive';

let socket = null;
let state = { connected: false, port: '', token: '', tabGroup: 'AI Research', lastError: '' };
const networkLogs = new Map();

async function loadSaved() {
  const stored = await chrome.storage.local.get(['port', 'token', 'tabGroup']);
  state.port = stored.port || '';
  state.token = stored.token || '';
  state.tabGroup = stored.tabGroup || 'AI Research';
}

function send(message) {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

async function reportHello() {
  const tabs = await chrome.tabs.query({});
  send({
    type: 'hello',
    protocolVersion: PROTOCOL_VERSION,
    browser: navigator.userAgent.includes('Edg/') ? 'Edge' : navigator.userAgent.includes('Whale/') ? 'Whale' : 'Chrome',
    profile: 'active',
    tabGroup: state.tabGroup,
    tabsCount: tabs.length,
  });
}

async function connect() {
  await loadSaved();
  if (!state.port || !state.token) return;
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
  try {
    socket = new WebSocket(`ws://127.0.0.1:${state.port}/ws?token=${encodeURIComponent(state.token)}`);
    socket.onopen = () => {
      state.connected = true;
      state.lastError = '';
      chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 0.4 });
      void reportHello();
    };
    socket.onmessage = (event) => {
      void handleRpc(event.data);
    };
    socket.onclose = () => {
      state.connected = false;
      socket = null;
    };
    socket.onerror = () => {
      state.lastError = '로컬 브릿지에 연결할 수 없습니다';
    };
  } catch (error) {
    state.lastError = String(error);
  }
}

async function pair({ port, code }) {
  const response = await fetch(`http://127.0.0.1:${port}/pair`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || '페어링에 실패했습니다');
  await chrome.storage.local.set({ port: String(port), token: body.token, tabGroup: body.tabGroup || 'AI Research' });
  await connect();
  return { ok: true, tabGroup: body.tabGroup || 'AI Research' };
}

async function disconnect() {
  chrome.alarms.clear(KEEPALIVE_ALARM);
  if (socket) socket.close();
  socket = null;
  state.connected = false;
  await chrome.storage.local.remove(['token']);
}

async function ensureTabGroup(tabId, title) {
  try {
    const groups = await chrome.tabGroups.query({ title });
    if (groups.length > 0) {
      await chrome.tabs.group({ groupId: groups[0].id, tabIds: [tabId] });
    } else {
      const groupId = await chrome.tabs.group({ tabIds: [tabId] });
      await chrome.tabGroups.update(groupId, { title, color: 'blue' });
    }
  } catch {
    // 탭 그룹 미지원 환경은 무시
  }
}

function waitForTabComplete(tabId, timeoutMs = 15000) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      setTimeout(resolve, 250);
    };
    const onUpdated = (id, info) => {
      if (id === tabId && info.status === 'complete') done();
    };
    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);
  });
}

async function handleRpc(raw) {
  let req;
  try {
    req = JSON.parse(raw);
  } catch {
    return;
  }
  if (!req.id || !req.method) return;
  try {
    const result = await dispatch(req.method, req.params || {});
    send({ id: req.id, result });
  } catch (error) {
    send({ id: req.id, error: { code: 'network', message: error instanceof Error ? error.message : String(error) } });
  }
}

async function dispatch(method, params) {
  if (method === 'listTabs') {
    const [tabs, groups] = await Promise.all([
      chrome.tabs.query({}),
      chrome.tabGroups ? chrome.tabGroups.query({}).catch(() => []) : Promise.resolve([]),
    ]);
    const groupTitle = new Map(groups.map((g) => [g.id, g.title || state.tabGroup]));
    return tabs
      .filter((tab) => tab.id !== undefined && /^https?:/i.test(tab.url || ''))
      .map((tab) => ({
        tabId: String(tab.id),
        url: tab.url || '',
        title: tab.title || '',
        active: Boolean(tab.active),
        group: tab.groupId > -1 ? (groupTitle.get(tab.groupId) ?? state.tabGroup) : null,
      }));
  }
  if (method === 'openTab') {
    const created = await chrome.tabs.create({ url: params.url, active: !params.background });
    if (params.tabGroup) await ensureTabGroup(created.id, params.tabGroup);
    await waitForTabComplete(created.id);
    const updated = await chrome.tabs.get(created.id);
    return { tabId: String(updated.id), url: updated.url || params.url, title: updated.title || params.url, active: Boolean(updated.active), group: params.tabGroup || null };
  }
  if (method === 'closeTab') {
    await chrome.tabs.remove(Number(params.tabId));
    networkLogs.delete(Number(params.tabId));
    return { closed: true };
  }
  if (method === 'readTab') {
    const tabId = Number(params.tabId);
    const tab = await chrome.tabs.get(tabId);
    const executed = await chrome.scripting.executeScript({
      target: { tabId, allFrames: params.includeFrames !== false },
      func: () => ({ url: location.href, title: document.title, html: document.documentElement ? document.documentElement.outerHTML : '' }),
    });
    const main = executed.find((item) => item.frameId === 0)?.result || executed[0]?.result || { url: tab.url || '', title: tab.title || '', html: '' };
    const frames = executed
      .filter((item) => item.frameId !== 0 && item.result && item.result.html && /^https?:/i.test(item.result.url || ''))
      .map((item) => ({ url: item.result.url, html: item.result.html }));
    return { url: main.url || tab.url || '', title: main.title || tab.title || '', html: main.html, frames };
  }
  if (method === 'act') {
    const tabId = Number(params.tabId);
    const action = params.action;
    if (action.kind === 'navigate') {
      await chrome.tabs.update(tabId, { url: action.url });
      await waitForTabComplete(tabId);
      const tab = await chrome.tabs.get(tabId);
      return { ok: true, url: tab.url || '', title: tab.title || '' };
    }
    if (action.kind === 'wait') {
      await new Promise((resolve) => setTimeout(resolve, Math.min(10000, Math.max(0, action.ms || 0))));
      const tab = await chrome.tabs.get(tabId);
      return { ok: true, url: tab.url || '', title: tab.title || '' };
    }
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      args: [action],
      func: (act) => {
        if (act.kind === 'scroll') {
          const amount = act.amount || 600;
          if (act.direction === 'top') window.scrollTo(0, 0);
          else if (act.direction === 'bottom') window.scrollTo(0, document.body.scrollHeight);
          else window.scrollBy(0, act.direction === 'down' ? amount : -amount);
          return { ok: true, url: location.href, title: document.title };
        }
        if (act.kind === 'click') {
          const el = act.selector ? document.querySelector(act.selector) : null;
          if (!el) return { ok: false, code: 'not_found', message: `요소를 찾지 못했습니다: ${act.selector}` };
          el.scrollIntoView({ block: 'center' });
          el.click();
          return { ok: true, url: location.href, title: document.title };
        }
        if (act.kind === 'type') {
          const el = act.selector ? document.querySelector(act.selector) : null;
          if (!el) return { ok: false, code: 'not_found', message: `입력 칸을 찾지 못했습니다: ${act.selector}` };
          el.focus();
          el.value = (act.clear ? '' : el.value || '') + act.text;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          if (act.submit && el.form) el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit();
          return { ok: true, url: location.href, title: document.title };
        }
        if (act.kind === 'press') {
          document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: act.key, bubbles: true }));
          document.activeElement?.dispatchEvent(new KeyboardEvent('keyup', { key: act.key, bubbles: true }));
          return { ok: true, url: location.href, title: document.title };
        }
        return { ok: false, code: 'bad_address', message: '지원하지 않는 동작입니다' };
      },
    });
    return res?.result || { ok: false, code: 'network', message: '동작 실행 결과를 받지 못했습니다' };
  }
  if (method === 'capture') {
    const tabId = Number(params.tabId);
    const tab = await chrome.tabs.get(tabId);
    const prevActive = tab.active ? null : (await chrome.tabs.query({ windowId: tab.windowId, active: true }))[0];
    if (!tab.active) {
      await chrome.tabs.update(tabId, { active: true });
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    if (prevActive?.id !== undefined) {
      await chrome.tabs.update(prevActive.id, { active: true }).catch(() => undefined);
    }
    return { base64: dataUrl.replace(/^data:image\/png;base64,/, '') };
  }
  if (method === 'readNetwork') {
    return (networkLogs.get(Number(params.tabId)) || []).slice(-(params.limit || 50));
  }
  throw new Error(`알 수 없는 명령: ${method}`);
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === KEEPALIVE_ALARM) {
    if (!state.connected) void connect();
    else send({ type: 'pong' });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'state') {
    void loadSaved().then(() => sendResponse(state));
    return true;
  }
  if (message.type === 'pair') {
    void pair(message).then(sendResponse, (error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === 'disconnect') {
    void disconnect().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});

void connect();
