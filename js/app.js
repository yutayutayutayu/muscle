import { db, toISODate, genId } from './db.js';
import { icon } from './icons.js';

const root = document.getElementById('app');

const GOAL_TYPES = {
  slim: { label: 'スリム', targetFFMI: 21, targetBF: 12, shoulder: 26, chest: 24, waist: 18,
    plan: { frequency: '週3日・全身法', days: [
      { day: '月', name: '全身 A', muscle: '胸・背中・脚' },
      { day: '水', name: '全身 B', muscle: '肩・腕・体幹' },
      { day: '金', name: '全身 C', muscle: '脚・背中・胸' }
    ]}
  },
  athletic: { label: 'アスレチック', targetFFMI: 23, targetBF: 10, shoulder: 32, chest: 29, waist: 17,
    plan: { frequency: '週4日・上下分割', days: [
      { day: '月', name: '上半身', muscle: '胸・背中・肩' },
      { day: '火', name: '下半身', muscle: '脚・臀部' },
      { day: '木', name: '上半身', muscle: '肩・腕・背中' },
      { day: '金', name: '下半身', muscle: '脚・体幹' }
    ]}
  },
  muscular: { label: 'マッチョ', targetFFMI: 25, targetBF: 8, shoulder: 40, chest: 37, waist: 18,
    plan: { frequency: '週5日・分割法(PPL+)', days: [
      { day: '月', name: 'プッシュ', muscle: '胸・肩・三頭' },
      { day: '火', name: 'プル', muscle: '背中・二頭' },
      { day: '水', name: 'レッグ', muscle: '脚' },
      { day: '木', name: 'プッシュ', muscle: '胸・肩・三頭' },
      { day: '金', name: 'プル', muscle: '背中・二頭' }
    ]}
  }
};

const state = {
  screen: 'home',
  activeSession: null,
  selectedRoutineId: null,
  sessionSetup: null,
  progressExerciseId: null,
  historyExpandedId: null,
  routinesExpandedId: null,
  newRoutine: { name: '', selectedExerciseIds: new Set() },
  goal: { bodyType: 'athletic', heightCm: 172, weightKg: 68, bodyFatPct: 18 }
};

