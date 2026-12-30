const statusEl = document.getElementById('status');
const form = document.getElementById('pair-form');
const portInput = document.getElementById('port');
const codeInput = document.getElementById('code');
const disconnectBtn = document.getElementById('disconnect');
const messageEl = document.getElementById('message');

function render(state) {
  const on = Boolean(state?.connected);
  statusEl.dataset.on = String(on);
  statusEl.textContent = on ? `연결됨 · 127.0.0.1:${state.port} (${state.tabGroup})` : '연결되지 않음';
  if (state?.port && !portInput.value) portInput.value = state.port;
  disconnectBtn.hidden = !on;
  if (state?.lastError) messageEl.textContent = state.lastError;
}

chrome.runtime.sendMessage({ type: 'state' }, render);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  messageEl.textContent = '페어링 중…';
  chrome.runtime.sendMessage({ type: 'pair', port: portInput.value.trim(), code: codeInput.value.trim() }, (res) => {
    if (res?.ok) {
      messageEl.textContent = '연결되었습니다.';
      chrome.runtime.sendMessage({ type: 'state' }, render);
    } else {
      messageEl.textContent = res?.error || '페어링 실패';
    }
  });
});

disconnectBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'disconnect' }, () => {
    messageEl.textContent = '연결을 끊었습니다.';
    chrome.runtime.sendMessage({ type: 'state' }, render);
  });
});
