const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateFormat = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' });
const quickEntries = ['finance', 'diary', 'workout', 'quick'];
const element = id => document.getElementById(id);

// 录入菜单「全部」按钮的图标：折叠态=九宫格（展开全部），展开态=向上箭头（收起）
const ICON_GRID = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';
const ICON_COLLAPSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';

export function startClock() {
  const time = element('current-time');
  const date = element('current-date');
  const update = () => {
    const now = new Date();
    const localTime = timeFormat.format(now);
    time.textContent = time.dateTime = localTime;
    date.textContent = dateFormat.format(now);
    date.dateTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  update();
  window.addEventListener('pageshow', update);
  document.addEventListener('visibilitychange', update);
  setInterval(update, 15_000);
}

export function renderIdentity(identity, picture) {
  const name = identity?.name || '';
  element('greeting').textContent = name ? `Hi, ${name}` : '你好';
  const initial = Array.from(name)[0] || '';
  element('avatar-initial').textContent = initial.toLocaleUpperCase();
  element('avatar-placeholder').hidden = Boolean(initial);
  const image = element('profile-avatar');
  if (picture?.version === identity?.avatarVersion && picture?.image) {
    image.hidden = false;
    if (image.getAttribute('src') !== picture.image) image.src = picture.image;
  } else {
    image.hidden = true;
    image.removeAttribute('src');
  }
}

export function setupIntakeMenu(select, onSelect) {
  const toggle = element('menu-toggle');
  const quick = element('quick-menu');
  const full = element('all-menu');
  const makeButton = option => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.kind = option.value;
    button.textContent = option.dataset.short || option.label;
    button.addEventListener('click', () => {
      if (onSelect(option.value)) collapseMenu();
    });
    return button;
  };
  for (const kind of quickEntries) {
    const option = [...select.options].find(item => item.value === kind);
    if (option) quick.append(makeButton(option));
  }
  for (const group of select.children) {
    const box = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = group.label;
    const grid = document.createElement('div');
    grid.className = 'menu-grid';
    grid.append(...[...group.children].map(makeButton));
    box.append(heading, grid);
    full.append(box);
  }
  // 菜单三态：collapsed（默认全部收起）→ quick（4 个常用）→ all（全部分类）→ collapsed
  let menuState = 'collapsed';
  function renderMenu() {
    full.hidden = menuState !== 'all';
    quick.hidden = menuState !== 'quick';
    if (menuState === 'all') {
      toggle.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-label', '收起菜单');
      toggle.innerHTML = ICON_COLLAPSE;
    } else {
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', menuState === 'collapsed' ? '展开录入菜单' : '展开全部菜单');
      toggle.innerHTML = ICON_GRID;
    }
  }
  const collapseMenu = () => { menuState = 'collapsed'; renderMenu(); };
  toggle.addEventListener('click', () => {
    menuState = menuState === 'collapsed' ? 'quick' : menuState === 'quick' ? 'all' : 'collapsed';
    renderMenu();
  });
  renderMenu();
  return kind => {
    for (const button of [...quick.querySelectorAll('button'), ...full.querySelectorAll('button')]) {
      button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
    }
  };
}