// ---------- helpers ----------
function formatTodayJa() {
  const d = new Date();
  const days = ['日', '月', '火', '水', '木', '金', '土'];
  return `${d.getMonth() + 1}月${d.getDate()}日(${days[d.getDay()]})`;
}
function formatShortDate(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}/${d}`;
}
function formatLongDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const days = ['日', '月', '火', '水', '木', '金', '土'];
  return `${m}月${d}日(${days[new Date(y, m - 1, d).getDay()]})`;
}
function escapeAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function groupBy(arr, key) {
  return arr.reduce((acc, item) => { (acc[item[key]] ??= []).push(item); return acc; }, {});
}
function emptyState(title, message) {
  return `<div style="padding:32px 26px 24px;display:flex;flex-direction:column;gap:20px;">
    <div style="font-size:20px;font-weight:700;">${title}</div>
    <div class="empty-state">${message}</div>
  </div>`;
}
function statBlock(value, unit, label) {
  return `<div><div class="num" style="font-size:28px;">${value}<span style="font-size:13px;color:var(--text-faint);">${unit}</span></div><div style="font-size:11px;color:var(--text-dim);margin-top:2px;">${label}</div></div>`;
}
function summarizeSets(items) {
  items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const same = items.every((s) => s.weight === items[0].weight && s.reps === items[0].reps);
  if (same) return `${items[0].weight > 0 ? items[0].weight + 'kg' : '自重'}×${items[0].reps}×${items.length}set`;
  return items.map((s) => `${s.weight > 0 ? s.weight + 'kg' : '自重'}×${s.reps}`).join(', ');
}
function buildChart(series) {
  const W = 330, H = 170, padX = 6, padTop = 10, padBottom = 26;
  if (series.length === 1) {
    const x = W / 2, y = H / 2;
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}"><circle cx="${x}" cy="${y}" r="5" fill="var(--accent)"/><text x="${x}" y="${H}" font-size="10" fill="var(--text-faint)" text-anchor="middle">${series[0].label}</text></svg>`;
  }
  const values = series.map((d) => d.weight), max = Math.max(...values), min = Math.min(...values), range = (max - min) || 1;
  const stepX = (W - padX * 2) / (series.length - 1);
  const points = series.map((d, i) => {
    const x = padX + i * stepX, y = padTop + (H - padTop - padBottom) * (1 - (d.weight - min) / range), last = i === series.length - 1;
    return { x: x.toFixed(1), y: y.toFixed(1), label: d.label, r: last ? 5 : 3, fill: last ? 'var(--accent)' : 'var(--bg)' };
  });
  const line = points.map((p, i) => (i === 0 ? 'M' : 'L') + p.x + ' ' + p.y).join(' ');
  const dots = points.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${p.r}" fill="${p.fill}" stroke="var(--accent)" stroke-width="2"/>`).join('');
  const labels = `<text x="${points[0].x}" y="${H}" font-size="10" fill="var(--text-faint)" text-anchor="start">${points[0].label}</text><text x="${points[points.length - 1].x}" y="${H}" font-size="10" fill="var(--text-faint)" text-anchor="end">${points[points.length - 1].label}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}"><path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>${dots}${labels}</svg>`;
}
function computeMonthGain(series) {
  if (series.length < 2) return null;
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 30);
  const cutoffIso = toISODate(cutoff);
  let baseline = series[0].weight;
  for (const p of series) { if (p.date <= cutoffIso) baseline = p.weight; else break; }
  return +(series[series.length - 1].weight - baseline).toFixed(1);
}
function torsoSvg(shoulder, chest, waist, color) {
  const cx = 50, shY = 30, chY = 54, waY = 100;
  const path = `M ${cx - shoulder} ${shY}
    Q ${cx - shoulder - 4} ${(shY + chY) / 2} ${cx - chest} ${chY}
    L ${cx - waist} ${waY}
    L ${cx + waist} ${waY}
    L ${cx + chest} ${chY}
    Q ${cx + shoulder + 4} ${(shY + chY) / 2} ${cx + shoulder} ${shY}
    Q ${cx} ${shY - 10} ${cx - shoulder} ${shY} Z`;
  return `<svg viewBox="0 0 100 108" width="60" height="64"><circle cx="${cx}" cy="14" r="12" fill="${color}"/><path d="${path}" fill="${color}"/></svg>`;
}
function stepperRow(label, value, unit, field, step) {
  return `
  <div class="divider" style="display:flex;justify-content:space-between;align-items:center;padding:14px 0;">
    <span style="font-size:14px;color:var(--text-dim);">${label}</span>
    <div style="display:flex;align-items:center;gap:14px;">
      <button class="step-btn" onclick="App.adjustGoal('${field}',${-step})">${icon.minus('var(--text-dim)')}</button>
      <span class="num" style="font-size:18px;width:58px;text-align:center;">${value}${unit}</span>
      <button class="step-btn" onclick="App.adjustGoal('${field}',${step})">${icon.plus('var(--text-dim)')}</button>
    </div>
  </div>`;
}
function heatmapHtml(weeks) {
  const dayLabels = ['日', '月', '火', '水', '木', '金', '土'];
  const labelsRow = dayLabels.map((d) => `<div style="font-size:9px;color:var(--text-faint);text-align:center;">${d}</div>`).join('');
  const cells = weeks.flat().map((d) => {
    const bg = d.future ? 'transparent' : (d.trained ? 'var(--accent)' : 'var(--surface)');
    const border = d.future ? 'var(--border)' : (d.trained ? 'var(--accent)' : 'var(--border)');
    return `<div style="aspect-ratio:1;border-radius:3px;background:${bg};border:1px solid ${border};"></div>`;
  }).join('');
  return `<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px;margin-bottom:6px;">${labelsRow}</div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px;">${cells}</div>`;
}

// ---------- screens ----------
async function homeHtml() {
  const routines = await db.listRoutines();
  if (!routines.length) return emptyState('ホーム', 'ルーティンがありません。まずはルーティンを作成しましょう。');
  const chosen = routines.find((r) => r.id === state.selectedRoutineId) || routines[0];
  const weekSessions = await db.sessionsThisWeek();
  const streaks = await db.computeStreaks();
  const weekGoal = 4;
  return `
  <div style="padding:44px 26px 28px;display:flex;flex-direction:column;gap:36px;min-height:100%;">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <div style="font-size:13px;color:var(--text-dim);">${formatTodayJa()}</div>
      <button onclick="App.go('history')" style="display:flex;align-items:center;gap:5px;color:var(--text-dim);">${icon.flame('var(--accent)')}<span style="font-size:12px;font-weight:600;">${streaks.current}日継続中</span></button>
    </div>

    <div style="display:flex;flex-direction:column;gap:22px;">
      <div>
        <div style="font-size:12px;color:var(--accent);font-weight:700;letter-spacing:.08em;text-transform:uppercase;">今日のメニュー</div>
        <div class="num" style="font-size:44px;line-height:1.05;margin-top:12px;">${chosen.name}</div>
        <div style="font-size:14px;color:var(--text-dim);margin-top:10px;">${chosen.muscleGroup}</div>
      </div>
      <button class="btn-primary" onclick="App.setupSession('${chosen.id}')" style="font-size:16px;padding:18px;display:flex;align-items:center;justify-content:center;gap:8px;">トレーニング開始 ${icon.arrowRight('var(--accent-ink)')}</button>
    </div>

    <div style="margin-top:auto;display:flex;flex-direction:column;gap:10px;">
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-dim);"><span>今週のセッション</span><span class="num" style="font-size:14px;color:var(--text);">${weekSessions.length} / ${weekGoal}</span></div>
      <div style="height:4px;border-radius:2px;background:var(--surface);overflow:hidden;"><div style="width:${Math.min(100, (weekSessions.length / weekGoal) * 100)}%;height:100%;background:var(--accent);"></div></div>
    </div>
  </div>`;
}

