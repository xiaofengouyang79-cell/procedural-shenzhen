// 参数面板：分组折叠 + 滑块（带数值显示与进度填充）
const fmt = (it, v) => {
  const dec = it.step >= 1 ? 0 : it.step >= 0.1 ? 1 : 2;
  return v.toFixed(dec) + (it.unit ? ' ' + it.unit : '');
};

export function buildParamPanel(container, groups, params, { onInput, onCommit }) {
  const inputs = {};
  groups.forEach((g, gi) => {
    const d = document.createElement('details');
    d.className = 'group';
    d.open = gi === 0 || g.id === 'E';
    d.dataset.group = g.id;
    const s = document.createElement('summary');
    s.innerHTML = `<span>${g.title}</span><small>${g.hint || ''}</small>`;
    d.appendChild(s);
    const body = document.createElement('div');
    body.className = 'group-body';
    for (const it of g.items) {
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = `<div class="top"><label for="p-${it.key}">${it.label}</label><output id="o-${it.key}"></output></div>`;
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.id = 'p-' + it.key;
      inp.dataset.key = it.key;
      inp.min = it.min; inp.max = it.max; inp.step = it.step;
      inp.value = params[it.key];
      const out = row.querySelector('output');
      const sync = () => {
        const v = parseFloat(inp.value);
        out.textContent = fmt(it, v);
        inp.style.setProperty('--pct', ((v - it.min) / (it.max - it.min)) * 100 + '%');
      };
      sync();
      inp.addEventListener('input', () => { sync(); onInput(it.key, parseFloat(inp.value)); });
      inp.addEventListener('change', () => onCommit(it.key));
      row.appendChild(inp);
      body.appendChild(row);
      inputs[it.key] = { inp, sync };
    }
    d.appendChild(body);
    container.appendChild(d);
  });
  return {
    set(key, v) { if (inputs[key]) { inputs[key].inp.value = v; inputs[key].sync(); } },
    setAll(p) { for (const k of Object.keys(inputs)) if (k in p) { inputs[k].inp.value = p[k]; inputs[k].sync(); } },
    openAll(open) { container.querySelectorAll('details.group').forEach((d) => (d.open = open)); }
  };
}

export function buildChips(container, items, { onToggle }) {
  const map = {};
  for (const it of items) {
    const b = document.createElement('button');
    b.className = 'chip' + (it.on ? ' on' : '');
    b.dataset.key = it.key;
    b.textContent = it.label;
    b.setAttribute('aria-pressed', it.on ? 'true' : 'false');
    b.addEventListener('click', () => {
      const on = !b.classList.contains('on');
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      onToggle(it.key, on);
    });
    container.appendChild(b);
    map[it.key] = b;
  }
  return map;
}
