const control = name => document.getElementById('entry-' + name);

/** 训练表单的组数/次数预填：跟随桌面「默认组次」，用户已改过则保留 */
const WORKOUT_FALLBACK = { sets: '4', reps: '8' };
function applyWorkoutDefaults(catalog = {}) {
  const defaults = catalog.fitness || {};
  for (const key of ['sets', 'reps']) {
    const field = control(key);
    const value = Number(defaults[key]);
    if (!field || !Number.isInteger(value) || value <= 0) continue;
    if (!field.value || field.value === WORKOUT_FALLBACK[key]) field.value = String(value);
  }
}

export function updateSelect(select, choices, missingLabel) {
  const current = select.dataset.preferred ?? select.value;
  delete select.dataset.preferred;
  select.replaceChildren(...choices.map(([value, title]) => new Option(title, value)));
  if (current && !choices.some(([value]) => value === current)) {
    select.add(new Option(missingLabel || current, current));
  }
  select.value = current || choices[0]?.[0] || '';
}

function picker(anchor, title, items, identify, choose, searchLabel) {
  const old = document.getElementById('choices-' + anchor.name);
  const expanded = old?.open || false;
  const previousSearch = old?.querySelector('input');
  const query = previousSearch?.value || '';
  const restoreFocus = previousSearch && document.activeElement === previousSearch;
  old?.remove();
  if (!items.length) return;
  const panel = document.createElement('details');
  panel.id = 'choices-' + anchor.name;
  panel.className = 'field-options';
  panel.open = expanded;
  const heading = document.createElement('summary');
  heading.textContent = title;
  const list = document.createElement('div');
  list.className = 'option-list';
  function show(query = '') {
    const matches = items.filter(item => identify(item).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    list.replaceChildren();
    for (const item of matches) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = identify(item);
      button.addEventListener('click', () => { choose(item); panel.open = false; anchor.focus(); });
      list.append(button);
    }
    if (!matches.length) list.textContent = '没有匹配的选项';
  }
  panel.append(heading);
  if (searchLabel) {
    const search = document.createElement('input');
    search.type = 'search';
    search.value = query;
    search.placeholder = searchLabel;
    search.setAttribute('aria-label', search.placeholder);
    search.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
    });
    search.addEventListener('input', () => show(search.value));
    panel.append(search);
  }
  panel.append(list);
  anchor.after(panel);
  if (restoreFocus) panel.querySelector('input')?.focus();
  show(query);
}

export const parseTags = raw => [...new Set(raw.split(/[,，、]/).map(tag => tag.trim()).filter(Boolean))];

export function renderCatalogChoices(kind, catalog = {}) {
  if (kind === 'finance') {
    const account = control('accountId');
    const available = (catalog.accounts || []).map(({ id, name }) => [id, name]);
    updateSelect(account, [['', '默认日常消费账户'], ...available],
      account.dataset.accountName ? `${account.dataset.accountName}（上次选择）` : '上次选择的账户');
  }
  if (kind === 'diary') {
    const tags = control('tags');
    picker(tags, '选择标签', catalog.tags || [], value => value, value => {
      const selected = parseTags(tags.value);
      if (selected.includes(value)) return;
      if (selected.length < 8) tags.value = [...selected, value].join('，');
    });
  }
  if (kind === 'workout') {
    const part = control('part');
    updateSelect(part, (catalog.parts || ['其他']).map(value => [value, value]));
    const exercise = control('exercise');
    picker(exercise, '从动作库选择', catalog.exercises || [],
      row => `${row.name} · ${row.part} · ${row.weight} ${row.unit}`, row => {
        exercise.value = row.name;
        part.value = row.part;
        control('weight').value = row.weight;
        control('unit').value = row.unit;
        applyWorkoutDefaults(catalog);
      }, '搜索动作或部位');
    applyWorkoutDefaults(catalog);
  }
  if (kind === 'hobby-log') {
    const hobby = control('hobbyName');
    const id = control('hobbyId');
    hobby.oninput = () => { id.value = ''; };
    picker(hobby, '从爱好列表选择', catalog.hobbies || [],
      row => row.category ? `${row.name} · ${row.category}` : row.name, row => {
        hobby.value = row.name;
        id.value = row.id;
      }, '搜索爱好或分类');
  }
  if (kind === 'career-challenge') {
    const goalName = control('goalName');
    const goalId = control('goalId');
    if (goalName) {
      goalName.oninput = () => { goalId.value = ''; };
      picker(goalName, '从目标列表选择', catalog.goals || [],
        row => row.horizon ? `${row.title} · ${row.horizon}` : row.title, row => {
          goalName.value = row.title;
          goalId.value = row.id;
        }, '搜索目标');
    }
  }
}