function setRowHtml(s, i) {
  return `
  <div class="divider" style="display:flex;align-items:center;justify-content:space-between;padding:14px 0;">
    <div class="num" style="width:20px;font-size:15px;color:var(--text-faint);">${i + 1}</div>
    <div style="display:flex;align-items:center;gap:4px;">
      <button class="step-btn" onclick="App.adjustSet(${i},'weight',-2.5)">${icon.minus('var(--text-dim)')}</button>
      <span class="num" style="font-size:17px;width:58px;text-align:center;">${s.weight > 0 ? s.weight + 'kg' : '自重'}</span>
      <button class="step-btn" onclick="App.adjustSet(${i},'weight',2.5)">${icon.plus('var(--text-dim)')}</button>
    </div>
    <div style="display:flex;align-items:center;gap:4px;">
      <button class="step-btn" onclick="App.adjustSet(${i},'reps',-1)">${icon.minus('var(--text-dim)')}</button>
      <span class="num" style="font-size:15px;width:22px;text-align:center;">${s.reps}</span>
      <button class="step-btn" onclick="App.adjustSet(${i},'reps',1)">${icon.plus('var(--text-dim)')}</button>
    </div>
    <button onclick="App.toggleSetDone(${i})" style="width:24px;height:24px;border-radius:50%;background:${s.done ? 'var(--accent)' : 'transparent'};border:1.5px solid ${s.done ? 'var(--accent)' : 'var(--border)'};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
      ${s.done ? icon.check('var(--bg)') : ''}
    </button>
  </div>`;
}

async function logHtml() {
  const session = state.activeSession;
  if (!session) return emptyState('記録', 'セッションが開始されていません。');
  const cur = session.exercises[session.exerciseIndex];
  const doneCount = session.exercises.filter((ex) => ex.sets.length > 0).length;
  return `
  <div style="padding:32px 26px 28px;display:flex;flex-direction:column;gap:26px;">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <button onclick="App.cancelSession()">${icon.back('var(--text-dim)')}</button>
      <div style="font-size:13px;color:var(--text-faint);">${session.routineName} ・ ${doneCount}/${session.exercises.length}種目 記録済み</div>
      <button onclick="App.finishSession()" style="font-size:14px;color:var(--accent);font-weight:700;">完了</button>
    </div>

    <div class="tab-row">
      ${session.exercises.map((ex, i) => `<button class="tab ${i === session.exerciseIndex ? 'active' : ''}" onclick="App.pickLogExercise(${i})">${ex.exerciseName}${ex.sets.length > 0 ? '<span style="display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--good);margin-left:6px;vertical-align:middle;"></span>' : ''}</button>`).join('')}
    </div>

    <div>
      <div class="num" style="font-size:30px;">${cur.exerciseName}</div>
      <div style="font-size:13px;color:var(--text-faint);margin-top:6px;">${cur.previous ? '前回 ' + cur.previous : '初めての種目です'}</div>
    </div>

    <div style="display:flex;flex-direction:column;">
      ${cur.sets.map((s, i) => setRowHtml(s, i)).join('')}
      <button onclick="App.addSet()" style="display:flex;align-items:center;justify-content:center;gap:6px;padding:16px 0;color:var(--text-dim);font-size:14px;">${icon.plus('var(--text-dim)')} セット追加</button>
    </div>

    ${session.exerciseIndex < session.exercises.length - 1
      ? `<button onclick="App.pickLogExercise(${session.exerciseIndex + 1})" style="align-self:flex-start;color:var(--accent);font-size:13px;font-weight:700;">次: ${session.exercises[session.exerciseIndex + 1].exerciseName} →</button>`
      : ''}
  </div>`;
}

