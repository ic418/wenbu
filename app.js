(() => {
  'use strict';

  const APP_VERSION = '1.0.0';
  const STORAGE_KEY = 'wenbu.local.v1';
  const WEIGHT_UNIT_KEY = 'wenbu.weightUnit';
  let weightUnit = 'kg';
  try {
    if (localStorage.getItem(WEIGHT_UNIT_KEY) === 'jin') weightUnit = 'jin';
  } catch {}
  const weightFactor = () => weightUnit === 'jin' ? 2 : 1;
  const weightLabel = () => weightUnit === 'jin' ? '斤' : 'kg';
  const displayWeight = value => Number(value) * weightFactor();
  const weightText = (value, digits = 1) => displayWeight(value).toFixed(digits);
  const weightInput = value => value == null ? '' : Number(displayWeight(value).toFixed(10));
  function decimalNumber(value) {
    const text = String(value ?? '').trim().replace(/[．。，,]/g, '.');
    return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? Number(text) : NaN;
  }

  const FONT_SIZE_KEY = 'wenbu.fontSize';
  const fontSizes = { small: '较小', normal: '标准', large: '较大', extraLarge: '特大' };
  let fontSize = 'normal';
  try {
    const saved = localStorage.getItem(FONT_SIZE_KEY);
    if (Object.hasOwn(fontSizes, saved)) fontSize = saved;
  } catch {}
  document.documentElement.dataset.fontSize = fontSize;

  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const dateLabel = (value, compact = false) => {
    if (!value) return '';
    const date = new Date(`${value}T12:00:00`);
    return `${date.getMonth() + 1}月${date.getDate()}日${compact ? '' : ` · ${['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()]}`}`;
  };
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const emptyState = (title, subtitle) => `<div class="empty-state"><strong style="display:block;color:var(--ink);margin-bottom:5px">${title}</strong>${subtitle}</div>`;
  const initialState = () => ({ version: 1, profile: null, entries: {}, habits: {} });
  const nativeBridge = window.WenbuNative || null;
  let state = initialState();
  let entryDrafts = {};

  function normalizeState(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return initialState();
    const normalized = initialState();
    const rawProfile = value.profile;
    if (rawProfile && typeof rawProfile === 'object' && !Array.isArray(rawProfile)) {
      const height = Number(rawProfile.height);
      const startWeight = Number(rawProfile.startWeight);
      const targetWeight = Number(rawProfile.targetWeight);
      const waterGoal = Number(rawProfile.waterGoal);
      if (height >= 100 && height <= 250 && startWeight >= 30 && startWeight <= 400 && targetWeight >= 30 && targetWeight <= 400) {
        normalized.profile = { height, startWeight, targetWeight, waterGoal: waterGoal >= 300 && waterGoal <= 6000 ? waterGoal : 1800 };
      }
    }
    if (!value.entries || typeof value.entries !== 'object' || Array.isArray(value.entries)) return normalized;
    for (const [date, item] of Object.entries(value.entries)) {
      if (!item || typeof item !== 'object' || Array.isArray(item) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today()) continue;
      const parsedDate = new Date(`${date}T12:00:00`);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) continue;
      const clean = { date };
      for (const [key, minimum, maximum] of [['weight', 20, 500], ['waist', 30, 300], ['water', 0, 12000], ['steps', 0, 150000]]) {
        const number = Number(item[key]);
        if (item[key] !== undefined && Number.isFinite(number) && number >= minimum && number <= maximum) clean[key] = number;
      }
      if (Array.isArray(item.meals)) clean.meals = item.meals.filter(meal => typeof meal === 'string').slice(0, 20).map(meal => meal.slice(0, 80));
      if (['轻松', '不错', '一般', '疲惫', '有点烦'].includes(item.mood)) clean.mood = item.mood;
      if (['舒服', '有点饿', '有点撑'].includes(item.mealSatisfaction)) clean.mealSatisfaction = item.mealSatisfaction;
      if (typeof item.note === 'string') clean.note = item.note.slice(0, 300);
      if (Object.keys(clean).length > 1) normalized.entries[date] = clean;
    }
    return normalized;
  }

  try {
    const nativeData = nativeBridge?.getData();
    const savedText = nativeData && nativeData !== '{}' ? nativeData : localStorage.getItem(STORAGE_KEY);
    state = normalizeState(JSON.parse(savedText || '{}'));
    if (nativeBridge && (!nativeData || nativeData === '{}') && savedText) nativeBridge.saveData(JSON.stringify(state));
  } catch {
    state = initialState();
  }

  let currentTab = 'home';
  let chartPeriod = 30;
  let entryDate = today();
  let entrySection = '体重';
  let toastTimer;

  function persist() {
    try {
      const serialized = JSON.stringify(state);
      if (nativeBridge) {
        if (!nativeBridge.saveData(serialized)) return false;
      } else localStorage.setItem(STORAGE_KEY, serialized);
      return true;
    } catch {
      showToast('手机存储空间不足，请先导出备份');
      return false;
    }
  }

  function allEntries() {
    return Object.values(state.entries).sort((a, b) => a.date.localeCompare(b.date));
  }

  function weightEntries() {
    return allEntries().filter(item => Number.isFinite(Number(item.weight)) && Number(item.weight) > 0);
  }

  function valueFromNewest(key) {
    const items = allEntries().filter(item => Number.isFinite(Number(item[key])) && Number(item[key]) > 0);
    return items.at(-1)?.[key] ?? null;
  }

  function showToast(message) {
    document.querySelector('.toast')?.remove();
    const element = document.createElement('div');
    element.className = 'toast';
    element.textContent = message;
    document.body.append(element);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.remove(), 2400);
  }

  function pageHeader(title, subtitle) {
    return `<div class="eyebrow">WENBU · 每一步都算数</div><h1 class="page-title">${title}</h1><p class="page-subtitle">${subtitle}</p>`;
  }

  function calculatedBmi(weight) {
    const height = Number(state.profile?.height) / 100;
    return height > 0 ? (Number(weight) / height ** 2).toFixed(1) : '—';
  }

  function renderHome() {
    const profile = state.profile;
    const sortedWeights = weightEntries();
    const currentWeight = sortedWeights.at(-1)?.weight;
    const startWeight = profile?.startWeight;
    const targetWeight = profile?.targetWeight;
    const lost = Number.isFinite(Number(currentWeight)) && Number.isFinite(Number(startWeight)) ? Number(startWeight) - Number(currentWeight) : null;
    const total = Number(startWeight) - Number(targetWeight);
    const progress = Number.isFinite(lost) && total > 0 ? Math.max(0, Math.min(100, lost / total * 100)) : 0;
    const entry = state.entries[today()] || {};
    const habit = state.habits[today()] || {};
    const water = Number(entry.water) || Number(habit.water) || 0;
    const steps = Number(entry.steps) || Number(habit.steps) || 0;
    const greeting = new Date().getHours() < 11 ? '早上好' : new Date().getHours() < 17 ? '下午好' : '晚上好';

    document.getElementById('screen').innerHTML = `<div class="app-main">
      <div class="greeting"><div><div class="eyebrow">${greeting}，今天也照顾好自己</div><h1>给变化一点时间</h1></div><div class="date-label">${dateLabel(today(), true)}</div></div>
      <section class="hero-card"><div class="hero-top"><div><div class="hero-kicker">${currentWeight ? '最近一次体重' : '第一次记录，就从今天开始'}</div><div class="hero-number">${currentWeight ? weightText(currentWeight) : '—'}<span>${currentWeight ? weightLabel() : '等你来记录'}</span></div><div class="hero-detail">${currentWeight ? `${dateLabel(sortedWeights.at(-1).date, true)}　·　BMI ${calculatedBmi(currentWeight)}` : '每周记录几次，更容易看见真实趋势'}</div></div><div class="hero-pill">${lost !== null && lost > 0 ? '已稳步前进' : '一天天来'} <b>↗</b></div></div>
        <div class="hero-bottom"><div class="progress-track"><i style="width:${progress}%"></i></div><span class="progress-label">${profile && Number.isFinite(total) && total > 0 ? `已完成 ${Math.round(progress)}%　→　${weightText(targetWeight)} ${weightLabel()}` : '设定一个属于自己的目标'}</span></div>
      </section>
      <div class="stat-grid">
        <article class="stat-card"><div class="stat-title"><span>与开始相比</span><span class="stat-icon">↘</span></div><div class="stat-value">${lost === null ? '—' : `${lost > 0 ? '−' : lost < 0 ? '+' : ''}${weightText(Math.abs(lost))}`}<small>${lost === null ? '先记录体重' : weightLabel()}</small></div><div class="stat-hint">记录趋势，不评判单日数字</div></article>
        <article class="stat-card"><div class="stat-title"><span>今日饮水</span><span class="stat-icon">◉</span></div><div class="stat-value">${water}<small>/ ${profile?.waterGoal || 1800} ml</small></div><div class="stat-hint">${Math.min(100, Math.round(water / (profile?.waterGoal || 1800) * 100))}% 的个人目标</div></article>
        <article class="stat-card"><div class="stat-title"><span>今日步数</span><span class="stat-icon">⌁</span></div><div class="stat-value">${steps ? steps.toLocaleString('zh-CN') : '—'}<small>${steps ? '步' : '手动记录'}</small></div><div class="stat-hint">散步也是很好的运动</div></article>
        <article class="stat-card"><div class="stat-title"><span>近 7 日记录</span><span class="stat-icon">✳</span></div><div class="stat-value">${allEntries().filter(item => dayDifference(item.date, today()) >= 0 && dayDifference(item.date, today()) < 7).length}<small>/ 7 天</small></div><div class="stat-hint">记录习惯，比完美更重要</div></article>
      </div>
      <div class="section-head"><h2>今天的小习惯</h2><button class="text-button" data-action="open-entry" data-section="习惯">轻轻记一下 →</button></div>
      <div class="habit-card"><div class="habit"><span class="habit-emoji">💧</span><div><div class="habit-name">饮水</div><div class="habit-value">${water ? `${(water / 1000).toFixed(1)} L` : '还没有记录'}</div></div></div><div class="habit"><span class="habit-emoji">👟</span><div><div class="habit-name">活动</div><div class="habit-value">${steps ? `${steps.toLocaleString('zh-CN')} 步` : '走动一下也很好'}</div></div></div></div>
      <div class="section-head"><h2>留一笔今天</h2></div><button class="quick-card" data-action="open-entry" data-section="体重" style="width:100%;text-align:left;color:inherit;font:inherit"><span class="quick-mark">＋</span><span><span class="quick-title" style="display:block">记录今天的状态</span><span class="quick-sub" style="display:block">体重、三餐、饮水和心情，一分钟就好</span></span><span class="quick-spacer"></span><span class="quick-arrow">›</span></button>
      ${!profile ? `<div class="notice">首次使用可以设定个人信息与轻松可达的目标。你的身高、体重与日记只保存在这台手机上。</div><button class="primary-button" data-action="open-profile">设置个人计划</button>` : `<div class="notice">称重条件与测量时间会影响读数。关注几周的方向，善待偶尔的波动。你的记录只保存在这台手机。</div>`}
    </div>`;
  }

  function dayDifference(first, last) {
    return Math.round((new Date(`${last}T12:00:00`) - new Date(`${first}T12:00:00`)) / 86400000);
  }

  function renderChart() {
    const entries = weightEntries().filter(item => dayDifference(item.date, today()) >= 0 && dayDifference(item.date, today()) < chartPeriod);
    const width = 440;
    const height = 176;
    const padding = { top: 16, right: 16, bottom: 20, left: 34 };
    const plottedValues = entries.map(item => displayWeight(item.weight));
    const minValue = plottedValues.length ? Math.floor((Math.min(...plottedValues) - 0.8) * 2) / 2 : 0;
    const maxValue = plottedValues.length ? Math.ceil((Math.max(...plottedValues) + 0.8) * 2) / 2 : 5;
    const valueRange = Math.max(1, maxValue - minValue);
    const lastDate = entries.at(-1)?.date || today();
    const firstDate = entries.length > 1 ? entries[0].date : new Date(new Date(`${lastDate}T12:00:00`).getTime() - (chartPeriod - 1) * 86400000).toISOString().slice(0, 10);
    const dateSpan = Math.max(1, dayDifference(firstDate, lastDate));
    const x = index => padding.left + dayDifference(firstDate, entries[index].date) / dateSpan * (width - padding.left - padding.right);
    const y = value => padding.top + (maxValue - value) / valueRange * (height - padding.top - padding.bottom);
    const line = entries.map((item, index) => `${index ? 'L' : 'M'} ${x(index).toFixed(1)} ${y(displayWeight(item.weight)).toFixed(1)}`).join(' ');
    const guideLines = [0, 1, 2].map(index => {
      const guideY = padding.top + index * (height - padding.top - padding.bottom) / 2;
      const guideValue = maxValue - index * valueRange / 2;
      return `<line x1="${padding.left}" y1="${guideY}" x2="${width - padding.right}" y2="${guideY}" stroke="#eeeee8" stroke-width="1"/><text x="${padding.left - 7}" y="${guideY + 3}" fill="#999b91" font-size=".5625rem" text-anchor="end">${guideValue.toFixed(1)}</text>`;
    }).join('');
    const dots = entries.map((item, index) => `<circle cx="${x(index)}" cy="${y(displayWeight(item.weight))}" r="4" fill="#d4ee6c" stroke="#172c26" stroke-width="2"><title>${dateLabel(item.date, true)} · ${weightText(item.weight)} ${weightLabel()}</title></circle>`).join('');
    const area = entries.length > 1 ? `${line} L ${x(entries.length - 1)} ${height - padding.bottom} L ${x(0)} ${height - padding.bottom} Z` : '';
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="近${chartPeriod}日体重趋势">${guideLines}${entries.length > 1 ? `<path d="${area}" fill="#d4ee6c" opacity=".14"/>` : ''}${entries.length > 1 ? `<path d="${line}" fill="none" stroke="#526c44" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ''}${dots}</svg>`;
  }

  function renderTrends() {
    const entries = weightEntries();
    const recent = entries.filter(item => dayDifference(item.date, today()) >= 0 && dayDifference(item.date, today()) < chartPeriod);
    const first = recent[0];
    const last = recent.at(-1);
    const change = first && last && recent.length > 1 ? Number(last.weight) - Number(first.weight) : null;
    const daysBetween = first && last ? Math.max(1, dayDifference(first.date, last.date)) : 0;
    const weekly = change === null || daysBetween < 7 ? null : change / daysBetween * 7;
    document.getElementById('screen').innerHTML = `<div class="app-main">${pageHeader('看见，慢慢发生的变化', '称重间隔按日历显示。单次变化与整体趋势可能不同。')}
      <section class="chart-card surface-card"><div class="chart-heading"><div><strong>体重走势</strong><small>每天同一时段称重，更容易做出比较</small></div><select class="chart-range" id="chart-period" aria-label="选择趋势时间范围"><option value="7" ${chartPeriod === 7 ? 'selected' : ''}>7 天</option><option value="30" ${chartPeriod === 30 ? 'selected' : ''}>30 天</option><option value="90" ${chartPeriod === 90 ? 'selected' : ''}>90 天</option></select></div><div class="chart-wrap">${recent.length ? renderChart() : emptyState('这里会慢慢画出你的曲线', '留下一条体重记录，就能开始看趋势。')}</div><div class="chart-labels"><span>${recent.length ? dateLabel(recent[0].date, true) : `最近 ${chartPeriod} 天`}</span><span>${recent.length > 1 ? `${recent.length} 次测量` : '每周几次就够了'}</span><span>${recent.length ? dateLabel(recent.at(-1).date, true) : '今天'}</span></div></section>
      <div class="mini-summary"><div class="mini-kpi"><span>区间变化</span><strong>${change === null ? '—' : `${change > 0 ? '+' : ''}${weightText(change)} <small>${weightLabel()}</small>`}</strong></div><div class="mini-kpi"><span>${daysBetween ? `跨度 ${daysBetween} 天` : '间隔至少 7 天可分析'}</span><strong>${weekly === null ? '—' : `${weekly > 0 ? '+' : ''}${weightText(weekly, 2)} <small>${weightLabel()} / 周</small>`}</strong></div></div>
      <div class="section-head"><h2>腰围也值得看</h2><button class="text-button" data-action="open-entry" data-section="围度">记录围度 →</button></div>
      <div class="chart-card surface-card"><div class="chart-heading"><div><strong>最近腰围</strong><small>每隔一两周测量即可</small></div><strong style="font-size:1.1875rem">${valueFromNewest('waist') ? `${Number(valueFromNewest('waist')).toFixed(1)} <small style="font-size:0.625rem;color:var(--muted)">cm</small>` : '—'}</strong></div><div class="notice" style="margin:12px 0 0">体重受水分、饮食和生活节奏影响。多留意趋势，也关注衣服松紧与日常精力。</div></div>
    </div>`;
    document.getElementById('chart-period').addEventListener('change', event => { chartPeriod = Number(event.target.value); renderTrends(); });
  }

  function renderRecords() {
    const entries = allEntries().slice().reverse();
    const entryCards = entries.length ? entries.map(entry => {
      const chips = [entry.weight !== undefined ? `⚖ ${weightText(entry.weight)} ${weightLabel()}` : '', entry.waist !== undefined ? `↔ ${Number(entry.waist).toFixed(1)} cm` : '', entry.water !== undefined ? `◉ ${entry.water} ml` : '', entry.steps !== undefined ? `⌁ ${Number(entry.steps).toLocaleString('zh-CN')} 步` : '', entry.meals?.length ? `🍽 ${entry.meals.length} 项饮食记录` : ''].filter(Boolean);
      return `<article class="record-day"><div class="record-date"><span>${dateLabel(entry.date)}</span><span>${entry.mood ? `${entry.mood} 心情` : ''}</span></div><div class="record-row">${chips.map(chip => `<span class="record-chip">${escapeHTML(chip)}</span>`).join('') || '<span style="font-size:0.625rem;color:var(--muted)">留下一点生活痕迹</span>'}</div>${entry.note ? `<div class="record-note">${escapeHTML(entry.note)}</div>` : ''}<div class="record-actions"><button class="tiny-action" data-action="edit-entry" data-date="${entry.date}">编辑</button><button class="tiny-action delete" data-action="delete-entry" data-date="${entry.date}">删除</button></div></article>`;
    }).join('') : emptyState('你的第一条记录还在等你', '记下一次称重、一杯水，或是一顿让你开心的饭。');
    document.getElementById('screen').innerHTML = `<div class="app-main">${pageHeader('认真记下自己的生活', '选择日期补记也可以，每天的状态值得被温柔看见。')}<button class="primary-button" data-action="open-entry" data-section="体重" style="margin:0 0 9px">＋　添加一条记录</button><div class="button-row"><button type="button" class="secondary-button" data-action="export">导出历史数据</button><button type="button" class="secondary-button" data-action="import">导入历史数据</button><button type="button" class="secondary-button" data-action="paste-backup">粘贴 JSON</button></div><div class="field-note">使用「稳步」JSON 备份。同一天已有记录时，保留本机版本。</div>${entryCards}</div>`;
  }

  function renderInsights() {
    const entries = weightEntries();
    const recent = entries.filter(item => dayDifference(item.date, today()) >= 0 && dayDifference(item.date, today()) < 14);
    const latest = recent.at(-1);
    const oldest = recent[0];
    const difference = latest && oldest && recent.length > 1 ? Number(latest.weight) - Number(oldest.weight) : null;
    const seven = allEntries().filter(item => dayDifference(item.date, today()) >= 0 && dayDifference(item.date, today()) < 7);
    const meals = seven.flatMap(item => item.meals || []);
    const waterDays = seven.filter(item => Number(item.water) >= Number(state.profile?.waterGoal || 1800)).length;
    const averageWater = seven.map(item => Number(item.water)).filter(value => value > 0).reduce((sum, value, _, values) => sum + value / values.length, 0);
    const messages = [];
    if (recent.length < 3) messages.push({ icon: '🌱', title: '先建立自己的节奏', copy: '每周记录 2～4 次体重，选相似的称重时段。积累两三周后，趋势会比单日数字更有参考价值。', tag: `已记录 ${recent.length} 次体重` });
    else if (difference !== null && Math.abs(difference) < 0.25 && recent.length >= 3) messages.push({ icon: '🪴', title: '变化不大，也不代表没有进步', copy: '过去两周的体重总体平稳。水分、盐分和消化都会造成短期波动，先照常记录并看看腰围和精力状态。', tag: `${recent.length} 次测量 · 区间 ${difference > 0 ? '+' : ''}${weightText(difference)} ${weightLabel()}` });
    else if (difference !== null && difference < -0.2) messages.push({ icon: '↗', title: '正在稳稳向前', copy: '最近两周的记录整体往下。继续规律吃饭、适量活动、照顾休息，让可持续的日常慢慢累积。', tag: `14 日趋势 ${weightText(difference)} ${weightLabel()}` });
    else if (difference !== null && difference > 0.25) messages.push({ icon: '☁', title: '有起伏，也有机会了解原因', copy: '最近的读数有所上升，短期变化常常和盐分、水分、作息及生理周期有关。给自己多几天，再看整体方向。', tag: `14 日趋势 +${weightText(difference)} ${weightLabel()}` });
    messages.push({ icon: '🥛', title: '把习惯目标定成自己的样子', copy: averageWater ? `最近有饮水记录的日均约 ${(averageWater / 1000).toFixed(1)} L，其中 ${waterDays} 天达到了自己设定的参考目标。按口渴情况和个人需要调整即可。` : '记录几次饮水后，这里会根据你的实际节奏总结。每个人的饮水需求都不同。', tag: `${waterDays} / 7 日达成参考目标` });
    messages.push({ icon: '🍲', title: '吃得规律，比只看热量更长久', copy: meals.length ? `近 7 日记录了 ${meals.length} 餐。观察哪几餐让你吃得满足、有精神，尝试加一点蔬菜、优质蛋白和自己喜欢的食物。` : '补记三餐和饱腹感，了解自己的作息规律。可以只记食物大类，无需精确称重或追求每顿完美。', tag: `${meals.length} 餐已记录` });
    document.getElementById('screen').innerHTML = `<div class="app-main">${pageHeader('从数据里找线索', '依据你真实留下的记录，和自己一起发现适合的节奏。')}<div class="mini-summary"><div class="mini-kpi"><span>这周的记录</span><strong>${seven.length}<small> 天有记录</small></strong></div><div class="mini-kpi"><span>累计体重测量</span><strong>${entries.length}<small> 次</small></strong></div></div>${messages.map(message => `<article class="insight-card surface-card"><div style="font-size:1.1875rem">${message.icon}</div><div class="insight-title">${message.title}</div><div class="insight-copy">${message.copy}</div><span class="insight-tag">${message.tag}</span></article>`).join('')}<div class="notice">此处的观察只用于日常记录，不用于诊断。若你有慢性疾病、孕期、进食困扰或不适合自行调整饮食，请先与专业医护人员沟通。</div></div>`;
  }

  function renderProfile() {
    const profile = state.profile;
    document.getElementById('screen').innerHTML = `<div class="app-main">${pageHeader('你的步调，由你决定', '填写的信息保存在本机，目标之后也可以随时更改。')}<div class="surface-card profile-card">${[
      ['身高', profile?.height ? `${profile.height} cm` : '待填写'],
      ['开始体重', profile?.startWeight ? `${weightText(profile.startWeight)} ${weightLabel()}` : '待填写'],
      ['希望达到', profile?.targetWeight ? `${weightText(profile.targetWeight)} ${weightLabel()}` : '待填写'],
      ['个人饮水参考', profile?.waterGoal ? `${profile.waterGoal} ml / 天` : '1800 ml / 天'],
    ].map(([label, value]) => `<div class="profile-row"><span>${label}</span><strong>${value}</strong></div>`).join('')}</div><button class="primary-button" data-action="open-profile">${profile ? '更新我的计划' : '设置个人计划'}</button><div class="section-head"><h2>本机记录与备份</h2></div><div class="surface-card profile-card"><div class="profile-row"><span>数据存储</span><strong>只在这台手机</strong></div><div class="profile-row"><span>跨设备转移</span><strong>手动备份文件</strong></div><div class="profile-row"><span>软件版本</span><strong>v${APP_VERSION}</strong></div></div><div class="button-row"><button class="secondary-button" data-action="export">导出备份文件</button><button class="secondary-button" data-action="import">从备份恢复</button></div><div class="notice">升级后保留记录取决于在原设备、相同应用和相同数据空间内更新。卸载、清除应用数据或更换设备前，请先导出备份。恢复采用合并方式，日期相同的记录会保留手机上已有的版本。</div></div>`;
  }

  function render() {
    document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.tab === currentTab));
    if (currentTab === 'home') renderHome();
    if (currentTab === 'trends') renderTrends();
    if (currentTab === 'records') renderRecords();
    if (currentTab === 'insights') renderInsights();
    if (currentTab === 'profile') renderProfile();
  }

  function openModal(title, content) {
    document.getElementById('modal-root').innerHTML = `<div class="modal-backdrop" data-action="close-backdrop"><section class="sheet" role="dialog" aria-modal="true" aria-label="${escapeHTML(title)}"><div class="sheet-handle"></div><div class="sheet-head"><h2 class="sheet-title">${title}</h2><button class="sheet-close" data-action="close-modal" aria-label="关闭">×</button></div>${content}</section></div>`;
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    document.getElementById('modal-root').innerHTML = '';
    document.body.style.overflow = '';
    entryDrafts = {};
  }

  function profileForm() {
    const profile = state.profile || {};
    openModal('设定自己的目标', `<p class="page-subtitle" style="margin:7px 0 13px">根据你自己的生活设定参考，不与任何人比较。</p><p class="field-note" style="margin:0 0 13px">软件版本 v${APP_VERSION}</p><div class="form-field"><label for="font-size-select">应用字号</label><select id="font-size-select">${Object.entries(fontSizes).map(([size, label]) => `<option value="${size}" ${size === fontSize ? 'selected' : ''}>${label}</option>`).join('')}</select></div><div class="form-field"><label for="weight-unit-select">体重单位</label><select id="weight-unit-select"><option value="kg" ${weightUnit === 'kg' ? 'selected' : ''}>公斤（kg）</option><option value="jin" ${weightUnit === 'jin' ? 'selected' : ''}>斤</option></select></div><form id="profile-form"><div class="form-grid"><div class="form-field"><label for="height">身高 · cm</label><input name="height" id="height" type="text" autocapitalize="off" autocomplete="off" placeholder="165" value="${profile.height || ''}" required></div><div class="form-field"><label for="start-weight">起始体重 · <span class="weight-unit">${weightLabel()}</span></label><input name="startWeight" id="start-weight" type="text" autocapitalize="off" autocomplete="off" placeholder="${weightInput(70)}" value="${weightInput(profile.startWeight)}" required></div><div class="form-field"><label for="target-weight">希望达到 · <span class="weight-unit">${weightLabel()}</span></label><input name="targetWeight" id="target-weight" type="text" autocapitalize="off" autocomplete="off" placeholder="${weightInput(65)}" value="${weightInput(profile.targetWeight)}" required></div><div class="form-field"><label for="water-goal">饮水参考 · ml</label><input name="waterGoal" id="water-goal" type="number" inputmode="numeric" min="300" max="6000" step="100" placeholder="1800" value="${profile.waterGoal || 1800}" required></div></div><div class="field-note">起始体重只用于比较进度，不会自动添加为今天的称重记录。</div><div class="field-note">目标是一个可以调整的方向。数字的健康解释受年龄、身体状况等因素影响。</div><button class="primary-button" type="submit">保存我的计划</button></form>`);
    document.getElementById('font-size-select').addEventListener('change', event => {
      fontSize = event.target.value;
      document.documentElement.dataset.fontSize = fontSize;
      try { localStorage.setItem(FONT_SIZE_KEY, fontSize); } catch {}
    });
    document.getElementById('weight-unit-select').addEventListener('change', event => {
      const oldFactor = weightFactor();
      weightUnit = event.target.value;
      try { localStorage.setItem(WEIGHT_UNIT_KEY, weightUnit); } catch {}
      for (const id of ['start-weight', 'target-weight']) {
        const input = document.getElementById(id);
        const value = decimalNumber(input.value);
        if (Number.isFinite(value)) input.value = weightInput(value / oldFactor);
        input.placeholder = weightInput(Number(input.placeholder) / oldFactor);
      }
      document.querySelectorAll('#profile-form .weight-unit').forEach(label => { label.textContent = weightLabel(); });
      render();
    });
    document.getElementById('profile-form').addEventListener('submit', event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.target));
      const height = decimalNumber(values.height);
      const startWeight = decimalNumber(values.startWeight) / weightFactor();
      const targetWeight = decimalNumber(values.targetWeight) / weightFactor();
      if (!(height >= 100 && height <= 250 && startWeight >= 30 && startWeight <= 400 && targetWeight >= 30 && targetWeight <= 400)) return showToast('请检查身高和体重范围');
      state.profile = { height, startWeight, targetWeight, waterGoal: Number(values.waterGoal) || 1800, updatedAt: today() };
      if (!persist()) return showToast('保存失败，请检查手机存储空间');
      closeModal();
      render();
      showToast('个人计划已保存');
    });
  }

  function entryForm(date = today(), section = '体重') {
    entryDate = date;
    entrySection = section;
    const current = entryDrafts[date] || state.entries[date] || {};
    const sections = ['体重', '饮食', '习惯', '围度'];
    const currentChips = current.meals || [];
    const fields = {
      体重: `<div class="form-grid"><div class="form-field"><label for="entry-weight">体重 · <span class="weight-unit">${weightLabel()}</span></label><input id="entry-weight" name="weight" type="text" autocapitalize="off" autocomplete="off" placeholder="${weightInput(state.profile?.startWeight) || '例如 70.5'}" value="${weightInput(current.weight)}"></div><div class="form-field"><label for="entry-waist">腰围 · cm</label><input id="entry-waist" name="waist" type="text" autocapitalize="off" autocomplete="off" placeholder="可选" value="${current.waist || ''}"></div></div><div class="field-note">相近时间、相似条件的体重记录，更便于观察变化。腰围可以每隔一两周记录。</div>`,
      饮食: `<div class="form-field"><label for="meal-text">今天吃了什么</label><textarea id="meal-text" name="meal" rows="3" maxlength="220" placeholder="例如：鸡蛋和豆浆；米饭、鱼和青菜">${escapeHTML(currentChips.join('；'))}</textarea><div class="field-note">简单记下食物即可，不需要称重或计算热量。</div></div><div class="form-grid"><div class="form-field"><label for="meal-satisfaction">今天的满足感</label><select id="meal-satisfaction" name="mealSatisfaction"><option value="" ${!current.mealSatisfaction ? 'selected' : ''}>选择一项</option><option value="舒服" ${current.mealSatisfaction === '舒服' ? 'selected' : ''}>舒服、刚刚好</option><option value="有点饿" ${current.mealSatisfaction === '有点饿' ? 'selected' : ''}>有点饿</option><option value="有点撑" ${current.mealSatisfaction === '有点撑' ? 'selected' : ''}>有点撑</option></select></div><div class="form-field"><label for="entry-mood">今天的心情</label><select id="entry-mood" name="mood"><option value="" ${!current.mood ? 'selected' : ''}>随心选择</option>${['轻松', '不错', '一般', '疲惫', '有点烦'].map(mood => `<option value="${mood}" ${current.mood === mood ? 'selected' : ''}>${mood}</option>`).join('')}</select></div></div>`,
      习惯: `<div class="form-grid"><div class="form-field"><label for="entry-water">饮水 · ml</label><input id="entry-water" name="water" type="number" inputmode="numeric" min="0" max="12000" step="1" placeholder="今天大约喝了多少" value="${current.water ?? ''}"></div><div class="form-field"><label for="entry-steps">步数 · 步</label><input id="entry-steps" name="steps" type="number" inputmode="numeric" min="0" max="150000" step="1" placeholder="从手机健康 App 查看" value="${current.steps ?? ''}"></div></div><div class="field-note">步数需要自行从手机健康 App 填入。喝水参考请按口渴程度和个人需要调整。</div>`,
      围度: `<div class="form-grid"><div class="form-field"><label for="entry-waist-only">腰围 · cm</label><input id="entry-waist-only" name="waist" type="text" autocapitalize="off" autocomplete="off" placeholder="可选" value="${current.waist || ''}"></div><div class="form-field"><label for="entry-weight-alt">今日体重 · <span class="weight-unit">${weightLabel()}</span></label><input id="entry-weight-alt" name="weight" type="text" autocapitalize="off" autocomplete="off" placeholder="可选" value="${weightInput(current.weight)}"></div></div><div class="field-note">用同一软尺、相近位置和姿势测量，更方便对照。</div>`,
    };
    openModal('留一笔今天', `<div class="form-field" style="margin-bottom:8px"><label for="entry-date">哪一天</label><input id="entry-date" type="date" max="${today()}" value="${date}" required></div><div class="sheet-tabs">${sections.map(item => `<button type="button" class="sheet-tab ${item === section ? 'active' : ''}" data-action="entry-section" data-section="${item}">${item}</button>`).join('')}</div><form id="entry-form">${fields[section]}<div class="form-field" style="margin-top:12px"><label for="entry-note">给自己留句话 · 可选</label><textarea id="entry-note" name="note" rows="2" maxlength="300" placeholder="今天的状态、睡眠，或一件值得开心的小事">${escapeHTML(current.note || '')}</textarea></div><button class="primary-button" type="submit">保存今天的记录</button></form>`);
    document.getElementById('entry-date').addEventListener('change', event => {
      const selectedDate = event.target.value;
      if (!selectedDate || selectedDate > today()) {
        event.target.value = entryDate;
        return showToast('请选择有效的记录日期');
      }
      if (!saveVisibleDraft()) { event.target.value = entryDate; return; }
      entryForm(selectedDate, entrySection);
    });
    document.getElementById('entry-form').addEventListener('submit', event => {
      event.preventDefault();
      const dateValue = document.getElementById('entry-date').value;
      const values = Object.fromEntries(new FormData(event.target));
      const previous = state.entries[dateValue];
      const existing = { ...(entryDrafts[dateValue] || previous || { date: dateValue }) };
      if (dateValue > today()) return showToast('不能为未来日期添加记录');
      if (!applyEntryMeasurements(existing, values)) return;
      if (values.meal !== undefined) existing.meals = values.meal.trim() ? values.meal.split(/[；;\n]+/).map(item => item.trim()).filter(Boolean) : [];
      if (values.mealSatisfaction !== undefined) {
        if (values.mealSatisfaction) existing.mealSatisfaction = values.mealSatisfaction;
        else delete existing.mealSatisfaction;
      }
      if (values.mood !== undefined) {
        if (values.mood) existing.mood = values.mood;
        else delete existing.mood;
      }
      if (values.note !== undefined) {
        if (values.note.trim()) existing.note = values.note.trim();
        else delete existing.note;
      }
      existing.date = dateValue;
      if (Object.keys(existing).some(key => !['date', 'note', 'meals', 'mood', 'mealSatisfaction'].includes(key)) || existing.note || existing.meals?.length || existing.mood) state.entries[dateValue] = existing;
      else delete state.entries[dateValue];
      if (!persist()) {
        if (previous) state.entries[dateValue] = previous;
        else delete state.entries[dateValue];
        entryDrafts[dateValue] = existing;
        return;
      }
      closeModal();
      render();
      showToast('今天的记录保存好了');
    });
  }

  function applyEntryMeasurements(entry, fields) {
    for (const [key, label, min, max] of [
      ['weight', '体重', 20, 500], ['waist', '腰围', 30, 300],
      ['water', '饮水量', 0, 12000], ['steps', '步数', 0, 150000],
    ]) {
      if (fields[key] === undefined) continue;
      if (!fields[key].trim()) {
        delete entry[key];
        continue;
      }
      const value = decimalNumber(fields[key]) / (key === 'weight' ? weightFactor() : 1);
      if (!Number.isFinite(value) || value < min || value > max) {
        showToast(`请检查${label}输入`);
        return false;
      }
      entry[key] = value;
    }
    return true;
  }

  function saveVisibleDraft() {
    const form = document.getElementById('entry-form');
    if (!form) return;
    const fields = Object.fromEntries(new FormData(form));
    const date = entryDate;
    const existing = { ...(entryDrafts[date] || state.entries[date] || { date }) };
    if (!applyEntryMeasurements(existing, fields)) return false;
    if (fields.meal !== undefined) existing.meals = fields.meal.trim() ? fields.meal.split(/[；;\n]+/).map(item => item.trim()).filter(Boolean) : [];
    if (fields.mealSatisfaction !== undefined) existing.mealSatisfaction = fields.mealSatisfaction;
    if (fields.mood) existing.mood = fields.mood;
    if (fields.note !== undefined) existing.note = fields.note.trim();
    entryDrafts[date] = existing;
    return true;
  }

  function exportBackup() {
    const backup = { application: '稳步', format: 'wenbu-backup', version: 1, exportedAt: new Date().toISOString(), data: state };
    if (nativeBridge) {
      nativeBridge.exportData(JSON.stringify(backup, null, 2), `稳步-记录备份-${today()}.json`);
      return;
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `稳步-记录备份-${today()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    showToast('备份文件已导出');
  }

  function pasteBackup() {
    openModal('粘贴 JSON 导入', `<form id="paste-backup-form"><div class="form-field"><label for="backup-json">粘贴「稳步」导出的完整 JSON</label><textarea id="backup-json" rows="7" spellcheck="false" autocapitalize="off" required></textarea></div><p class="field-note">同一天已有记录时，保留本机版本。</p><button type="submit" class="primary-button">导入历史数据</button></form>`);
    document.getElementById('paste-backup-form').addEventListener('submit', event => {
      event.preventDefault();
      const content = document.getElementById('backup-json').value.trim();
      if (!content) return showToast('请先粘贴 JSON 备份');
      mergeBackup(content);
    });
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      mergeBackup(await file.text());
    } catch {
      showToast('无法读取备份文件，请重试');
    } finally {
      document.getElementById('import-file').value = '';
    }
  }

  function mergeBackup(content) {
    try {
      const backup = JSON.parse(content);
      if (backup.format !== 'wenbu-backup' || !backup.data || !backup.data.entries || typeof backup.data.entries !== 'object' || Array.isArray(backup.data.entries)) throw new Error('format');
      const incoming = normalizeState(backup.data);
      const merged = { ...state, profile: state.profile || incoming.profile, entries: { ...state.entries }, habits: { ...state.habits } };
      let added = 0;
      for (const [date, entry] of Object.entries(incoming.entries)) {
        if (!merged.entries[date]) { merged.entries[date] = entry; added += 1; }
      }
      for (const [date, habit] of Object.entries(incoming.habits || {})) {
        if (!merged.habits[date] && habit && typeof habit === 'object') merged.habits[date] = habit;
      }
      const previous = state;
      state = merged;
      if (!persist()) { state = previous; return; }
      closeModal();
      render();
      showToast(`恢复完成，合并了 ${added} 天的记录`);
    } catch {
      showToast('无法读取备份，请检查 JSON 是否完整');
    }
  }

  window.onNativeResult = message => showToast(message);
  window.onNativeImport = mergeBackup;
  window.onNativeBack = () => {
    if (document.getElementById('modal-root').innerHTML) closeModal();
    else if (currentTab !== 'home') { currentTab = 'home'; render(); }
  };

  document.body.addEventListener('click', event => {
    const nav = event.target.closest('[data-tab]');
    if (nav) { currentTab = nav.dataset.tab; render(); return; }
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    if (action === 'close-modal' || (action === 'close-backdrop' && event.target === button)) closeModal();
    if (action === 'open-profile') profileForm();
    if (action === 'quick-add' || action === 'open-entry') entryForm(today(), button.dataset.section || '体重');
    if (action === 'entry-section') { if (saveVisibleDraft()) entryForm(entryDate, button.dataset.section); }
    if (action === 'edit-entry') entryForm(button.dataset.date, '体重');
    if (action === 'delete-entry') {
      const entry = state.entries[button.dataset.date];
      if (!entry) return;
      if (window.confirm(`删除 ${dateLabel(button.dataset.date, true)} 的整条记录？`)) {
        delete state.entries[button.dataset.date];
        if (!persist()) { state.entries[button.dataset.date] = entry; return; }
        render();
        showToast('这条记录已经删除');
      }
    }
    if (action === 'export') exportBackup();
    if (action === 'paste-backup') pasteBackup();
    if (action === 'import') {
      if (nativeBridge) nativeBridge.requestImport();
      else document.getElementById('import-file').click();
    }
  });
  document.getElementById('import-file').addEventListener('change', event => importBackup(event.target.files?.[0]));
  window.addEventListener('storage', event => { if (event.key === STORAGE_KEY && !nativeBridge) { try { state = normalizeState(JSON.parse(event.newValue || '{}')); render(); } catch { showToast('另一窗口的记录格式无法读取'); } } });

  function setupUpdates() {
    const workers = navigator.serviceWorker;
    const notice = document.getElementById('pwa-update');
    const button = notice.querySelector('button');
    const status = notice.querySelector('[role="status"]');
    const modal = document.getElementById('modal-root');
    let registration;
    let controller = workers.controller;
    let activated = false;
    let accepted = false;
    let lastCheck = -Infinity;

    function syncNotice() {
      const editing = modal.hasChildNodes();
      if (activated && accepted && !editing) {
        location.reload();
        return;
      }
      notice.hidden = editing || !(registration?.waiting || activated || accepted);
      button.disabled = accepted;
      status.textContent = accepted ? '正在切换到新版…' : '新版已下载，可以更新。';
    }

    async function checkForUpdate() {
      if (!registration || !navigator.onLine || document.hidden ||
        Date.now() - lastCheck < 60_000) return;
      lastCheck = Date.now();
      try { await registration.update(); } catch {}
      syncNotice();
    }

    workers.addEventListener('controllerchange', () => {
      if (controller && workers.controller !== controller) activated = true;
      controller = workers.controller;
      syncNotice();
    });
    new MutationObserver(syncNotice).observe(modal, { childList: true });

    button.addEventListener('click', () => {
      if (modal.hasChildNodes()) return;
      if (activated) {
        location.reload();
        return;
      }
      const waiting = registration?.waiting;
      if (!waiting) return;
      accepted = true;
      syncNotice();
      waiting.postMessage('ACTIVATE_UPDATE');
      setTimeout(() => {
        if (!activated) {
          accepted = false;
          syncNotice();
        }
      }, 10_000);
    });

    workers.register('./sw.js', { updateViaCache: 'none' }).then(result => {
      registration = result;
      function watchInstallation() {
        registration.installing?.addEventListener('statechange', syncNotice);
        syncNotice();
      }
      registration.addEventListener('updatefound', watchInstallation);
      watchInstallation();
      checkForUpdate();
    }).catch(() => {});

    window.addEventListener('focus', checkForUpdate);
    window.addEventListener('pageshow', checkForUpdate);
    document.addEventListener('visibilitychange', checkForUpdate);
    window.addEventListener('online', () => {
      lastCheck = -Infinity;
      checkForUpdate();
    });
  }

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', setupUpdates);
  }
  render();
})();
