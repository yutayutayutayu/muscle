const DB_NAME = 'muscle-log';
const DB_VERSION = 1;

function genId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2);
}

function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('exercises')) {
        db.createObjectStore('exercises', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('routines')) {
        db.createObjectStore('routines', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('sessions')) {
        const s = db.createObjectStore('sessions', { keyPath: 'id' });
        s.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('sets')) {
        const s = db.createObjectStore('sets', { keyPath: 'id' });
        s.createIndex('sessionId', 'sessionId');
        s.createIndex('exerciseId', 'exerciseId');
        s.createIndex('date', 'date');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function getAll(db, store) {
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function getAllByIndex(db, store, indexName, query) {
  return new Promise((resolve, reject) => {
    const idx = db.transaction(store, 'readonly').objectStore(store).index(indexName);
    const req = query === undefined ? idx.getAll() : idx.getAll(query);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function put(db, store, value) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    t.objectStore(store).put(value);
    t.oncomplete = () => resolve(value);
    t.onerror = () => reject(t.error);
  });
}

function putMany(db, store, values) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    const os = t.objectStore(store);
    values.forEach((v) => os.put(v));
    t.oncomplete = () => resolve(values);
    t.onerror = () => reject(t.error);
  });
}

function remove(db, store, id) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    t.objectStore(store).delete(id);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

const SEED_EXERCISES = [
  ['ベンチプレス', '胸'], ['インクラインダンベルプレス', '胸'], ['ディップス', '胸・三頭'],
  ['ショルダープレス', '肩'], ['サイドレイズ', '肩'], ['トライセプスプレスダウン', '三頭'],
  ['デッドリフト', '背中'], ['懸垂', '背中'], ['ベントオーバーロウ', '背中'], ['ラットプルダウン', '背中'],
  ['バーベルカール', '二頭'], ['ハンマーカール', '二頭'],
  ['スクワット', '脚'], ['レッグプレス', '脚'], ['レッグカール', '脚'], ['レッグエクステンション', '脚'], ['カーフレイズ', '脚']
];

export const db = {
  _handle: null,

  async init() {
    this._handle = await openDb();
    await this._seedIfEmpty();
  },

  async _seedIfEmpty() {
    const routines = await getAll(this._handle, 'routines');
    if (routines.length > 0) return;

    const exercises = SEED_EXERCISES.map(([name, muscleGroup]) => ({ id: genId(), name, muscleGroup }));
    await putMany(this._handle, 'exercises', exercises);
    const byName = Object.fromEntries(exercises.map((e) => [e.name, e.id]));

    const routineSeeds = [
      { name: 'プッシュデイ', muscleGroup: '胸・肩・三頭', names: ['ベンチプレス', 'インクラインダンベルプレス', 'ショルダープレス', 'サイドレイズ', 'ディップス', 'トライセプスプレスダウン'] },
      { name: 'プルデイ', muscleGroup: '背中・二頭', names: ['デッドリフト', '懸垂', 'ベントオーバーロウ', 'ラットプルダウン', 'バーベルカール', 'ハンマーカール'] },
      { name: 'レッグデイ', muscleGroup: '脚', names: ['スクワット', 'レッグプレス', 'レッグカール', 'レッグエクステンション', 'カーフレイズ'] }
    ].map((r) => ({ id: genId(), name: r.name, muscleGroup: r.muscleGroup, exerciseIds: r.names.map((n) => byName[n]) }));

    await putMany(this._handle, 'routines', routineSeeds);
  },

  async listExercises() {
    const all = await getAll(this._handle, 'exercises');
    return all.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  },

  async listRoutines() {
    return getAll(this._handle, 'routines');
  },

  async addRoutine(routine) {
    const doc = { id: genId(), ...routine };
    await put(this._handle, 'routines', doc);
    return doc;
  },

  async deleteRoutine(id) {
    await remove(this._handle, 'routines', id);
  },

  async listSessions() {
    const all = await getAll(this._handle, 'sessions');
    return all.sort((a, b) => (a.date < b.date ? 1 : -1));
  },

  async saveSession(session, sets) {
    const sessionDoc = { id: genId(), ...session };
    await put(this._handle, 'sessions', sessionDoc);
    if (sets.length) {
      const setDocs = sets.map((s) => ({ id: genId(), sessionId: sessionDoc.id, date: sessionDoc.date, ...s }));
      await putMany(this._handle, 'sets', setDocs);
    }
    return sessionDoc;
  },

  async setsForSession(sessionId) {
    return getAllByIndex(this._handle, 'sets', 'sessionId', sessionId);
  },

  async setsForExercise(exerciseId) {
    const all = await getAllByIndex(this._handle, 'sets', 'exerciseId', exerciseId);
    return all.sort((a, b) => (a.date > b.date ? 1 : -1));
  },

  async lastSessionSetsForExercise(exerciseId) {
    const sets = await this.setsForExercise(exerciseId);
    if (!sets.length) return null;
    const lastSessionId = sets[sets.length - 1].sessionId;
    const lastSets = sets.filter((s) => s.sessionId === lastSessionId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const same = lastSets.every((s) => s.weight === lastSets[0].weight && s.reps === lastSets[0].reps);
    const text = same
      ? `${lastSets[0].weight > 0 ? lastSets[0].weight + 'kg' : '自重'} × ${lastSets[0].reps} × ${lastSets.length}set`
      : lastSets.map((s) => `${s.weight > 0 ? s.weight + 'kg' : '自重'}×${s.reps}`).join(', ');
    const final = lastSets[lastSets.length - 1];
    return { text, lastWeight: final.weight, lastReps: final.reps };
  },

  async exercisesWithData() {
    const allSets = await getAll(this._handle, 'sets');
    const seen = new Map();
    allSets.sort((a, b) => (a.date < b.date ? 1 : -1));
    for (const s of allSets) {
      if (!seen.has(s.exerciseId)) seen.set(s.exerciseId, s.exerciseName);
    }
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  },

  async computeStreaks() {
    const sessions = await this.listSessions();
    const dates = [...new Set(sessions.map((s) => s.date))].sort();
    const dateSet = new Set(dates);
    const dayMs = 86400000;
    const toDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };

    let longest = 0, current = 0, monthRate = 0;

    if (dates.length) {
      let runStart = dates[0], prev = dates[0];
      for (let i = 1; i < dates.length; i++) {
        const gap = Math.round((toDate(dates[i]) - toDate(prev)) / dayMs);
        if (gap > 3) {
          longest = Math.max(longest, Math.round((toDate(prev) - toDate(runStart)) / dayMs) + 1);
          runStart = dates[i];
        }
        prev = dates[i];
      }
      longest = Math.max(longest, Math.round((toDate(prev) - toDate(runStart)) / dayMs) + 1);

      const today = new Date(); today.setHours(0, 0, 0, 0);
      const lastDate = toDate(dates[dates.length - 1]);
      const gapFromToday = Math.round((today - lastDate) / dayMs);
      if (gapFromToday <= 2) {
        let end = dates.length - 1, start = end;
        while (start > 0) {
          const gap = Math.round((toDate(dates[start]) - toDate(dates[start - 1])) / dayMs);
          if (gap > 3) break;
          start--;
        }
        current = Math.round((toDate(dates[end]) - toDate(dates[start])) / dayMs) + 1;
      }

      const now = new Date();
      const y = now.getFullYear(), m = now.getMonth();
      const daysElapsed = now.getDate();
      const monthDates = dates.filter((iso) => { const d = toDate(iso); return d.getFullYear() === y && d.getMonth() === m; });
      monthRate = Math.round((monthDates.length / daysElapsed) * 100);
    }

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const endOfWeek = new Date(today); endOfWeek.setDate(today.getDate() + (6 - today.getDay()));
    const start = new Date(endOfWeek); start.setDate(endOfWeek.getDate() - 34);
    const days = [];
    for (let i = 0; i < 35; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const iso = toISODate(d);
      days.push({ date: iso, trained: dateSet.has(iso), future: d > today });
    }
    const weeks = [];
    for (let i = 0; i < 5; i++) weeks.push(days.slice(i * 7, i * 7 + 7));

    return { current, longest, monthRate: Number.isFinite(monthRate) ? monthRate : 0, weeks };
  },

  async sessionsThisWeek() {
    const sessions = await this.listSessions();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const startOfWeek = new Date(today); startOfWeek.setDate(today.getDate() - today.getDay());
    const startIso = toISODate(startOfWeek);
    return sessions.filter((s) => s.date >= startIso);
  }
};

export { toISODate, genId };