async function progressHtml() {
  const list = await db.exercisesWithData();
  if (!list.length) return emptyState('進捗', 'まだ記録がありません。トレーニングを記録すると、ここに進捗グラフが表示されます。');
  if (!state.progressExerciseId || !list.some((e) => e.id === state.progressExerciseId)) state.progressExerciseId = list[0].id;

  const sets = await db.setsForExercise(state.progressExerciseId);
  const byDate = new Map();
  sets.forEach((s) => { const prev = byDate.get(s.date); if (!prev || s.weight > prev.weight) byDate.set(s.date, s); });
  const series = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, s]) => ({ date, label: formatShortDate(date), weight: s.weight }));

  const best = Math.max(...sets.map((s) => s.weight));
  const bestSet = sets.reduce((m, s) => (m === null || s.weight > m.weight ? s : m), null);
  const oneRm = Math.round(bestSet.weight * (1 + bestSet.reps / 30));
  const gain = computeMonthGain(series);

  return `
  <div style="padding:32px 26px 24px;display:flex;flex-direction:column;gap:30px;">
    <div style="font-size:20px;font-weight:700;">進捗</div>

    <div class="tab-row">
      ${list.map((ex) => `<button class="tab ${ex.id === state.progressExerciseId ? 'active' : ''}" onclick="App.pickProgressExercise('${ex.id}')">${ex.name}</button>`).join('')}
    </div>

    <div>
      <div style="font-size:12px;color:var(--text-dim);">自己ベスト</div>
      <div class="num" style="font-size:52px;margin-top:6px;">${best}<span style="font-size:22px;color:var(--text-faint);"> kg</span></div>
    </div>

    <div>${buildChart(series)}</div>

    <div class="divider" style="display:flex;justify-content:space-between;padding-bottom:16px;font-size:13px;">
      <span style="color:var(--text-dim);">推定1RM <span style="color:var(--text);font-weight:600;">${oneRm}kg</span></span>
      <span style="color:${gain === null ? 'var(--text-faint)' : gain >= 0 ? 'var(--good)' : 'var(--bad)'};font-weight:600;">${gain === null ? 'データ蓄積中' : '今月 ' + (gain >= 0 ? '+' : '') + gain + 'kg'}</span>
    </div>

    <button onclick="App.go('goal')" style="align-self:flex-start;color:var(--accent);font-size:13px;font-weight:700;">理想の体型を計算する →</button>
  </div>`;
}

async function goalHtml() {
  const g = state.goal;
  const type = GOAL_TYPES[g.bodyType];
  const heightM = g.heightCm / 100;
  const targetLBM = (type.targetFFMI - 6.1 * (1.8 - heightM)) * heightM * heightM;
  const targetWeight = targetLBM / (1 - type.targetBF / 100);
  const delta = targetWeight - g.weightKg;

  return `
  <div style="padding:32px 26px 24px;display:flex;flex-direction:column;gap:26px;">
    <div style="font-size:20px;font-weight:700;">目標</div>

    <div>
      <div style="font-size:12px;color:var(--text-dim);margin-bottom:10px;">なりたい体型タイプ</div>
      <div style="display:flex;gap:10px;">
        ${Object.entries(GOAL_TYPES).map(([key, t]) => {
          const selected = g.bodyType === key;
          return `<button onclick="App.selectBodyType('${key}')" style="flex:1;background:${selected ? 'var(--accent-dim)' : 'var(--surface)'};border:1px solid ${selected ? 'var(--accent)' : 'var(--border)'};border-radius:14px;padding:12px 4px;display:flex;flex-direction:column;align-items:center;gap:6px;">
            ${torsoSvg(t.shoulder, t.chest, t.waist, selected ? 'var(--accent)' : 'var(--text-faint)')}
            <span style="font-size:12px;font-weight:${selected ? 700 : 500};color:${selected ? 'var(--text)' : 'var(--text-dim)'};">${t.label}</span>
          </button>`;
        }).join('')}
      </div>
    </div>

    <div style="display:flex;flex-direction:column;">
      ${stepperRow('身長', g.heightCm, 'cm', 'heightCm', 1)}
      ${stepperRow('現在の体重', g.weightKg, 'kg', 'weightKg', 0.5)}
      ${stepperRow('体脂肪率', g.bodyFatPct, '%', 'bodyFatPct', 1)}
    </div>

    <div style="display:flex;flex-direction:column;gap:12px;padding-top:4px;">
      <div>
        <div style="font-size:12px;color:var(--text-dim);">目標体重</div>
        <div class="num" style="font-size:44px;margin-top:4px;">${targetWeight.toFixed(1)}<span style="font-size:18px;color:var(--text-faint);"> kg</span></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-faint);">
        <span>除脂肪体重 <span style="color:var(--text-dim);">${targetLBM.toFixed(1)}kg</span></span>
        <span>目標FFMI <span style="color:var(--text-dim);">${type.targetFFMI}</span></span>
      </div>
      <div style="font-size:13px;color:${delta >= 0 ? 'var(--good)' : 'var(--text-dim)'};">現在の体重から ${delta >= 0 ? '+' : ''}${delta.toFixed(1)}kg が目安です</div>
    </div>

    <div class="divider" style="padding-top:6px;padding-bottom:16px;">
      <div style="font-size:12px;color:var(--text-dim);">おすすめメニュー</div>
      <div style="font-size:14px;color:var(--text);font-weight:600;margin-top:4px;">${type.plan.frequency}</div>
    </div>

    <div style="display:flex;flex-direction:column;">
      ${type.plan.days.map((d) => `
        <div class="divider" style="display:flex;align-items:center;gap:14px;padding:13px 0;">
          <div class="num" style="width:22px;font-size:15px;color:var(--accent);">${d.day}</div>
          <div style="flex:1;">
            <div style="font-size:14px;font-weight:600;">${d.name}</div>
            <div style="font-size:12px;color:var(--text-faint);margin-top:2px;">${d.muscle}</div>
          </div>
        </div>`).join('')}
    </div>

    <button onclick="App.go('routines')" style="align-self:flex-start;color:var(--accent);font-size:13px;font-weight:700;">このメニューをルーティンに登録 →</button>
  </div>`;
}

