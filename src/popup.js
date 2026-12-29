// Immediate preferences shared by the popup and the full settings page.
(() => {
  const byId = id => document.getElementById(id);
  const master = byId('clean');
  const google = byId('google');
  const dark = byId('darkMode');
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const theme = () => document.documentElement.classList.toggle('dark', dark.checked || systemDark.matches);
  systemDark.addEventListener('change',theme);
  theme();
  const custom = byId('customEnabled');
  const tabs = [...document.querySelectorAll('.tabs button')];
  const editor = byId('css');
  const controls = [master, dark, google, custom, byId('apply'), byId('clear'), editor];
  const drafts = new Map();
  const state = {};
  let active = tabs[0];
  let ready = false;

  function status(text) {
    byId(byId('quick').hidden ? 'status' : 'quickStatus').textContent = text;
  }

  function refresh() {
    // A legacy selection remains active until the user changes the switch.
    const activeCount = CLEAN_KEYS.filter(key => state[key]).length;
    master.checked = activeCount > 0;
    byId('cleanTitle').textContent = !activeCount ? '청소를 준비중...' :
      activeCount === CLEAN_KEYS.length ? '청소중...' : '일부만 청소중...';
    google.checked = googleEnabled(state);
    dark.checked = state.nrDark===true;
    theme();
    custom.checked = !!state.customEnabled;
  }

  function markDraft() {
    const key = active.dataset.key;
    if (editor.value === state[key]) drafts.delete(key);
    else drafts.set(key, editor.value);
    for (const tab of tabs) tab.classList.toggle('dirty', drafts.has(tab.dataset.key));
    document.querySelector('nav a[href="#styles"]').classList.toggle('dirty', drafts.size > 0);
  }

  function openTab(tab) {
    active = tab;
    for (const button of tabs) button.setAttribute('aria-pressed', String(button === tab));
    const key = tab.dataset.key;
    editor.value = drafts.get(key) ?? state[key] ?? '';
    editor.setAttribute('aria-label', tab.textContent + ' CSS 코드');
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.keys(DEFAULTS).some(key => key in changes)) return;
    for (const key of Object.keys(DEFAULTS)) {
      if (key in changes) state[key] = changes[key].newValue ?? DEFAULTS[key];
    }
    if (!ready) return;
    refresh();
    const key = active.dataset.key;
    if (key in changes && !drafts.has(key)) openTab(active);
  });

  async function save(patch, message = '') {
    const focused = document.activeElement;
    controls.forEach(control => control.disabled = true);
    const page = byId('quick').hidden ? byId('styles') : byId('quick');
    try {
      await chrome.storage.local.set(patch);
      Object.assign(state, patch);
      if (!page.hidden) status(message || (page === byId('styles') ? '저장했습니다.' : ''));
      return true;
    } catch {
      status('저장하지 못했습니다. 다시 시도해 주세요.');
      return false;
    } finally {
      refresh();
      controls.forEach(control => control.disabled = false);
      if (!page.hidden && document.activeElement === document.body && controls.includes(focused)) {
        focused.focus({preventScroll: true});
      }
    }
  }

  master.addEventListener('change', () => {
    save(Object.fromEntries(CLEAN_KEYS.map(key => [key, master.checked])));
  });
  google.addEventListener('change', () => {
    const on = google.checked;
    refresh(); // Show consent only after the write succeeds.
    save(on ? {google: true, googleConsent: true} : {google: false});
  });
  custom.addEventListener('change', () => save({customEnabled: custom.checked}));
  dark.addEventListener('change', () => save({nrDark:dark.checked}));

  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      openTab(tab);
      status(drafts.has(tab.dataset.key) ? '저장 안 됨' : '');
    });
  }
  editor.addEventListener('input', () => {
    markDraft();
    status(drafts.has(active.dataset.key) ? '저장 안 됨' : '');
  });
  async function writeStyle(clear) {
    const tab = active;
    const key = tab.dataset.key;
    if (clear && !confirm(tab.textContent + ' CSS를 삭제할까요? 저장하지 않은 코드도 사라집니다.')) return;
    const patch = clear ? {[key]: ''} : {[key]: editor.value, customEnabled: true};
    const message = clear ? ' CSS를 삭제했습니다.' : ' CSS를 적용했습니다.';
    if (await save(patch, tab.textContent + message)) {
      drafts.delete(key);
      openTab(active);
      markDraft();
    }
  }
  byId('apply').onclick = () => writeStyle(false);
  byId('clear').onclick = () => writeStyle(true);

  chrome.storage.local.get(DEFAULTS).then(saved => {
    // Changes observed during the initial read take precedence.
    Object.assign(state, {...saved, ...state});
    ready = true;
    refresh();
    openTab(active);
    controls.forEach(control => control.disabled = false);
  }).catch(() => {
    status('설정을 불러오지 못했습니다. 설정 화면을 다시 열어 주세요.');
  });
})();
