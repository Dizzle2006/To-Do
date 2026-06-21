'use strict';

class AufgabenApp {
  constructor() {
    this.WD  = ['So','Mo','Di','Mi','Do','Fr','Sa'];
    this.WDL = ['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
    this.ML  = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
    this._KEY      = 'todoReminderDB_v1';
    this._SHOP_KEY = 'shoppingListDB_v1';
    this._notifTimers = {};
    this._rec = null;
    this.accent = '#0A84FF';

    const now = new Date();
    this.state = {
      tasks: this._load(),
      view: 'list',
      sheetOpen: false,
      selectedDate: this._isoOf(now),
      viewYear: now.getFullYear(),
      viewMonth: now.getMonth(),
      calView: 'month',
      catFilter: '',
      editingId: null,
      draftTitle: '',
      draftDate: this._isoOf(now),
      draftTime: '09:00',
      draftDuration: '',
      draftReminders: [1],
      draftCat: '',
      draftNotes: '',
      draftSubtasks: [],
      draftNewSub: '',
      draftFromVoice: null,
      parseSummary: null,
      dictOpen: false,
      listening: false,
      transcript: '',
      manualText: '',
      micError: null,
      notifPermission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
      // ── NEUE EINKAUFSLISTE ────────────────────────────────────
      mainView: 'tasks',          // 'tasks' | 'shopping'
      shopping: this._loadShopping(),
      shoppingDraftName: '',
      shoppingDraftCat: 'lebensmittel',
    };

    this._render();
    this._attachEvents();
  }

  // ── STATE ──────────────────────────────────────────────────────────────────
  setState(patch) {
    this._syncInputState();
    const next = typeof patch === 'function' ? patch(this.state) : patch;
    Object.assign(this.state, next);
    this._render();
  }

  // ── DATE HELPERS ───────────────────────────────────────────────────────────
  _isoOf(d) {
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }
  _parseISO(s) { return new Date(s + 'T00:00:00'); }
  _addDays(iso, n) {
    const d = this._parseISO(iso); d.setDate(d.getDate() + n); return this._isoOf(d);
  }
  _diffDays(a, b) { return Math.round((this._parseISO(b) - this._parseISO(a)) / 86400000); }
  _shortDate(iso) {
    const d = this._parseISO(iso);
    return this.WD[d.getDay()] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.';
  }
  _longDate(iso) {
    const d = this._parseISO(iso);
    return this.WDL[d.getDay()] + ', ' + d.getDate() + '. ' + this.ML[d.getMonth()];
  }
  _weekRangeLabel(iso) {
    const d = this._parseISO(iso);
    const dow = (d.getDay() + 6) % 7;
    const mon = new Date(d); mon.setDate(d.getDate() - dow);
    const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    const f = x => x.getDate() + '.' + (x.getMonth() + 1) + '.';
    return mon.getMonth() === sun.getMonth()
      ? mon.getDate() + '–' + sun.getDate() + '. ' + this.ML[mon.getMonth()]
      : f(mon) + '–' + f(sun);
  }

  // ── TASK PERSISTENCE ───────────────────────────────────────────────────────
  _load() {
    try {
      const t = JSON.parse(localStorage.getItem(this._KEY));
      if (Array.isArray(t)) return t.map(x => ({ category: '', notes: '', subtasks: [], ...x }));
    } catch (e) {}
    return this._seed();
  }
  _persist(tasks) { try { localStorage.setItem(this._KEY, JSON.stringify(tasks)); } catch (e) {} }
  _commit(tasks) { this._persist(tasks); this.setState({ tasks }); }
  _seed() {
    const r = n => this._addDays(this._isoOf(new Date()), n);
    return [
      { id:1, title:'Mama anrufen',            category:'privat',  date:r(0), time:'18:00', duration:null, reminders:[1],   done:false, notes:'',                           subtasks:[] },
      { id:2, title:'Team-Meeting vorbereiten',category:'arbeit',  date:r(0), time:'09:00', duration:60,   reminders:[1],   done:true,  notes:'Folien prüfen',              subtasks:[{id:1,title:'Folien aktualisieren',done:true},{id:2,title:'Agenda senden',done:false}] },
      { id:3, title:'Einkaufen gehen',         category:'einkauf', date:r(1), time:'11:00', duration:30,   reminders:[1],   done:false, notes:'',                           subtasks:[{id:3,title:'Milch',done:false},{id:4,title:'Brot',done:false},{id:5,title:'Obst',done:false}] },
      { id:4, title:'Zahnarzt-Termin',         category:'privat',  date:r(2), time:'10:30', duration:45,   reminders:[1,3], done:false, notes:'Versicherungskarte mitnehmen',subtasks:[] },
      { id:5, title:'Steuererklärung abgeben', category:'arbeit',  date:r(5), time:'17:00', duration:null, reminders:[2,7], done:false, notes:'',                           subtasks:[] },
      { id:6, title:'Geschenk für Lisa kaufen',category:'privat',  date:r(9), time:'15:00', duration:null, reminders:[3,7], done:false, notes:'',                           subtasks:[] },
    ];
  }
  _nextId() { return this.state.tasks.reduce((m, t) => Math.max(m, t.id), 0) + 1; }

  // ── SHOPPING PERSISTENCE ───────────────────────────────────────────────────
  _loadShopping() {
    try {
      const d = JSON.parse(localStorage.getItem(this._SHOP_KEY));
      if (d && Array.isArray(d.categories)) return d;
    } catch (e) {}
    return this._seedShopping();
  }
  _persistShopping(shop) {
    try { localStorage.setItem(this._SHOP_KEY, JSON.stringify(shop)); } catch (e) {}
  }
  _seedShopping() {
    return {
      categories: [
        { id:'lebensmittel', name:'Lebensmittel', color:'#34C759',
          items:[
            {id:101, name:'Milch (1,5%)', done:false},
            {id:102, name:'Vollkornbrot',  done:false},
            {id:103, name:'Eier (12 St.)', done:true},
            {id:104, name:'Äpfel (Bio)',   done:false},
            {id:105, name:'Haferflocken',  done:false},
          ]
        },
        { id:'tech', name:'Tech', color:'#0A84FF',
          items:[
            {id:201, name:'USB-C Kabel (2m)', done:false},
            {id:202, name:'Powerbank',          done:false},
          ]
        },
        { id:'home', name:'Home & Decor', color:'#FF9F0A',
          items:[
            {id:301, name:'Duftkerzen',       done:false},
            {id:302, name:'Blumentopf (groß)', done:false},
          ]
        },
        { id:'kleidung', name:'Kleidung', color:'#FF6B6B', items:[] },
        { id:'gesundheit', name:'Gesundheit', color:'#BF5AF2',
          items:[
            {id:501, name:'Vitamin D3',  done:false},
            {id:502, name:'Magnesium',   done:true},
          ]
        },
        { id:'sonstiges', name:'Sonstiges', color:'#8E8E93', items:[] },
      ]
    };
  }

  // ── SHOPPING ACTIONS ───────────────────────────────────────────────────────
  saveShoppingItem() {
    const s = this.state;
    const name = (s.shoppingDraftName || '').trim();
    if (!name) return;
    const shop = JSON.parse(JSON.stringify(s.shopping));
    const cat = shop.categories.find(c => c.id === s.shoppingDraftCat);
    if (!cat) return;
    cat.items.push({ id: Date.now(), name, done: false });
    this._persistShopping(shop);
    this.setState({ shopping: shop, sheetOpen: false, shoppingDraftName: '' });
  }
  _toggleShoppingItem(catId, itemId) {
    if (navigator.vibrate) navigator.vibrate(9);
    const shop = JSON.parse(JSON.stringify(this.state.shopping));
    const cat = shop.categories.find(c => c.id === catId);
    if (!cat) return;
    const item = cat.items.find(i => i.id === itemId);
    if (item) item.done = !item.done;
    this._persistShopping(shop);
    this.setState({ shopping: shop });
  }
  _deleteShoppingItem(catId, itemId) {
    const shop = JSON.parse(JSON.stringify(this.state.shopping));
    const cat = shop.categories.find(c => c.id === catId);
    if (!cat) return;
    cat.items = cat.items.filter(i => i.id !== itemId);
    this._persistShopping(shop);
    this.setState({ shopping: shop });
  }
  _clearDoneShoppingItems() {
    const shop = JSON.parse(JSON.stringify(this.state.shopping));
    for (const cat of shop.categories) cat.items = cat.items.filter(i => !i.done);
    this._persistShopping(shop);
    this.setState({ shopping: shop });
  }

  // ── TASK HELPERS ───────────────────────────────────────────────────────────
  _remLabel(o) { return o === 7 ? '1 Woche vorher' : (o + (o === 1 ? ' Tag' : ' Tage') + ' vorher'); }
  _remShort(o) { return o === 7 ? '1 Wo' : (o + (o === 1 ? ' Tag' : ' Tage')); }
  _hasActiveReminder(t, today) {
    return (t.reminders || []).some(o => {
      const rd = this._addDays(t.date, -o);
      return rd <= today && today <= t.date;
    });
  }
  _dueText(date, today) {
    const d = this._diffDays(today, date);
    if (d < 0) return 'überfällig';
    if (d === 0) return 'heute fällig';
    if (d === 1) return 'morgen fällig';
    return 'in ' + d + ' Tagen';
  }
  _catColor(id) {
    return { privat: '#FF6B6B', arbeit: this.accent, einkauf: '#34C759' }[id] || '#AEAEB2';
  }
  _catEmoji(id) {
    const icons = {
      lebensmittel: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/></svg>`,
      tech:         `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`,
      home:         `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
      kleidung:     `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46L16 2a4 4 0 01-8 0L3.62 3.46a2 2 0 00-1.34 2.23l.58 3.57a1 1 0 00.99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 002-2V10h2.15a1 1 0 00.99-.84l.58-3.57a2 2 0 00-1.34-2.23z"/></svg>`,
      gesundheit:   `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>`,
      sonstiges:    `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke-linecap="round"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>`,
    };
    return icons[id] || icons.sonstiges;
  }
  _e(s) {
    return String(s == null ? '' : s)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  // ── TASK ACTIONS ───────────────────────────────────────────────────────────
  toggleDone(id) {
    if (navigator.vibrate) navigator.vibrate(9);
    this._commit(this.state.tasks.map(t => t.id === id ? { ...t, done: !t.done } : t));
  }
  clearDone() { this._commit(this.state.tasks.filter(t => !t.done)); }

  openSheet() {
    const s = this.state;
    this.setState({
      sheetOpen: true, editingId: null,
      draftTitle: '',
      draftDate: s.view === 'calendar' ? s.selectedDate : this._isoOf(new Date()),
      draftTime: '09:00', draftDuration: '', draftReminders: [1],
      draftCat: s.catFilter || '', draftNotes: '',
      draftSubtasks: [], draftNewSub: '',
      draftFromVoice: null, parseSummary: null,
    });
  }
  openEdit(t) {
    this.setState({
      sheetOpen: true, editingId: t.id,
      draftTitle: t.title, draftDate: t.date, draftTime: t.time,
      draftDuration: t.duration ? String(t.duration) : '',
      draftReminders: [...(t.reminders || [])],
      draftCat: t.category || '', draftNotes: t.notes || '',
      draftSubtasks: JSON.parse(JSON.stringify(t.subtasks || [])),
      draftNewSub: '', draftFromVoice: null, parseSummary: null,
    });
  }
  closeSheet() { this.setState({ sheetOpen: false }); }

  toggleReminder(o) {
    const cur = this.state.draftReminders;
    this.setState({ draftReminders: cur.includes(o) ? cur.filter(x => x !== o) : [...cur, o] });
  }

  saveTask() {
    const s = this.state;
    if (!s.draftTitle.trim() || !s.draftDate) return;
    const dur = s.draftDuration ? (parseInt(s.draftDuration, 10) || null) : null;
    let subs = [...s.draftSubtasks];
    if (s.draftNewSub.trim()) subs.push({ id: Date.now(), title: s.draftNewSub.trim(), done: false });
    const data = {
      title: s.draftTitle.trim(), date: s.draftDate, time: s.draftTime || '09:00',
      duration: dur, reminders: [...s.draftReminders].sort((a, b) => a - b),
      category: s.draftCat, notes: s.draftNotes, subtasks: subs,
    };
    let tasks, savedId;
    if (s.editingId != null) {
      tasks = s.tasks.map(t => t.id === s.editingId ? { ...t, ...data } : t);
      savedId = s.editingId;
    } else {
      savedId = this._nextId();
      tasks = [...s.tasks, { id: savedId, done: false, ...data }];
    }
    this._persist(tasks);
    this._scheduleNotifs({ id: savedId, ...data, done: false });
    this.setState({ tasks, sheetOpen: false });
  }

  deleteTask() {
    const id = this.state.editingId;
    if (id == null) return;
    this._commit(this.state.tasks.filter(t => t.id !== id));
    this.setState({ sheetOpen: false });
  }

  addDraftSub() {
    const t = (this.state.draftNewSub || '').trim();
    if (!t) return;
    this.setState({
      draftSubtasks: [...this.state.draftSubtasks, { id: Date.now(), title: t, done: false }],
      draftNewSub: '',
    });
  }

  shiftMonth(delta) {
    let m = this.state.viewMonth + delta, y = this.state.viewYear;
    if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
    this.setState({ viewMonth: m, viewYear: y });
  }

  async requestNotifPermission() {
    if (typeof Notification === 'undefined') return;
    try {
      const p = await Notification.requestPermission();
      this.setState({ notifPermission: p });
      if (p === 'granted') {
        for (const t of this.state.tasks) {
          if (!t.done && (t.reminders || []).length > 0) this._scheduleNotifs(t);
        }
      }
    } catch (e) {}
  }

  _scheduleNotifs(task) {
    (this._notifTimers[task.id] || []).forEach(x => clearTimeout(x));
    this._notifTimers[task.id] = [];
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const taskDt = new Date(task.date + 'T' + task.time + ':00');
    for (const o of (task.reminders || [])) {
      const delay = new Date(taskDt.getTime() - o * 86400000).getTime() - Date.now();
      if (delay > 0 && delay < 7 * 86400000) {
        const timer = setTimeout(() => {
          try { new Notification('⏰ ' + task.title, { body: o === 1 ? 'Morgen fällig' : 'In ' + o + ' Tagen fällig' }); } catch (e) {}
        }, delay);
        this._notifTimers[task.id].push(timer);
      }
    }
  }

  exportICS() {
    const esc = s => (s || '').replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
    const fmt = (date, time) => date.replace(/-/g, '') + 'T' + time.replace(':', '') + '00';
    const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//AufgabenApp//DE','CALSCALE:GREGORIAN'];
    for (const t of this.state.tasks.filter(x => !x.done)) {
      lines.push('BEGIN:VEVENT','UID:task-' + t.id + '@aufgaben-app');
      lines.push('SUMMARY:' + esc(t.title),'DTSTART:' + fmt(t.date, t.time));
      if (t.duration) {
        const s2 = new Date(t.date + 'T' + t.time + ':00');
        const e2 = new Date(s2.getTime() + t.duration * 60000);
        lines.push('DTEND:' + fmt(this._isoOf(e2),
          String(e2.getHours()).padStart(2,'0') + ':' + String(e2.getMinutes()).padStart(2,'0')));
      }
      if (t.notes) lines.push('DESCRIPTION:' + esc(t.notes));
      for (const o of (t.reminders || []))
        lines.push('BEGIN:VALARM','TRIGGER:-P' + o + 'D','ACTION:DISPLAY','DESCRIPTION:Erinnerung','END:VALARM');
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'aufgaben.ics';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }

  // ── DICTATION ──────────────────────────────────────────────────────────────
  startDictation() {
    this.setState({ dictOpen: true, transcript: '', manualText: '', micError: null });
    this._tryListen();
  }
  _tryListen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { this.setState({ listening: false, micError: 'Spracherkennung nicht verfügbar – tippe deinen Satz unten ein.' }); return; }
    try {
      const rec = new SR();
      rec.lang = 'de-DE'; rec.interimResults = true; rec.continuous = true;
      rec.onresult = e => { let txt = ''; for (let i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript; this.setState({ transcript: txt }); };
      rec.onerror = e => { this.setState({ listening: false, micError: (e && e.error === 'not-allowed') ? 'Mikrofon blockiert – tippe den Satz unten ein.' : 'Mikrofon nicht verfügbar – tippe den Satz unten ein.' }); };
      rec.onend = () => { if (this.state.listening) this.setState({ listening: false }); };
      this._rec = rec; rec.start();
      this.setState({ listening: true, micError: null });
    } catch (err) { this.setState({ listening: false, micError: 'Mikrofon nicht verfügbar – tippe den Satz unten ein.' }); }
  }
  toggleListen() {
    if (this.state.listening) { try { this._rec && this._rec.stop(); } catch (e) {} this.setState({ listening: false }); }
    else this._tryListen();
  }
  closeDictation() {
    try { this._rec && this._rec.stop(); } catch (e) {}
    this.setState({ dictOpen: false, listening: false });
  }
  applyVoice() {
    const text = (this.state.transcript || '').trim() || (this.state.manualText || '').trim();
    if (!text) return;
    try { this._rec && this._rec.stop(); } catch (e) {}
    const p = this._parseGerman(text);
    this.setState({
      listening: false, dictOpen: false, sheetOpen: true, editingId: null,
      draftTitle: p.title, draftDate: p.date, draftTime: p.time,
      draftDuration: p.duration ? String(p.duration) : '', draftReminders: p.reminders,
      draftCat: p.category, draftNotes: '', draftSubtasks: [], draftNewSub: '',
      draftFromVoice: text, parseSummary: p.summary,
    });
  }

  _parseGerman(raw) {
    const orig = (raw || '').trim(), low = orig.toLowerCase();
    const ranges = [];
    const mark = re => { const m = low.match(re); if (m && m.index != null) ranges.push([m.index, m.index + m[0].length]); return m; };
    const markAll = re => { const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'); let m; while ((m = r.exec(low))) { if (!m[0]) { r.lastIndex++; continue; } ranges.push([m.index, m.index + m[0].length]); } };
    const W = {ein:1,eine:1,einen:1,einem:1,einer:1,zwei:2,drei:3,vier:4,fünf:5,fuenf:5,sechs:6,sieben:7,acht:8,neun:9,zehn:10,elf:11,zwölf:12,zwoelf:12};
    const num = w => { if (w == null) return null; if (/^\d+$/.test(w)) return parseInt(w, 10); return W[w] != null ? W[w] : null; };
    const HW = '\\d{1,2}|ein|eine|zwei|drei|vier|fünf|fuenf|sechs|sieben|acht|neun|zehn|elf|zwölf|zwoelf';
    const today = this._isoOf(new Date());
    let date = null, time = null, duration = null, reminders = [], category = '', m;

    if (/(einkauf|supermarkt|lebensmittel|rewe|aldi|lidl|kaufland)/.test(low)) category = 'einkauf';
    else if (/(arbeit|beruflich|büro|buero|kolleg|chef|meeting|präsentation|praesentation|report|projekt|deadline|office)/.test(low)) category = 'arbeit';
    else if (/(privat|persönlich|persoenlich|familie|freund|hobby|sport|arzt)/.test(low)) category = 'privat';

    if ((m = mark(/\b(\d+|ein|eine|einer)\s+woche[n]?\s+(?:vorher|davor|im voraus)/))) reminders.push((num(m[1]) || 1) * 7);
    if ((m = mark(/\b(\d+|ein|eine|einen|zwei|drei|vier|fünf|fuenf|sechs|sieben)\s+tag(?:e|en)?\s+(?:vorher|davor|im voraus)/))) { const n = num(m[1]); if (n) reminders.push(n); }
    if (mark(/\b(?:am vortag|tags zuvor|tags davor|einen tag vorher|am tag davor|tag vorher)\b/)) reminders.push(1);
    if (/(erinner|benachrichtig|reminder|bescheid|wecker|alarm)/.test(low) && reminders.length === 0) reminders.push(1);
    markAll(/\berinnere?\s+mich(\s+bitte)?\b/); markAll(/\bbenachrichtige?\s+mich(\s+bitte)?\b/);
    markAll(/\bgib\s+mir\s+bescheid\b/); markAll(/\b(?:erinnerung|vorher|davor|im voraus)\b/);

    if ((m = mark(/\b(?:für\s+|fuer\s+)?(\d+)\s*(?:minuten|minute|min)\b/))) duration = parseInt(m[1], 10);
    else if ((m = mark(/\b(?:für\s+|fuer\s+)?(anderthalb|eineinhalb|\d+|ein|eine|zwei|drei|vier)\s+stunde[n]?\b/))) { const w = m[1]; duration = (w === 'anderthalb' || w === 'eineinhalb') ? 90 : (num(w) || 1) * 60; }
    else if (mark(/\b(?:eine\s+)?halbe\s+stunde\b/)) duration = 30;

    if ((m = mark(/\b(?:um\s+)?(\d{1,2}):(\d{2})\b/))) time = String(parseInt(m[1], 10)).padStart(2, '0') + ':' + m[2];
    else if ((m = mark(new RegExp('\\b(?:um\\s+)?(\\d{1,2})\\s+uhr\\s+(\\d{1,2})\\b')))) time = String(parseInt(m[1], 10)).padStart(2, '0') + ':' + String(parseInt(m[2], 10)).padStart(2, '0');
    else if ((m = mark(new RegExp('\\b(?:um\\s+)?halb\\s+(' + HW + ')\\b')))) { let h = (num(m[1]) || 1) - 1; if (h < 0) h = 23; time = String(h).padStart(2, '0') + ':30'; }
    else if ((m = mark(new RegExp('\\b(?:um\\s+)?viertel\\s+vor\\s+(' + HW + ')\\b')))) { let h = (num(m[1]) || 1) - 1; if (h < 0) h = 23; time = String(h).padStart(2, '0') + ':45'; }
    else if ((m = mark(new RegExp('\\b(?:um\\s+)?viertel\\s+nach\\s+(' + HW + ')\\b')))) { let h = num(m[1]) || 0; time = String(h).padStart(2, '0') + ':15'; }
    else if ((m = mark(/\b(?:um\s+)?(\d{1,2})\s*uhr\b/))) time = String(parseInt(m[1], 10)).padStart(2, '0') + ':00';
    else if ((m = mark(/\bum\s+(\d{1,2})\b/))) time = String(parseInt(m[1], 10)).padStart(2, '0') + ':00';
    if (!time) {
      if (mark(/\b(?:früh morgens|morgen früh|morgens|am morgen|vormittags|am vormittag)\b/)) time = '08:00';
      else if (mark(/\b(?:mittags|am mittag|zu mittag)\b/)) time = '12:00';
      else if (mark(/\b(?:nachmittags|am nachmittag)\b/)) time = '15:00';
      else if (mark(/\b(?:abends|am abend|heute abend|zu abend)\b/)) time = '18:00';
      else if (mark(/\b(?:nachts|in der nacht)\b/)) time = '21:00';
    }
    markAll(/\buhr\b/);

    const wd = {sonntag:0,montag:1,dienstag:2,mittwoch:3,donnerstag:4,freitag:5,samstag:6,sonnabend:6};
    const nxtWD = dow => { const b = new Date(); b.setHours(0,0,0,0); let diff = (dow - b.getDay() + 7) % 7; if (!diff) diff = 7; const d = new Date(b); d.setDate(b.getDate() + diff); return this._isoOf(d); };
    if (mark(/\bübermorgen\b/) || mark(/\buebermorgen\b/)) date = this._addDays(today, 2);
    else if (mark(/\bmorgen\b/)) date = this._addDays(today, 1);
    else if (mark(/\bheute\b/)) date = today;
    if (!date && (m = mark(/\bin\s+(\d+|ein|eine|einer|zwei|drei|vier|fünf|fuenf|sechs|sieben|acht|neun|zehn)\s+tag(?:e|en)?\b/))) { const n = num(m[1]); if (n != null) date = this._addDays(today, n); }
    if (!date && (m = mark(/\bin\s+(\d+|ein|eine|einer|zwei|drei|vier)\s+woche[n]?\b/))) date = this._addDays(today, (num(m[1]) || 1) * 7);
    if (!date && (m = mark(/\b(?:am\s+)?(\d{1,2})\.\s*(\d{1,2})\.?\b/))) { const day = parseInt(m[1], 10), mon = parseInt(m[2], 10) - 1, y = new Date().getFullYear(); let d = new Date(y, mon, day); if (this._isoOf(d) < today) d = new Date(y + 1, mon, day); date = this._isoOf(d); }
    if (!date && (m = mark(/\b(?:am\s+)?(\d{1,2})\.(?:ten|sten|en)?\b/))) { const day = parseInt(m[1], 10), n2 = new Date(); let d = new Date(n2.getFullYear(), n2.getMonth(), day); if (this._isoOf(d) < today) d = new Date(n2.getFullYear(), n2.getMonth() + 1, day); date = this._isoOf(d); }
    if (!date && (m = mark(/\b(?:am\s+|diesen\s+|nächsten\s+|naechsten\s+|kommenden\s+)?(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag)\b/))) date = nxtWD(wd[m[1]]);
    if (!date) date = today;

    const keep = orig.split('');
    for (const [a, b] of ranges) for (let i = a; i < b && i < keep.length; i++) keep[i] = '';
    let title = keep.join('').replace(/[.,;:!?]/g, ' ').replace(/\s+/g, ' ').trim();
    const lead = /^(?:und|dann|also|bitte|noch|ich|muss|möchte|moechte|will|soll|sollte|werde|den|die|das|einen|eine|ein|mein|meine|zum|zur|am|um|im|nochmal)\s+/i;
    for (let i = 0; i < 4; i++) title = title.replace(lead, '');
    title = title.replace(/\s+(?:um|am|im|und|den|die|das)\s*$/i, '').replace(/\s+/g, ' ').trim();
    if (!title) title = 'Neue Aufgabe';
    title = title.charAt(0).toUpperCase() + title.slice(1);
    reminders = [...new Set(reminders)].filter(n => n > 0).sort((a, b) => a - b);
    const tShow = time || '09:00';
    const parts = [this._shortDate(date), tShow];
    if (duration) parts.push(duration + ' Min.');
    if (reminders.length) parts.push('Erinnerung ' + reminders.map(o => this._remShort(o)).join(', ') + ' vorher');
    return { title, date, time: tShow, duration, reminders, category, summary: parts.join('  ·  ') };
  }

  // ── RENDER ─────────────────────────────────────────────────────────────────
  _syncInputState() {
    const map = {
      'draft-title':'draftTitle','draft-date':'draftDate','draft-time':'draftTime',
      'draft-duration':'draftDuration','draft-notes':'draftNotes','draft-new-sub':'draftNewSub',
      'dict-manual':'manualText','shop-draft-name':'shoppingDraftName'
    };
    for (const [id, key] of Object.entries(map)) { const el = document.getElementById(id); if (el) this.state[key] = el.value; }
  }

  _render() {
    this._renderHeader();
    this._renderContent();
    this._renderSheet();
    this._renderDict();
    this._updateTabs();
    this._updateOverlay();
    this._updateMainView();
  }

  _updateTabs() {
    const listEl = document.getElementById('tab-list'), calEl = document.getElementById('tab-cal');
    if (listEl) listEl.style.color = this.state.view === 'list' ? this.accent : '#C7C7CC';
    if (calEl)  calEl.style.color  = this.state.view === 'calendar' ? this.accent : '#C7C7CC';
  }
  _updateOverlay() {
    const el = document.getElementById('sheet-overlay');
    if (!el) return;
    el.style.opacity = this.state.sheetOpen ? '1' : '0';
    el.style.pointerEvents = this.state.sheetOpen ? 'auto' : 'none';
  }

  // ── MAIN-VIEW SYNC ─────────────────────────────────────────────────────────
  _updateMainView() {
    const isShop = this.state.mainView === 'shopping';
    const tabBar = document.getElementById('tab-bar');
    const micFab = document.getElementById('mic-fab');
    const addFab = document.getElementById('add-fab');
    const content = document.getElementById('content-area');

    if (tabBar) tabBar.style.display = isShop ? 'none' : 'flex';
    if (micFab) micFab.style.display = isShop ? 'none' : 'flex';
    if (content) {
      content.style.paddingBottom = isShop
        ? 'calc(96px + env(safe-area-inset-bottom, 0px))'
        : 'calc(190px + env(safe-area-inset-bottom, 0px))';
    }
    if (addFab) {
      addFab.style.bottom = isShop
        ? 'calc(26px + env(safe-area-inset-bottom, 0px))'
        : 'calc(100px + env(safe-area-inset-bottom, 0px))';
      addFab.setAttribute('aria-label', isShop ? 'Eintrag hinzufügen' : 'Aufgabe hinzufügen');
    }
  }

  // ── SWITCH HTML ────────────────────────────────────────────────────────────
  _switchHTML() {
    const s = this.state;
    const ta = s.mainView === 'tasks', sa = s.mainView === 'shopping';
    return `<div class="main-switch">
      <div class="main-switch-pill">
        <div class="main-switch-btn" data-action="set-main-tasks"
          style="background:${ta?'#fff':'transparent'};color:${ta?'#1C1C1E':'#8E8E93'};box-shadow:${ta?'0 1px 4px rgba(0,0,0,0.13)':'none'};">Aufgaben</div>
        <div class="main-switch-btn" data-action="set-main-shop"
          style="background:${sa?'#fff':'transparent'};color:${sa?'#1C1C1E':'#8E8E93'};box-shadow:${sa?'0 1px 4px rgba(0,0,0,0.13)':'none'};">Liste</div>
      </div>
    </div>`;
  }

  // ── HEADER ─────────────────────────────────────────────────────────────────
  _renderHeader() {
    const s = this.state, el = document.getElementById('header-area');
    if (!el) return;
    const today = this._isoOf(new Date());
    const sw = this._switchHTML();

    if (s.mainView === 'shopping') {
      const allItems = s.shopping.categories.flatMap(c => c.items);
      const total = allItems.length, done = allItems.filter(i => i.done).length;
      const sub = total === 0 ? 'Noch nichts eingetragen' : (done + ' von ' + total + ' erledigt');
      const clearBtn = done > 0
        ? `<div class="icon-btn" data-action="clear-done-shop" title="Erledigte löschen" style="background:#FFF0EE;">
            <svg width="15" height="16" viewBox="0 0 24 24" fill="none">
              <path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" stroke="#FF3B30" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>`
        : '<div style="width:36px;"></div>';
      el.innerHTML = `${sw}<div class="list-header">
        <div class="list-header-top">
          <div><div class="header-title">Einkaufsliste</div><div class="header-sub">${this._e(sub)}</div></div>
          ${clearBtn}
        </div>
      </div>`;
      return;
    }

    if (s.view === 'list') {
      const CATS = [{id:'',name:'Alle'},{id:'privat',name:'Privat'},{id:'arbeit',name:'Arbeit'},{id:'einkauf',name:'Einkauf'}];
      const chips = CATS.map(cat => {
        const col = cat.id ? this._catColor(cat.id) : this.accent, sel = s.catFilter === cat.id;
        return `<div class="chip" data-action="set-filter" data-filter="${cat.id}" style="background:${sel?col:col+'22'};color:${sel?'#fff':col};">${this._e(cat.name)}</div>`;
      }).join('');
      el.innerHTML = `${sw}<div class="list-header">
        <div class="list-header-top">
          <div><div class="header-title">Aufgaben</div><div class="header-sub">${this._e(this._longDate(today))}</div></div>
          <div class="icon-btn" data-action="export-ics" title="Als .ics exportieren">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none"><path d="M12 3v11M7 9l5 5 5-5" stroke="#8E8E93" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 18h14" stroke="#8E8E93" stroke-width="2" stroke-linecap="round"/></svg>
          </div>
        </div>
        <div class="chips-row">${chips}</div>
      </div>`;
    } else {
      const label = s.calView === 'month' ? (this.ML[s.viewMonth] + ' ' + s.viewYear) : this._weekRangeLabel(s.selectedDate);
      const mBg = s.calView === 'month' ? this.accent : 'transparent', mC = s.calView === 'month' ? '#fff' : '#8E8E93';
      const wBg = s.calView === 'week'  ? this.accent : 'transparent', wC = s.calView === 'week'  ? '#fff' : '#8E8E93';
      el.innerHTML = `${sw}<div class="cal-header"><div class="cal-header-row">
        <div class="cal-header-label">${this._e(label)}</div>
        <div class="cal-header-controls">
          <div class="seg-control">
            <div class="seg-btn" data-action="set-month-view" style="background:${mBg};color:${mC};">Monat</div>
            <div class="seg-btn" data-action="set-week-view"  style="background:${wBg};color:${wC};">Woche</div>
          </div>
          <div class="icon-btn" data-action="prev-cal" style="width:32px;height:32px;">
            <svg width="8" height="13" viewBox="0 0 8 14" fill="none"><path d="M7 1L1 7l6 6" stroke="#8E8E93" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
          <div class="icon-btn" data-action="next-cal" style="width:32px;height:32px;">
            <svg width="8" height="13" viewBox="0 0 8 14" fill="none"><path d="M1 1l6 6-6 6" stroke="#8E8E93" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
        </div>
      </div></div>`;
    }
  }

  // ── CONTENT ────────────────────────────────────────────────────────────────
  _renderContent() {
    const el = document.getElementById('content-area');
    if (!el) return;
    if (this.state.mainView === 'shopping') {
      el.innerHTML = this._shoppingHTML();
    } else {
      el.innerHTML = this.state.view === 'list' ? this._listHTML() : this._calHTML();
    }
  }

  // ── SHOPPING VIEW ──────────────────────────────────────────────────────────
  _shoppingHTML() {
    const shop = this.state.shopping;
    const allItems = shop.categories.flatMap(c => c.items);
    const total = allItems.length, done = allItems.filter(i => i.done).length;

    let banner = '';
    if (total > 0) {
      const pct = Math.round((done / total) * 100);
      const allDone = done === total;
      banner = `<div class="shop-progress-banner">
        <div>
          <div class="shop-progress-text">${allDone ? 'Alles besorgt!' : (total - done) + ' Artikel noch offen'}</div>
          <div class="shop-progress-sub">${done} von ${total} erledigt</div>
        </div>
        <div class="shop-progress-bar-wrap">
          <div class="shop-progress-bar" style="width:${pct}%;background:${allDone?'#34C759':this.accent};"></div>
        </div>
      </div>`;
    }

    let catsHTML = '';
    for (const cat of shop.categories) {
      const catTotal = cat.items.length;
      const catDone  = cat.items.filter(i => i.done).length;
      const meta     = catTotal === 0 ? 'Leer' : catDone + '/' + catTotal + ' erledigt';

      const itemsHTML = cat.items.map(item => `<div class="shop-item" data-action="toggle-shop-item" data-cat="${cat.id}" data-item-id="${item.id}">
        <div class="shop-item-check${item.done ? ' done' : ''}"
          style="${item.done
            ? 'background:' + cat.color + ';border-color:' + cat.color + ';'
            : 'border-color:' + cat.color + ';'}">
          ${item.done ? `<svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M1.5 5.5l2.5 3 5-6" stroke="#fff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>` : ''}
        </div>
        <div class="shop-item-name${item.done ? ' done' : ''}">${this._e(item.name)}</div>
        <div class="shop-item-del" data-action="del-shop-item" data-cat="${cat.id}" data-item-id="${item.id}">×</div>
      </div>`).join('');

      const itemsBlock = catTotal > 0
        ? `<div class="shop-items-card">${itemsHTML}</div>`
        : `<div class="shop-cat-empty" data-action="open-shop-add" data-cat="${cat.id}">Tippe <b style="color:${cat.color}">+</b> um etwas hinzuzufügen</div>`;

      catsHTML += `<div class="shop-cat-section">
        <div class="shop-cat-header">
          <div class="shop-cat-info">
            <div class="shop-cat-icon" style="background:${cat.color}22;color:${cat.color};">${this._catEmoji(cat.id)}</div>
            <div>
              <div class="shop-cat-name">${this._e(cat.name)}</div>
              <div class="shop-cat-meta">${this._e(meta)}</div>
            </div>
          </div>
          <div class="shop-cat-add" data-action="open-shop-add" data-cat="${cat.id}" style="background:${cat.color}18;">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M8 3v10M3 8h10" stroke="${cat.color}" stroke-width="2.3" stroke-linecap="round"/>
            </svg>
          </div>
        </div>
        ${itemsBlock}
      </div>`;
    }

    return `<div class="shop-view">${banner}${catsHTML}</div>`;
  }

  // ── TASK LIST ──────────────────────────────────────────────────────────────
  _taskRowHTML(t, showDate) {
    const subs = t.subtasks || [], subsDone = subs.filter(x => x.done).length;
    const parts = [];
    if (showDate) parts.push(this._shortDate(t.date));
    parts.push(t.time);
    if (t.duration) parts.push(t.duration + ' Min.');
    if (subs.length) parts.push(subsDone + '/' + subs.length + ' ✓');
    const meta = parts.join('  ·  ');
    const catColor = this._catColor(t.category);
    const remChips = (t.reminders || []).map(o => `<span class="rem-chip">${this._e(this._remShort(o))}</span>`).join('');
    const catDot = t.category ? `<div class="cat-dot" style="background:${catColor};"></div>` : '';
    const checkEl = t.done
      ? `<div class="check-done" data-action="toggle-done" data-id="${t.id}" style="background:${this.accent};"><svg width="13" height="13" viewBox="0 0 13 13"><path d="M2 7l3 3 6-7" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`
      : `<div class="check-empty" data-action="toggle-done" data-id="${t.id}"></div>`;
    const titleStyle = t.done ? 'color:#C7C7CC;text-decoration:line-through;' : 'color:#1C1C1E;';
    return `<div class="task-row" data-action="open-task" data-id="${t.id}">
      ${checkEl}${catDot}
      <div class="task-body">
        <div class="task-title" style="${titleStyle}">${this._e(t.title)}</div>
        <div class="task-meta-row"><span class="task-meta">${this._e(meta)}</span>${remChips}</div>
      </div>
    </div>`;
  }

  _listHTML() {
    const s = this.state, today = this._isoOf(new Date());
    const byDate = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
    const filtered = s.catFilter ? s.tasks.filter(t => t.category === s.catFilter) : s.tasks;
    const upcoming = filtered.filter(t => !t.done && t.date >= today).sort(byDate);
    const nextT = upcoming[0] || null;
    const due = filtered.filter(t => !t.done && this._hasActiveReminder(t, today)).sort(byDate);
    const defs = [
      { label:'Überfällig',   test:t=>!t.done&&t.date<today,                                               showDate:true,  isDone:false },
      { label:'Heute',        test:t=>!t.done&&t.date===today,                                             showDate:false, isDone:false },
      { label:'Morgen',       test:t=>!t.done&&t.date===this._addDays(today,1),                           showDate:false, isDone:false },
      { label:'Diese Woche',  test:t=>!t.done&&t.date>this._addDays(today,1)&&t.date<=this._addDays(today,7), showDate:true, isDone:false },
      { label:'Später',       test:t=>!t.done&&t.date>this._addDays(today,7),                             showDate:true,  isDone:false },
      { label:'Erledigt',     test:t=>t.done,                                                               showDate:true,  isDone:true },
    ];
    const used = new Set();
    const groups = [];
    for (const g of defs) {
      const items = filtered.filter(t => !used.has(t.id) && g.test(t)).sort(byDate);
      items.forEach(t => used.add(t.id));
      if (items.length) groups.push({ ...g, items });
    }
    const hasNotifRem = s.tasks.some(t => !t.done && (t.reminders || []).length > 0);
    let html = '';

    if (hasNotifRem && s.notifPermission === 'default') {
      html += `<div class="notif-banner"><div class="notif-text">🔔 Erinnerungen als Benachrichtigung aktivieren</div><div class="link-btn" data-action="request-notif">Erlauben</div></div>`;
    }
    if (nextT) {
      const meta = [this._shortDate(nextT.date), nextT.time, nextT.duration ? nextT.duration + ' Min.' : null].filter(Boolean).join('  ·  ');
      html += `<div class="next-card" data-action="open-task" data-id="${nextT.id}">
        <div class="next-card-bar" style="background:${this._catColor(nextT.category)};"></div>
        <div class="next-card-body"><div class="next-card-label">Als Nächstes</div><div class="next-card-title">${this._e(nextT.title)}</div><div class="next-card-meta">${this._e(meta)}</div></div>
        <div class="next-card-arrow"><svg width="8" height="13" viewBox="0 0 8 14" fill="none"><path d="M1 1l6 6-6 6" stroke="#C7C7CC" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      </div>`;
    }
    if (due.length) {
      const rows = due.map(t => `<div class="due-row"><span class="due-title">${this._e(t.title)}</span><span class="due-when" style="color:${this.accent};">${this._e(this._dueText(t.date, today))}</span></div>`).join('');
      html += `<div class="due-card"><div class="due-header"><svg width="15" height="16" viewBox="0 0 15 16" style="flex-shrink:0;color:${this.accent};"><path d="M7.5 1.2a1 1 0 011 1v.5a4.3 4.3 0 013.3 4.2v2.4l1 1.4a.7.7 0 01-.6 1.1H1.3a.7.7 0 01-.6-1.1l1-1.4V6.9A4.3 4.3 0 015 2.7v-.5a1 1 0 011-1z" fill="currentColor"/><path d="M5.6 13.4a2 2 0 003.8 0" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round"/></svg><span class="due-header-label">Anstehende Erinnerungen</span></div>${rows}</div>`;
    }
    if (!groups.length) {
      html += `<div class="empty-state"><div class="empty-icon">✓</div><div class="empty-title">Alles erledigt</div><div class="empty-sub">Tippe auf + oder das Mikrofon.</div></div>`;
    } else {
      for (const g of groups) {
        const rows = g.items.map(t => this._taskRowHTML(t, g.showDate)).join('');
        const doneBtn = g.isDone ? `<div class="clear-done-btn" data-action="clear-done">Erledigte löschen</div>` : '';
        html += `<div class="group"><div class="group-header"><span class="group-label">${this._e(g.label)}</span><span class="group-count">${g.items.length}</span></div><div class="tasks-card">${rows}</div>${doneBtn}</div>`;
      }
    }
    return `<div class="list-content">${html}</div>`;
  }

  _calHTML() {
    const s = this.state, today = this._isoOf(new Date());
    const counts = {};
    s.tasks.forEach(t => { counts[t.date] = (counts[t.date] || 0) + 1; });
    const byDate = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
    const selTasks = s.tasks.filter(t => t.date === s.selectedDate).sort(byDate);
    let gridHTML = '';

    if (s.calView === 'month') {
      const wdays = ['Mo','Di','Mi','Do','Fr','Sa','So'].map(d => `<div class="wday">${d}</div>`).join('');
      const first = new Date(s.viewYear, s.viewMonth, 1);
      let cursor = new Date(s.viewYear, s.viewMonth, 1 - (first.getDay() + 6) % 7);
      let weeksHTML = '';
      for (let w = 0; w < 6; w++) {
        let daysHTML = '';
        for (let i = 0; i < 7; i++) {
          const iso = this._isoOf(cursor), inMonth = cursor.getMonth() === s.viewMonth;
          const isToday = iso === today, isSel = iso === s.selectedDate, n = counts[iso] || 0;
          let numStyle = isSel ? `background:${this.accent};color:#fff;font-weight:700;` : isToday ? `color:${this.accent};font-weight:700;` : inMonth ? '' : 'color:#C7C7CC;';
          const dotHTML = n > 0 ? (n > 3 ? `<div class="dot-badge" style="background:${isSel?'rgba(255,255,255,0.9)':this.accent};color:${isSel?this.accent:'#fff'};">${n}</div>` : `<div class="dot-small" style="background:${isSel?'#fff':this.accent};"></div>`) : '';
          daysHTML += `<div class="cal-day" data-action="select-date" data-date="${iso}"><div class="cal-day-num" style="${numStyle}">${cursor.getDate()}</div>${dotHTML}</div>`;
          cursor.setDate(cursor.getDate() + 1);
        }
        weeksHTML += `<div class="cal-week">${daysHTML}</div>`;
      }
      gridHTML = `<div class="cal-grid-card"><div class="weekdays-row">${wdays}</div>${weeksHTML}</div>`;
    } else {
      const selD = this._parseISO(s.selectedDate), selDow = (selD.getDay() + 6) % 7;
      const weekStart = new Date(selD); weekStart.setDate(selD.getDate() - selDow);
      let daysHTML = '';
      for (let i = 0; i < 7; i++) {
        const d = new Date(weekStart); d.setDate(weekStart.getDate() + i);
        const iso = this._isoOf(d), isToday = iso === today, isSel = iso === s.selectedDate, n = counts[iso] || 0;
        const numStyle = isSel ? `background:${this.accent};color:#fff;font-weight:700;` : isToday ? `color:${this.accent};font-weight:700;` : '';
        const dotHTML = n > 0 ? (n > 3 ? `<div class="dot-badge" style="background:${isSel?'rgba(255,255,255,0.9)':this.accent};color:${isSel?this.accent:'#fff'};">${n}</div>` : `<div class="dot-small" style="background:${isSel?'#fff':this.accent};"></div>`) : '';
        daysHTML += `<div class="week-day" data-action="select-date" data-date="${iso}"><div class="week-day-label">${this.WD[d.getDay()]}</div><div class="cal-day-num week-day-num" style="${numStyle}">${d.getDate()}</div>${dotHTML}</div>`;
      }
      gridHTML = `<div class="cal-grid-card"><div class="week-strip">${daysHTML}</div></div>`;
    }

    const taskList = selTasks.length
      ? `<div class="tasks-card">${selTasks.map(t => this._taskRowHTML(t, false)).join('')}</div>`
      : `<div class="no-sel-tasks">Keine Aufgaben an diesem Tag.</div>`;
    return `<div class="cal-content">${gridHTML}<div class="sel-date-label">${this._e(this._longDate(s.selectedDate))}</div>${taskList}</div>`;
  }

  // ── BOTTOM SHEET ───────────────────────────────────────────────────────────
  _renderSheet() {
    const s = this.state, el = document.getElementById('sheet');
    if (!el) return;
    el.style.transform = s.sheetOpen ? 'translateY(0)' : 'translateY(115%)';
    if (!s.sheetOpen) return;

    // Shopping-Modus: eigenes Sheet
    if (s.mainView === 'shopping') {
      this._renderShoppingSheet();
      return;
    }

    // ── Task Sheet (original) ────────────────────────────────────────────────
    const canSave = s.draftTitle.trim().length > 0 && !!s.draftDate;
    const saveColor = canSave ? this.accent : '#C7C7CC';
    const CATS = [{id:'',name:'Keine'},{id:'privat',name:'Privat'},{id:'arbeit',name:'Arbeit'},{id:'einkauf',name:'Einkauf'}];
    const catChips = CATS.map(cat => { const col = cat.id ? this._catColor(cat.id) : '#AEAEB2', sel = s.draftCat === cat.id; return `<div class="chip cat-chip" data-action="set-draft-cat" data-cat="${cat.id}" style="background:${sel?col:col+'22'};color:${sel?'#fff':col};">${this._e(cat.name)}</div>`; }).join('');
    const remOptions = [1,2,3,7].map(o => { const sel = s.draftReminders.includes(o); return `<div class="rem-option" data-action="toggle-reminder" data-offset="${o}" style="border-color:${sel?this.accent:'#E2E2E7'};background:${sel?this.accent:'#fff'};color:${sel?'#fff':'#1C1C1E'};">${this._e(this._remLabel(o))}</div>`; }).join('');
    const subRows = (s.draftSubtasks || []).map(st => { const done = st.done; return `<div class="subtask-row"><div class="subtask-check" data-action="toggle-subtask" data-id="${st.id}" style="${done?'background:'+this.accent+';border-color:'+this.accent+';':''}">${done?'<svg width="11" height="11" viewBox="0 0 11 11"><path d="M1.5 6l2.5 2.5 5.5-6" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>':''}</div><span class="subtask-title">${this._e(st.title)}</span><div class="subtask-del" data-action="del-subtask" data-id="${st.id}">×</div></div>`; }).join('');
    const addSubBtn = s.draftNewSub.trim() ? `<div class="add-sub-btn" data-action="add-draft-sub" style="color:${this.accent};">+</div>` : '';
    const voiceBanner = s.draftFromVoice ? `<div class="voice-banner"><div class="voice-banner-label"><svg width="13" height="14" viewBox="0 0 24 24" style="color:${this.accent};"><rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0014 0M12 18v3M8 21h8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>Aus Sprache erkannt</div><div class="voice-text">„${this._e(s.draftFromVoice)}"</div><div class="parse-summary" style="color:${this.accent};">${this._e(s.parseSummary||'')}</div></div>` : '';
    const deleteBtn = s.editingId != null ? `<div class="delete-btn" data-action="delete-task">Aufgabe löschen</div>` : '';

    const prevFocus = document.activeElement ? document.activeElement.id : null;
    el.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="sheet-topbar">
        <div class="sheet-cancel" data-action="close-sheet">Abbrechen</div>
        <div class="sheet-title">${s.editingId != null ? 'Bearbeiten' : 'Neue Aufgabe'}</div>
        <div class="sheet-save" data-action="save-task" style="color:${saveColor};">Sichern</div>
      </div>
      <div class="sheet-body">
        ${voiceBanner}
        <div class="sheet-field"><input id="draft-title" type="text" placeholder="Was steht an?" value="${this._e(s.draftTitle)}" autocomplete="off" autocorrect="on" autocapitalize="sentences"></div>
        <div class="chips-row sheet-cats">${catChips}</div>
        <div class="sheet-section">
          <div class="sheet-row sheet-border"><span class="sheet-row-label">Datum</span><input id="draft-date" type="date" value="${s.draftDate}"></div>
          <div class="sheet-row sheet-border"><span class="sheet-row-label">Uhrzeit</span><input id="draft-time" type="time" value="${s.draftTime}"></div>
          <div class="sheet-row"><span class="sheet-row-label">Dauer</span><div class="duration-row"><input id="draft-duration" type="number" placeholder="–" value="${this._e(s.draftDuration)}" min="1" max="480"><span class="duration-unit">Min.</span></div></div>
        </div>
        <div class="section-label">Erinnern</div>
        <div class="rem-options">${remOptions}</div>
        <div class="sheet-field notes-field"><textarea id="draft-notes" placeholder="Notizen …" rows="3">${this._e(s.draftNotes)}</textarea></div>
        <div class="subtasks-section"><div class="subtasks-header">Unteraufgaben</div>${subRows}<div class="add-sub-row"><div class="subtask-add-icon"></div><input id="draft-new-sub" type="text" placeholder="Unteraufgabe hinzufügen" value="${this._e(s.draftNewSub)}"></div>${addSubBtn ? '<div style="padding:0 16px 8px;text-align:right;">' + addSubBtn + '</div>' : ''}</div>
        ${deleteBtn}
      </div>`;

    const wire = (id, key) => { const input = document.getElementById(id); if (input) { input.addEventListener('input', e => { this.state[key] = e.target.value; if (id === 'draft-title') this._updateSaveColor(); }); input.addEventListener('change', e => { this.state[key] = e.target.value; }); } };
    wire('draft-title','draftTitle'); wire('draft-date','draftDate'); wire('draft-time','draftTime');
    wire('draft-duration','draftDuration'); wire('draft-notes','draftNotes');
    const newSubInput = document.getElementById('draft-new-sub');
    if (newSubInput) {
      newSubInput.addEventListener('input', e => { this.state.draftNewSub = e.target.value; this._updateAddSubBtn(); });
      newSubInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.addDraftSub(); } });
    }
    if (prevFocus) { const el2 = document.getElementById(prevFocus); if (el2) { el2.focus(); if (el2.setSelectionRange) try { el2.setSelectionRange(el2.value.length, el2.value.length); } catch(e) {} } }
  }

  // ── SHOPPING SHEET ─────────────────────────────────────────────────────────
  _renderShoppingSheet() {
    const s = this.state, el = document.getElementById('sheet');
    if (!el) return;

    const canSave = (s.shoppingDraftName || '').trim().length > 0;
    const catChips = s.shopping.categories.map(cat => {
      const sel = s.shoppingDraftCat === cat.id;
      return `<div class="chip shop-cat-chip" data-action="set-shop-draft-cat" data-cat="${cat.id}"
        style="background:${sel ? cat.color : cat.color + '22'};color:${sel ? '#fff' : cat.color};">
        ${this._e(cat.name)}
      </div>`;
    }).join('');

    el.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="sheet-topbar">
        <div class="sheet-cancel" data-action="close-sheet">Abbrechen</div>
        <div class="sheet-title">Eintrag hinzufügen</div>
        <div class="sheet-save" id="shop-save-btn" data-action="save-shop-item"
          style="color:${canSave ? this.accent : '#C7C7CC'};">Sichern</div>
      </div>
      <div class="sheet-body">
        <div class="sheet-field">
          <input id="shop-draft-name" type="text" placeholder="Was brauchst du?"
            value="${this._e(s.shoppingDraftName)}" autocomplete="off" autocapitalize="sentences">
        </div>
        <div class="section-label">Kategorie</div>
        <div class="chips-row" style="flex-wrap:wrap;gap:8px;padding-bottom:16px;">${catChips}</div>
      </div>`;

    const nameInput = document.getElementById('shop-draft-name');
    if (nameInput) {
      setTimeout(() => { try { nameInput.focus(); } catch(e) {} }, 80);
      nameInput.addEventListener('input', e => {
        this.state.shoppingDraftName = e.target.value;
        const btn = document.getElementById('shop-save-btn');
        if (btn) btn.style.color = e.target.value.trim() ? this.accent : '#C7C7CC';
      });
      nameInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); this.saveShoppingItem(); }
      });
    }
  }

  _updateSaveColor() {
    const btn = document.querySelector('.sheet-save');
    if (btn) btn.style.color = this.state.draftTitle.trim() ? this.accent : '#C7C7CC';
  }
  _updateAddSubBtn() {
    const wrap = document.querySelector('.subtasks-section .add-sub-row ~ div');
    if (!wrap) return;
    const show = (this.state.draftNewSub || '').trim();
    wrap.innerHTML = show ? `<div class="add-sub-btn" data-action="add-draft-sub" style="color:${this.accent};">+</div>` : '';
  }

  // ── DICTATION OVERLAY ──────────────────────────────────────────────────────
  _renderDict() {
    const s = this.state, el = document.getElementById('dict-overlay');
    if (!el) return;
    el.style.opacity = s.dictOpen ? '1' : '0';
    el.style.pointerEvents = s.dictOpen ? 'auto' : 'none';
    const pulseAnim = s.listening ? 'micpulse 1.4s ease-out infinite' : 'none';
    const micShadow = s.listening ? ('0 0 0 8px ' + this.accent + '33') : 'none';
    const status = s.listening ? 'Ich höre zu … tippe zum Stoppen' : (s.micError ? 'Tippe das Mikrofon – oder gib den Satz unten ein' : 'Tippe auf das Mikrofon und sprich');
    const transcript = (s.transcript || '').trim();
    const canApply = transcript || (s.manualText || '').trim();
    el.innerHTML = `
      <div class="dict-topbar"><div class="dict-cancel" data-action="close-dictation">Abbrechen</div><div class="dict-title">Diktieren</div><div style="width:80px;"></div></div>
      <div class="dict-body">
        <div class="mic-btn-wrap" data-action="toggle-listen">
          <div class="mic-pulse" style="background:${s.listening?this.accent+'55':'transparent'};animation:${pulseAnim};"></div>
          <div class="mic-circle" style="background:${this.accent};box-shadow:${micShadow};">
            <svg width="36" height="36" viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3" fill="#fff"/><path d="M5 11a7 7 0 0014 0M12 18v3M8 21h8" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
        </div>
        <div class="dict-status">${this._e(status)}</div>
        <div class="transcript-box">${transcript ? `<div class="transcript-text">${this._e(transcript)}</div>` : `<div class="transcript-hint">z. B. „Zahnarzt am Dienstag um 10:30 für 45 Min., erinnere mich 2 Tage vorher"</div>`}</div>
        ${s.micError ? `<div class="mic-error">${this._e(s.micError)}</div>` : ''}
        <div class="manual-input-wrap"><input id="dict-manual" type="text" placeholder="… oder Satz hier eintippen" value="${this._e(s.manualText)}"></div>
      </div>
      <div class="dict-footer"><div class="apply-btn" data-action="apply-voice" style="background:${canApply?this.accent:'rgba(255,255,255,0.22)'};">Übernehmen</div></div>`;

    const manualInput = document.getElementById('dict-manual');
    if (manualInput) manualInput.addEventListener('input', e => { this.state.manualText = e.target.value; });
  }

  // ── EVENTS ─────────────────────────────────────────────────────────────────
  _attachEvents() {
    document.addEventListener('click', e => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const action = el.dataset.action;
      const id = el.dataset.id ? parseInt(el.dataset.id, 10) : null;

      switch (action) {
        // ── Navigation ──────────────────────────────────────────────────────
        case 'show-list':    this.setState({ view: 'list' }); break;
        case 'show-cal':     this.setState({ view: 'calendar' }); break;
        case 'set-main-tasks':
          this.setState({ mainView: 'tasks' }); break;
        case 'set-main-shop':
          this.setState({ mainView: 'shopping' });
          { const c = document.getElementById('content-area'); if (c) c.scrollTop = 0; }
          break;

        // ── Task Sheet ───────────────────────────────────────────────────────
        case 'open-sheet':
          if (this.state.mainView === 'shopping') {
            this.setState({ sheetOpen: true, shoppingDraftName: '', shoppingDraftCat: 'lebensmittel' });
          } else {
            this.openSheet();
          }
          break;
        case 'close-sheet':  this.closeSheet(); break;
        case 'save-task':    this.saveTask(); break;
        case 'delete-task':  this.deleteTask(); break;
        case 'clear-done':   this.clearDone(); break;
        case 'export-ics':   this.exportICS(); break;
        case 'request-notif': this.requestNotifPermission(); break;
        case 'toggle-done':
          e.stopPropagation();
          if (id != null) this.toggleDone(id);
          break;
        case 'open-task': {
          const task = this.state.tasks.find(t => t.id === id);
          if (task) this.openEdit(task);
          break;
        }
        case 'set-filter':    this.setState({ catFilter: el.dataset.filter || '' }); break;
        case 'set-draft-cat': this.setState({ draftCat: el.dataset.cat || '' }); break;
        case 'toggle-reminder': this.toggleReminder(parseInt(el.dataset.offset, 10)); break;
        case 'add-draft-sub': this.addDraftSub(); break;
        case 'del-subtask': {
          const sid = parseInt(el.dataset.id, 10);
          this.setState({ draftSubtasks: this.state.draftSubtasks.filter(x => x.id !== sid) }); break;
        }
        case 'toggle-subtask': {
          const stid = parseInt(el.dataset.id, 10);
          this.setState({ draftSubtasks: this.state.draftSubtasks.map(x => x.id === stid ? {...x, done:!x.done} : x) }); break;
        }
        case 'select-date':      this.setState({ selectedDate: el.dataset.date }); break;
        case 'set-month-view':   this.setState({ calView: 'month' }); break;
        case 'set-week-view':    this.setState({ calView: 'week' }); break;
        case 'prev-cal':
          this.state.calView === 'month' ? this.shiftMonth(-1) : this.setState({ selectedDate: this._addDays(this.state.selectedDate, -7) }); break;
        case 'next-cal':
          this.state.calView === 'month' ? this.shiftMonth(1)  : this.setState({ selectedDate: this._addDays(this.state.selectedDate, 7) });  break;

        // ── Dictation ────────────────────────────────────────────────────────
        case 'start-dictation': this.startDictation(); break;
        case 'toggle-listen':   this.toggleListen(); break;
        case 'close-dictation': this.closeDictation(); break;
        case 'apply-voice':     this.applyVoice(); break;

        // ── Shopping ────────────────────────────────────────────────────────
        case 'open-shop-add':
          this.setState({ sheetOpen: true, shoppingDraftName: '', shoppingDraftCat: el.dataset.cat || 'lebensmittel' });
          break;
        case 'save-shop-item':
          this.saveShoppingItem(); break;
        case 'set-shop-draft-cat':
          this.setState({ shoppingDraftCat: el.dataset.cat || 'lebensmittel' }); break;
        case 'toggle-shop-item': {
          const catId = el.dataset.cat, itemId = parseInt(el.dataset.itemId, 10);
          this._toggleShoppingItem(catId, itemId); break;
        }
        case 'del-shop-item': {
          e.stopPropagation();
          const catId = el.dataset.cat, itemId = parseInt(el.dataset.itemId, 10);
          this._deleteShoppingItem(catId, itemId); break;
        }
        case 'clear-done-shop':
          this._clearDoneShoppingItems(); break;
      }
    });
  }
}

window.addEventListener('DOMContentLoaded', () => { window.app = new AufgabenApp(); });