async function historyHtml() {
  const sessions = await db.listSessions();
  const streaks = await db.computeStreaks();
  const heat = heatmapHtml(streaks.weeks);
  const statsRow = `<div style="display:flex;gap:26px;margin-bottom:18px;">${statBlock(streaks.current, '日', '現在の継続')}${statBlock(streaks.longest, '日', '最長記録')}${statBlock(streaks.monthRate, '%', '今月の実施率')}</div>`;

  if (!sessions.length) {
    return `
    <div style="padding:32px 26px 24px;display:flex;flex-direction:column;gap:6px;">
      <div style="font-size:20px;font-weight:700;margin-bottom:20px;">履歴</div>
      ${statsRow}
      <div style="margin-bottom:24px;">${heat}</div>
      <div class="empty-state">まだ記録がありません。トレーニングを完了すると、ここに表示されます。</div>
    </div>`;
  }

  const rows = await Promise.all(sessions.map(async (s) => {
    const open = state.historyExpandedId === s.id;
    let detail = '';
    if (open) {
      const sets = await db.setsForSession(s.id);
      const byExercise = new Map();
      sets.forEach((st) => {
        if (!byExercise.has(st.exerciseId)) byExercise.set(st.exerciseId, { name: st.exerciseName, items: [] });
        byExercise.get(st.exerciseId).items.push(st);
      });
      const volume = sets.reduce((sum, st) => sum + st.weight * st.reps, 0);
      const exerciseLines = [...byExercise.values()].map((ex) =>
        `<div style="display:flex;justify-content:space-between;font-size:13px;"><span style="color:var(--text);">${ex.name}</span><span style="color:var(--text-faint);">${summarizeSets(ex.items)}</span></div>`
      ).join('');
      detail = `<div style="padding:0 0 20px;display:flex;flex-direction:column;gap:10px;">
        <div style="font-size:12px;color:var(--text-dim);">${s.routineName} ・ ${Math.round(volume)}kg</div>
        ${exerciseLines}
      </div>`;
    }
    return `
    <div class="divider">
      <button onclick="App.toggleHistory('${s.id}')" style="width:100%;padding:18px 0;display:flex;justify-content:space-between;align-items:center;text-align:left;">
        <div>
          <div style="font-size:12px;color:var(--text-faint);">${formatLongDate(s.date)}</div>
          <div class="num" style="font-size:20px;margin-top:4px;">${s.routineName}</div>
        </div>
        ${icon.chevron('var(--text-faint)', open ? 180 : 0)}
      </button>
      ${detail}
    </div>`;
  }));

  return `
  <div style="padding:32px 26px 24px;display:flex;flex-direction:column;gap:6px;">
    <div style="font-size:20px;font-weight:700;margin-bottom:20px;">履歴</div>
    ${statsRow}
    <div style="margin-bottom:24px;">${heat}</div>
    ${rows.join('')}
  </div>`;
}

async function routinesHtml() {
  const routines = await db.listRoutines();
  const rows = await Promise.all(routines.map(async (r) => {
    const open = state.routinesExpandedId === r.id;
    let detail = '';
    if (open) {
      const exercises = await db.listExercises();
      const exMap = Object.fromEntries(exercises.map((e) => [e.id, e]));
      const names = r.exerciseIds.map((id) => exMap[id]?.name).filter(Boolean);
      detail = `<div style="padding:0 0 20px;display:flex;flex-direction:column;gap:10px;">
        ${names.map((n) => `<div style="font-size:13px;color:var(--text-dim);">${n}</div>`).join('')}
        <div style="display:flex;gap:18px;margin-top:6px;">
          <button onclick="App.setupSession('${r.id}')" style="color:var(--accent);font-size:13px;font-weight:700;">このルーティンで開始 →</button>
          <button onclick="App.deleteRoutine('${r.id}')" style="color:var(--text-faint);font-size:13px;">削除</button>
        </div>
      </div>`;
    }
    return `
    <div class="divider">
      <button onclick="App.toggleRoutine('${r.id}')" style="width:100%;padding:18px 0;display:flex;justify-content:space-between;align-items:center;text-align:left;">
        <div>
          <div class="num" style="font-size:20px;">${r.name}</div>
          <div style="font-size:12px;color:var(--text-faint);margin-top:4px;">${r.muscleGroup}</div>
        </div>
        ${icon.chevron('var(--text-faint)', open ? 180 : 0)}
      </button>
      ${detail}
    </div>`;
  }));

  return `
  <div style="padding:32px 26px 24px;display:flex;flex-direction:column;gap:6px;">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <div style="font-size:20px;font-weight:700;">ルーティン</div>
      <button onclick="App.go('routine-new')" style="display:flex;align-items:center;gap:4px;color:var(--accent);font-size:13px;font-weight:700;">${icon.plus('var(--accent)')} 新規</button>
    </div>
    ${rows.length ? rows.join('') : '<div class="empty-state">ルーティンがありません</div>'}
  </div>`;
}

async function routineNewHtml() {
  const exercises = await db.listExercises();
  const draft = state.newRoutine;
  const grouped = groupBy(exercises, 'muscleGroup');
  const canSave = draft.name.trim() && draft.selectedExerciseIds.size;
  return `
  <div style="padding:32px 26px 100px;display:flex;flex-direction:column;gap:22px;">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <button onclick="App.go('routines')">${icon.back('var(--text-dim)')}</button>
      <div style="font-size:15px;font-weight:700;">新しいルーティン</div>
      <div style="width:19px;"></div>
    </div>
    <input class="field-input" type="text" placeholder="ルーティン名(例: プッシュデイ)" value="${escapeAttr(draft.name)}" oninput="App.updateDraftName(this.value)">
    <div style="display:flex;flex-direction:column;gap:16px;">
      ${Object.entries(grouped).map(([group, list]) => `
        <div>
          <div style="font-size:12px;color:var(--text-dim);margin-bottom:8px;">${group}</div>
          ${list.map((ex) => {
            const checked = draft.selectedExerciseIds.has(ex.id);
            return `<button onclick="App.toggleDraftExercise('${ex.id}')" class="check-row" style="width:100%;text-align:left;">
              <span class="checkbox ${checked ? 'checked' : ''}">${checked ? icon.check('var(--bg)') : ''}</span>
              <span style="font-size:14px;">${ex.name}</span>
            </button>`;
          }).join('')}
        </div>`).join('')}
    </div>
  </div>
  <div style="padding:16px 26px 20px;border-top:1px solid var(--border);">
    <button id="save-routine-btn" class="btn-primary" onclick="App.saveDraftRoutine()" ${canSave ? '' : 'disabled'} style="width:100%;font-size:15px;padding:16px;">ルーティンを保存</button>
  </div>`;
}

async function sessionSetupHtml() {
  const draft = state.sessionSetup;
  const exercises = await db.listExercises();
  const grouped = groupBy(exercises, 'muscleGroup');
  const canStart = draft.selectedExerciseIds.size > 0;
  return `
  <div style="padding:32px 26px 100px;display:flex;flex-direction:column;gap:22px;">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <button onclick="App.go('home')">${icon.back('var(--text-dim)')}</button>
      <div style="font-size:15px;font-weight:700;">${draft.routineName}</div>
      <div style="width:19px;"></div>
    </div>
    <div style="font-size:12px;color:var(--text-dim);line-height:1.6;">AIのおすすめ種目にチェックが付いています。今日の内容に合わせて自由に追加・削除できます。</div>
    <div style="display:flex;flex-direction:column;gap:16px;">
      ${Object.entries(grouped).map(([group, list]) => `
        <div>
          <div style="font-size:12px;color:var(--text-dim);margin-bottom:8px;">${group}</div>
          ${list.map((ex) => {
            const checked = draft.selectedExerciseIds.has(ex.id);
            return `<button onclick="App.toggleSetupExercise('${ex.id}')" class="check-row" style="width:100%;text-align:left;">
              <span class="checkbox ${checked ? 'checked' : ''}">${checked ? icon.check('var(--bg)') : ''}</span>
              <span style="font-size:14px;">${ex.name}</span>
            </button>`;
          }).join('')}
        </div>`).join('')}
    </div>
  </div>
  <div style="padding:16px 26px 20px;border-top:1px solid var(--border);">
    <button id="start-session-btn" class="btn-primary" onclick="App.confirmStartSession()" ${canStart ? '' : 'disabled'} style="width:100%;font-size:15px;padding:16px;">この内容でトレーニング開始 (${draft.selectedExerciseIds.size}種目)</button>
  </div>`;
}

function navHtml() {
  if (state.screen === 'routine-new' || state.screen === 'session-setup') return '';
  const tabs = [['home', 'ホーム'], ['log', '記録'], ['progress', '進捗'], ['goal', '目標'], ['history', '履歴'], ['routines', 'ルーティン']];
  return `<div class="nav">${tabs.map(([key, label]) => {
    const active = state.screen === key;
    const color = active ? 'var(--accent)' : 'var(--text-faint)';
    return `<button class="nav-item" onclick="App.go('${key}')" style="color:${color};">${icon[key](color)}<span style="font-weight:${active ? 700 : 400};">${label}</span></button>`;
  }).join('')}</div>`;
}

async function render() {
  const screens = { home: homeHtml, log: logHtml, progress: progressHtml, goal: goalHtml, history: historyHtml, routines: routinesHtml, 'routine-new': routineNewHtml, 'session-setup': sessionSetupHtml };
  const fn = screens[state.screen] || homeHtml;
  const html = await fn();
  root.innerHTML = `<div class="screen">${html}</div>${navHtml()}`;
}

// ---------- actions ----------
async function go(name) {
  if (name === 'routine-new') state.newRoutine = { name: '', selectedExerciseIds: new Set() };
  if (name === 'log' && !state.activeSession) {
    const routines = await db.listRoutines();
    if (routines[0]) { await setupSession(routines[0].id); return; }
  }
  state.screen = name;
  render();
}

async function setupSession(routineId) {
  const routines = await db.listRoutines();
  const routine = routines.find((r) => r.id === routineId);
  if (!routine) return;
  state.sessionSetup = { routineId: routine.id, routineName: routine.name, selectedExerciseIds: new Set(routine.exerciseIds) };
  state.screen = 'session-setup';
  render();
}

function toggleSetupExercise(id) {
  const set = state.sessionSetup.selectedExerciseIds;
  if (set.has(id)) set.delete(id); else set.add(id);
  render();
}

async function buildSessionExercises(exerciseIds) {
  const exercises = await db.listExercises();
  const exMap = Object.fromEntries(exercises.map((e) => [e.id, e]));
  const sessionExercises = [];
  for (const exId of exerciseIds) {
    const ex = exMap[exId];
    if (!ex) continue;
    const previous = await db.lastSessionSetsForExercise(exId);
    sessionExercises.push({
      exerciseId: exId,
      exerciseName: ex.name,
      previous: previous ? previous.text : null,
      lastWeight: previous ? previous.lastWeight : null,
      lastReps: previous ? previous.lastReps : null,
      sets: []
    });
  }
  return sessionExercises;
}

async function confirmStartSession() {
  const draft = state.sessionSetup;
  if (!draft.selectedExerciseIds.size) return;
  const routines = await db.listRoutines();
  const routine = routines.find((r) => r.id === draft.routineId);
  const orderedIds = [];
  if (routine) routine.exerciseIds.forEach((id) => { if (draft.selectedExerciseIds.has(id)) orderedIds.push(id); });
  draft.selectedExerciseIds.forEach((id) => { if (!orderedIds.includes(id)) orderedIds.push(id); });

  const sessionExercises = await buildSessionExercises(orderedIds);
  state.selectedRoutineId = draft.routineId;
  state.activeSession = { routineId: draft.routineId, routineName: draft.routineName, exercises: sessionExercises, exerciseIndex: 0 };
  state.screen = 'log';
  render();
}

function cancelSession() {
  const hasData = state.activeSession && state.activeSession.exercises.some((e) => e.sets.length > 0);
  if (hasData && !confirm('記録を破棄しますか?')) return;
  state.activeSession = null;
  state.screen = 'home';
  render();
}

async function finishSession() {
  const session = state.activeSession;
  if (!session) return;
  const allSets = [];
  session.exercises.forEach((ex) => {
    ex.sets.forEach((s, idx) => {
      allSets.push({ exerciseId: ex.exerciseId, exerciseName: ex.exerciseName, weight: s.weight, reps: s.reps, order: idx });
    });
  });
  if (allSets.length) {
    await db.saveSession({ date: toISODate(new Date()), routineId: session.routineId, routineName: session.routineName }, allSets);
  }
  state.activeSession = null;
  state.screen = 'home';
  render();
}

function pickLogExercise(i) { state.activeSession.exerciseIndex = i; render(); }

function addSet() {
  const cur = state.activeSession.exercises[state.activeSession.exerciseIndex];
  const last = cur.sets[cur.sets.length - 1];
  const weight = last ? last.weight : (cur.lastWeight ?? 20);
  const reps = last ? last.reps : (cur.lastReps ?? 8);
  cur.sets.push({ weight, reps, done: false });
  render();
}

function adjustSet(i, field, delta) {
  const cur = state.activeSession.exercises[state.activeSession.exerciseIndex];
  const s = cur.sets[i];
  if (field === 'weight') s.weight = Math.max(0, +(s.weight + delta).toFixed(1));
  else s.reps = Math.max(1, s.reps + delta);
  render();
}

function toggleSetDone(i) {
  const cur = state.activeSession.exercises[state.activeSession.exerciseIndex];
  cur.sets[i].done = !cur.sets[i].done;
  render();
}

function pickProgressExercise(id) { state.progressExerciseId = id; render(); }

function saveGoalToStorage() {
  try { localStorage.setItem('muscle-log-goal', JSON.stringify(state.goal)); } catch (e) {}
}
function selectBodyType(key) { state.goal.bodyType = key; saveGoalToStorage(); render(); }
function adjustGoal(field, delta) {
  const g = state.goal;
  if (field === 'heightCm') g.heightCm = Math.min(210, Math.max(140, g.heightCm + delta));
  else if (field === 'weightKg') g.weightKg = Math.min(150, Math.max(40, +(g.weightKg + delta).toFixed(1)));
  else if (field === 'bodyFatPct') g.bodyFatPct = Math.min(40, Math.max(5, g.bodyFatPct + delta));
  saveGoalToStorage();
  render();
}

function toggleHistory(id) { state.historyExpandedId = state.historyExpandedId === id ? null : id; render(); }
function toggleRoutine(id) { state.routinesExpandedId = state.routinesExpandedId === id ? null : id; render(); }
async function deleteRoutine(id) {
  if (!confirm('このルーティンを削除しますか?')) return;
  await db.deleteRoutine(id);
  state.routinesExpandedId = null;
  render();
}

function updateDraftName(v) {
  state.newRoutine.name = v;
  const btn = document.getElementById('save-routine-btn');
  if (btn) btn.disabled = !(state.newRoutine.name.trim() && state.newRoutine.selectedExerciseIds.size);
}
function toggleDraftExercise(id) {
  const set = state.newRoutine.selectedExerciseIds;
  if (set.has(id)) set.delete(id); else set.add(id);
  render();
}
async function saveDraftRoutine() {
  const draft = state.newRoutine;
  if (!draft.name.trim() || draft.selectedExerciseIds.size === 0) return;
  const exercises = await db.listExercises();
  const selected = exercises.filter((e) => draft.selectedExerciseIds.has(e.id));
  const muscleGroups = [...new Set(selected.map((e) => e.muscleGroup.split('・')[0]))];
  await db.addRoutine({ name: draft.name.trim(), muscleGroup: muscleGroups.join('・'), exerciseIds: [...draft.selectedExerciseIds] });
  state.screen = 'routines';
  render();
}

function loadGoalFromStorage() {
  try {
    const raw = localStorage.getItem('muscle-log-goal');
    if (raw) Object.assign(state.goal, JSON.parse(raw));
  } catch (e) {}
}

window.App = {
  go, setupSession, toggleSetupExercise, confirmStartSession, cancelSession, finishSession,
  pickLogExercise, addSet, adjustSet, toggleSetDone,
  pickProgressExercise, selectBodyType, adjustGoal, toggleHistory, toggleRoutine, deleteRoutine,
  updateDraftName, toggleDraftExercise, saveDraftRoutine
};

async function init() {
  await db.init();
  loadGoalFromStorage();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  render();
}
init();
