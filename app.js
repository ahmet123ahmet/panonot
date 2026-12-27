(() => {
  'use strict';

  // =========================================================
  // FIREBASE YAPILANDIRMASI
  // =========================================================
  const firebaseConfig = {
    apiKey: 'AIzaSyA01tr3SUIMsfFmPY6Th-KyYE1kk6ek19A',
    authDomain: 'panonot-af09c.firebaseapp.com',
    projectId: 'panonot-af09c',
    storageBucket: 'panonot-af09c.firebasestorage.app',
    messagingSenderId: '73549203116',
    appId: '1:73549203116:web:e09955697c2cdf27278109',
    measurementId: 'G-LJD8PDR3R',
  };

  let db = null;
  let unsubscribeNotes = null;

  try {
    if (typeof firebase !== 'undefined') {
      if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
      }
      db = firebase.firestore();
    }
  } catch (err) {
    console.error('Firebase başlatma hatası:', err);
  }

  const COLLECTIONS = {
    NOTES: 'panonot_notes',
    META: 'panonot_meta',
    CONFIG_DOC: 'config',
  };

  const STORAGE_KEYS = {
    AUTH: 'panonot_auth_v2',
    SESSION: 'panonot_session_v1',
    WALL: 'panonot_wall_v1',
  };

  const DEFAULT_AUTH = {
    username: 'ahmet',
    password: 'ahmet',
  };

  const CATEGORY_ICONS = {
    'İş': '💼',
    'Eğitim': '🎓',
    'Önemli': '🔥',
    'Proje': '📁',
    'Kişisel': '🏠',
    'Fikir': '💡',
  };

  const TURKISH_MONTHS = [
    'Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz',
    'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara',
  ];

  // Durum
  let notes = [];
  let currentFilter = 'all';
  let currentSort = 'custom';
  let searchQuery = '';
  let selectedPaper = 'cream';
  let selectedPin = 'red';
  let draggedNoteId = null;

  // DOM Referansları
  const authScreen = document.getElementById('auth-screen');
  const appShell = document.getElementById('app-shell');
  const loginForm = document.getElementById('login-form');
  const loginUsername = document.getElementById('login-username');
  const loginPassword = document.getElementById('login-password');
  const togglePasswordBtn = document.getElementById('toggle-password-btn');
  const loginError = document.getElementById('login-error');
  const authCard = document.querySelector('.auth-card');

  const welcomeUser = document.getElementById('welcome-user');
  const syncStatusEl = document.getElementById('sync-status');
  const statTotal = document.getElementById('stat-total');
  const statSoon = document.getElementById('stat-soon');
  const statOverdue = document.getElementById('stat-overdue');

  const notesBoard = document.getElementById('notes-board');
  const emptyState = document.getElementById('empty-state');
  const searchInput = document.getElementById('search-input');
  const sortSelect = document.getElementById('sort-select');
  const filterChips = document.querySelectorAll('.filter-chip');

  const newNoteBtn = document.getElementById('new-note-btn');
  const settingsBtn = document.getElementById('settings-btn');
  const logoutBtn = document.getElementById('logout-btn');

  // Not Modalı
  const noteModal = document.getElementById('note-modal');
  const noteModalTitle = document.getElementById('note-modal-title');
  const noteForm = document.getElementById('note-form');
  const noteIdInput = document.getElementById('note-id');
  const noteTitleInput = document.getElementById('note-title');
  const noteContentInput = document.getElementById('note-content');
  const noteDeadlineInput = document.getElementById('note-deadline');
  const noteCategoryInput = document.getElementById('note-category');
  const noteImportantInput = document.getElementById('note-important');
  const closeNoteModalBtn = document.getElementById('close-note-modal');
  const cancelNoteBtn = document.getElementById('cancel-note-btn');
  const saveNoteBtn = document.getElementById('save-note-btn');
  const paperSwatches = document.querySelectorAll('#paper-color-picker .color-swatch');
  const pinSwatches = document.querySelectorAll('#pin-color-picker .pin-swatch');

  // Ayarlar Modalı
  const settingsModal = document.getElementById('settings-modal');
  const settingsForm = document.getElementById('settings-form');
  const settingsUsername = document.getElementById('settings-username');
  const settingsPassword = document.getElementById('settings-password');
  const closeSettingsModalBtn = document.getElementById('close-settings-modal');
  const cancelSettingsBtn = document.getElementById('cancel-settings-btn');
  const wallThemeButtons = document.querySelectorAll('#wall-theme-picker .theme-option');
  const settingsFeedback = document.getElementById('settings-feedback');
  const exportBtn = document.getElementById('export-btn');
  const importInput = document.getElementById('import-input');

  // =========================================================
  // YARDIMCI FONKSİYONLAR
  // =========================================================
  function setSyncStatus(text, isError = false) {
    if (!syncStatusEl) return;
    syncStatusEl.textContent = text;
    syncStatusEl.classList.toggle('sync-error', isError);
  }

  function getLocalAuthCredentials() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.AUTH);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.username && parsed.password) {
          return parsed;
        }
      }
    } catch (_) {
      // Varsayılana dön
    }
    return { ...DEFAULT_AUTH };
  }

  async function fetchCloudConfig() {
    if (!db) return getLocalAuthCredentials();
    try {
      const docRef = db.collection(COLLECTIONS.META).doc(COLLECTIONS.CONFIG_DOC);
      const snap = await docRef.get();
      if (snap.exists) {
        const data = snap.data();
        if (data.wallTheme) {
          applyWallTheme(data.wallTheme, false);
        }
        if (data.username && data.password) {
          const creds = { username: data.username, password: data.password };
          localStorage.setItem(STORAGE_KEYS.AUTH, JSON.stringify(creds));
          return creds;
        }
      } else {
        // İlk kez buluta varsayılan ayarı yaz
        const initial = {
          ...getLocalAuthCredentials(),
          wallTheme: localStorage.getItem(STORAGE_KEYS.WALL) || 'cork',
        };
        await docRef.set(initial, { merge: true });
        return { username: initial.username, password: initial.password };
      }
    } catch (err) {
      console.warn('Bulut ayarları okunamadı, yerel ayar kullanılıyor:', err);
    }
    return getLocalAuthCredentials();
  }

  function toISODateOffset(daysOffset) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + daysOffset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getDaysRemaining(deadlineStr) {
    if (!deadlineStr) return null;
    const parts = deadlineStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;

    const target = new Date(parts[0], parts[1] - 1, parts[2]);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const diffMs = target.getTime() - today.getTime();
    return Math.round(diffMs / (1000 * 60 * 60 * 24));
  }

  function formatTurkishDate(deadlineStr) {
    if (!deadlineStr) return '';
    const parts = deadlineStr.split('-').map(Number);
    if (parts.length !== 3) return deadlineStr;
    const [year, month, day] = parts;
    return `${day} ${TURKISH_MONTHS[month - 1]} ${year}`;
  }

  function getDeadlineBadgeInfo(deadlineStr, isDone) {
    const diff = getDaysRemaining(deadlineStr);
    if (diff === null) return null;

    if (isDone) {
      return { text: 'Tamamlandı', cls: 'countdown-done', diff };
    }
    if (diff < 0) {
      return { text: `${Math.abs(diff)} gün geçti!`, cls: 'countdown-overdue', diff };
    }
    if (diff === 0) {
      return { text: 'Bugün son gün!', cls: 'countdown-today', diff };
    }
    if (diff <= 3) {
      return { text: `${diff} gün kaldı`, cls: 'countdown-soon', diff };
    }
    return { text: `${diff} gün kaldı`, cls: 'countdown-ok', diff };
  }

  function getRotationForId(id) {
    let hash = 0;
    for (let i = 0; i < id.length; i += 1) {
      hash = (hash * 31 + id.charCodeAt(i)) % 360;
    }
    const angles = [-1.8, -1.1, -0.5, 0.4, 1.0, 1.7];
    return angles[hash % angles.length];
  }

  function createSeedNotes() {
    return [
      {
        id: 'seed-1',
        title: 'Yıllık Bütçe ve Hedef Raporu',
        content: 'Finans ekibiyle son rakamları netleştirip yönetim sunumunu PDF olarak hazırla.',
        deadline: toISODateOffset(2),
        category: 'Önemli',
        paper: 'yellow',
        pin: 'red',
        important: true,
        done: false,
        order: 0,
        createdAt: Date.now() - 1000 * 60 * 60 * 5,
      },
      {
        id: 'seed-2',
        title: 'Müşteri Sözleşme Yenileme',
        content: 'Yeni dönem şartlarını hukuk birimine gönder ve onay imzasını al.',
        deadline: toISODateOffset(9),
        category: 'İş',
        paper: 'cream',
        pin: 'blue',
        important: false,
        done: false,
        order: 1,
        createdAt: Date.now() - 1000 * 60 * 60 * 12,
      },
      {
        id: 'seed-3',
        title: 'Sunucu Yedekleme Kontrolü',
        content: 'Haftalık otomatik yedeklerin eksiksiz alındığını ve geri yükleme testini doğrula.',
        deadline: toISODateOffset(-1),
        category: 'Proje',
        paper: 'rose',
        pin: 'gold',
        important: true,
        done: false,
        order: 2,
        createdAt: Date.now() - 1000 * 60 * 60 * 24,
      },
      {
        id: 'seed-4',
        title: 'Yeni Arayüz Tasarım Fikirleri',
        content: 'Kullanıcıların hızlı arama yapabilmesi için klavye kısayolları eklenebilir.',
        deadline: '',
        category: 'Fikir',
        paper: 'sage',
        pin: 'emerald',
        important: false,
        done: false,
        order: 3,
        createdAt: Date.now() - 1000 * 60 * 60 * 36,
      },
    ];
  }

  async function seedFirestoreIfEmpty() {
    if (!db) return;
    const metaRef = db.collection(COLLECTIONS.META).doc(COLLECTIONS.CONFIG_DOC);
    const metaSnap = await metaRef.get();
    if (metaSnap.exists && metaSnap.data().seeded) return;

    const batch = db.batch();
    const seeds = createSeedNotes();
    seeds.forEach((n) => {
      const ref = db.collection(COLLECTIONS.NOTES).doc(n.id);
      batch.set(ref, n);
    });
    batch.set(metaRef, { seeded: true }, { merge: true });
    await batch.commit();
  }

  function subscribeToNotes() {
    if (!db) {
      setSyncStatus('⚠️ Çevrimdışı', true);
      return;
    }

    if (unsubscribeNotes) {
      unsubscribeNotes();
    }

    setSyncStatus('☁️ Senkronize ediliyor...');

    unsubscribeNotes = db
      .collection(COLLECTIONS.NOTES)
      .onSnapshot(
        async (snapshot) => {
          if (snapshot.empty) {
            await seedFirestoreIfEmpty();
          }

          const list = [];
          snapshot.forEach((doc) => {
            list.push({ id: doc.id, ...doc.data() });
          });

          list.sort((a, b) => {
            const oa = typeof a.order === 'number' ? a.order : Number.MAX_SAFE_INTEGER;
            const ob = typeof b.order === 'number' ? b.order : Number.MAX_SAFE_INTEGER;
            if (oa !== ob) return oa - ob;
            return (b.createdAt || 0) - (a.createdAt || 0);
          });

          notes = list;
          setSyncStatus('☁️ Bulut Aktif');
          renderBoard();
        },
        (err) => {
          console.error('Firestore dinleme hatası:', err);
          setSyncStatus('⚠️ Bağlantı Hatası', true);
        }
      );
  }

  function applyWallTheme(theme, saveToCloud = true) {
    const valid = ['cork', 'linen', 'slate'].includes(theme) ? theme : 'cork';
    document.body.classList.remove('wall-cork', 'wall-linen', 'wall-slate');
    document.body.classList.add(`wall-${valid}`);
    localStorage.setItem(STORAGE_KEYS.WALL, valid);

    wallThemeButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.wall === valid);
    });

    if (saveToCloud && db) {
      db.collection(COLLECTIONS.META)
        .doc(COLLECTIONS.CONFIG_DOC)
        .set({ wallTheme: valid }, { merge: true })
        .catch(() => {});
    }
  }

  // =========================================================
  // KİMLİK DOĞRULAMA (GİRİŞ / ÇIKIŞ)
  // =========================================================
  function showApp(username) {
    welcomeUser.textContent = `Hoş geldin, ${username}`;
    authScreen.classList.add('hidden');
    appShell.classList.remove('hidden');
    subscribeToNotes();
  }

  function showAuth() {
    if (unsubscribeNotes) {
      unsubscribeNotes();
      unsubscribeNotes = null;
    }
    appShell.classList.add('hidden');
    authScreen.classList.remove('hidden');
    loginForm.reset();
    loginError.classList.add('hidden');
    loginUsername.focus();
  }

  async function checkSession() {
    const savedWall = localStorage.getItem(STORAGE_KEYS.WALL) || 'cork';
    applyWallTheme(savedWall, false);

    const creds = await fetchCloudConfig();
    const sessionUser = sessionStorage.getItem(STORAGE_KEYS.SESSION);
    if (sessionUser && sessionUser === creds.username) {
      showApp(sessionUser);
    } else {
      showAuth();
    }
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const enteredUser = loginUsername.value.trim();
    const enteredPass = loginPassword.value;
    const creds = await fetchCloudConfig();

    if (enteredUser === creds.username && enteredPass === creds.password) {
      loginError.classList.add('hidden');
      sessionStorage.setItem(STORAGE_KEYS.SESSION, creds.username);
      showApp(creds.username);
    } else {
      loginError.classList.remove('hidden');
      authCard.classList.remove('shake');
      void authCard.offsetWidth;
      authCard.classList.add('shake');
      loginPassword.value = '';
      loginPassword.focus();
    }
  });

  togglePasswordBtn.addEventListener('click', () => {
    const isPass = loginPassword.type === 'password';
    loginPassword.type = isPass ? 'text' : 'password';
    togglePasswordBtn.textContent = isPass ? '🙈' : '👁️';
  });

  logoutBtn.addEventListener('click', () => {
    sessionStorage.removeItem(STORAGE_KEYS.SESSION);
    showAuth();
  });

  // =========================================================
  // İSTATİSTİKLER & FİLTRELEME / SIRALAMA
  // =========================================================
  function updateStats() {
    const activeNotes = notes.filter((n) => !n.done);
    let soonCount = 0;
    let overdueCount = 0;

    activeNotes.forEach((n) => {
      const diff = getDaysRemaining(n.deadline);
      if (diff !== null) {
        if (diff < 0) overdueCount += 1;
        else if (diff <= 3) soonCount += 1;
      }
    });

    statTotal.textContent = String(notes.length);
    statSoon.textContent = String(soonCount);
    statOverdue.textContent = String(overdueCount);
  }

  function getFilteredAndSortedNotes() {
    const q = searchQuery.trim().toLowerCase();

    const filtered = notes.filter((note) => {
      if (q) {
        const haystack = `${note.title} ${note.content} ${note.category}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      const diff = getDaysRemaining(note.deadline);
      switch (currentFilter) {
        case 'Eğitim':
          return note.category === 'Eğitim';
        case 'important':
          return note.important && !note.done;
        case 'upcoming':
          return Boolean(note.deadline) && !note.done && diff !== null && diff >= 0;
        case 'overdue':
          return Boolean(note.deadline) && !note.done && diff !== null && diff < 0;
        case 'done':
          return note.done;
        default:
          return true;
      }
    });

    if (currentSort === 'deadline-asc') {
      filtered.sort((a, b) => {
        if (!a.deadline && !b.deadline) return 0;
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return a.deadline.localeCompare(b.deadline);
      });
    } else if (currentSort === 'newest') {
      filtered.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } else if (currentSort === 'important') {
      filtered.sort((a, b) => Number(b.important) - Number(a.important));
    }

    return filtered;
  }

  // =========================================================
  // PANO RENDER
  // =========================================================
  function createNoteElement(note) {
    const wrap = document.createElement('article');
    wrap.className = 'note-card-wrap';
    wrap.dataset.id = note.id;

    if (currentSort === 'custom') {
      wrap.setAttribute('draggable', 'true');
    }

    const pin = document.createElement('div');
    pin.className = `pushpin pushpin-${note.pin || 'red'} note-pin`;
    pin.setAttribute('aria-hidden', 'true');

    const paper = document.createElement('div');
    paper.className = `note-paper paper-${note.paper || 'cream'}`;
    if (note.important) paper.classList.add('is-important');
    if (note.done) paper.classList.add('is-done');
    paper.style.transform = `rotate(${getRotationForId(note.id)}deg)`;

    // Üst etiket satırı
    const metaTop = document.createElement('div');
    metaTop.className = 'note-meta-top';

    const catBadge = document.createElement('span');
    catBadge.className = 'note-category-badge';
    const icon = CATEGORY_ICONS[note.category] || '📝';
    catBadge.textContent = `${icon} ${note.category || 'Genel'}`;
    metaTop.appendChild(catBadge);

    if (note.important) {
      const impTag = document.createElement('span');
      impTag.className = 'note-important-tag';
      impTag.textContent = '⭐ Önemli';
      metaTop.appendChild(impTag);
    }

    // Başlık & İçerik
    const titleEl = document.createElement('h3');
    titleEl.className = 'note-title';
    titleEl.textContent = note.title;

    const bodyEl = document.createElement('p');
    bodyEl.className = 'note-body';
    bodyEl.textContent = note.content;

    paper.appendChild(metaTop);
    paper.appendChild(titleEl);
    paper.appendChild(bodyEl);

    // Bitiş Tarihi & Kaç Gün Kaldı Kutusu
    if (note.deadline) {
      const badge = getDeadlineBadgeInfo(note.deadline, note.done);
      const deadlineBox = document.createElement('div');
      deadlineBox.className = 'note-deadline-box';

      const dateSpan = document.createElement('span');
      dateSpan.className = 'deadline-date';
      dateSpan.textContent = `📅 ${formatTurkishDate(note.deadline)}`;

      const countdownSpan = document.createElement('span');
      countdownSpan.className = `countdown-badge ${badge.cls}`;
      countdownSpan.textContent = badge.text;

      deadlineBox.appendChild(dateSpan);
      deadlineBox.appendChild(countdownSpan);
      paper.appendChild(deadlineBox);
    }

    // Alt Bilgi & Aksiyonlar
    const footer = document.createElement('div');
    footer.className = 'note-footer';

    const createdLabel = document.createElement('span');
    const createdDate = new Date(note.createdAt || Date.now());
    createdLabel.textContent = createdDate.toLocaleDateString('tr-TR', {
      day: 'numeric',
      month: 'short',
    });

    const actions = document.createElement('div');
    actions.className = 'note-actions';

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'note-action-btn';
    doneBtn.title = note.done ? 'Tekrar Aktif Et' : 'Tamamlandı Olarak İşaretle';
    doneBtn.textContent = note.done ? '↩️' : '✅';
    doneBtn.addEventListener('click', () => toggleNoteDone(note.id));

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'note-action-btn';
    editBtn.title = 'Notu Düzenle';
    editBtn.textContent = '✏️';
    editBtn.addEventListener('click', () => openEditNoteModal(note.id));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'note-action-btn delete';
    deleteBtn.title = 'Notu Duvarından Kaldır';
    deleteBtn.textContent = '🗑️';
    deleteBtn.addEventListener('click', () => deleteNote(note.id));

    actions.appendChild(doneBtn);
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);

    footer.appendChild(createdLabel);
    footer.appendChild(actions);
    paper.appendChild(footer);

    wrap.appendChild(pin);
    wrap.appendChild(paper);

    // Sürükle-Bırak olayları
    if (currentSort === 'custom') {
      wrap.addEventListener('dragstart', handleDragStart);
      wrap.addEventListener('dragover', handleDragOver);
      wrap.addEventListener('dragleave', handleDragLeave);
      wrap.addEventListener('drop', handleDrop);
      wrap.addEventListener('dragend', handleDragEnd);
    }

    return wrap;
  }

  function renderBoard() {
    updateStats();
    const visibleNotes = getFilteredAndSortedNotes();
    notesBoard.innerHTML = '';

    if (visibleNotes.length === 0) {
      emptyState.classList.remove('hidden');
      return;
    }

    emptyState.classList.add('hidden');
    const fragment = document.createDocumentFragment();
    visibleNotes.forEach((note) => {
      fragment.appendChild(createNoteElement(note));
    });
    notesBoard.appendChild(fragment);
  }

  // =========================================================
  // SÜRÜKLE-BIRAK (DRAG & DROP)
  // =========================================================
  function handleDragStart(e) {
    draggedNoteId = this.dataset.id;
    this.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
  }

  function handleDragOver(e) {
    e.preventDefault();
    if (this.dataset.id !== draggedNoteId) {
      this.classList.add('drag-over');
    }
  }

  function handleDragLeave() {
    this.classList.remove('drag-over');
  }

  async function handleDrop(e) {
    e.preventDefault();
    this.classList.remove('drag-over');
    const targetId = this.dataset.id;
    if (!draggedNoteId || draggedNoteId === targetId) return;

    const fromIndex = notes.findIndex((n) => n.id === draggedNoteId);
    const toIndex = notes.findIndex((n) => n.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return;

    const [moved] = notes.splice(fromIndex, 1);
    notes.splice(toIndex, 0, moved);

    if (db) {
      const batch = db.batch();
      notes.forEach((n, idx) => {
        n.order = idx;
        batch.update(db.collection(COLLECTIONS.NOTES).doc(n.id), { order: idx });
      });
      await batch.commit().catch((err) => console.error('Sıralama kaydedilemedi:', err));
    }
    renderBoard();
  }

  function handleDragEnd() {
    draggedNoteId = null;
    document.querySelectorAll('.note-card-wrap').forEach((el) => {
      el.classList.remove('dragging', 'drag-over');
    });
  }

  // =========================================================
  // NOT İŞLEMLERİ (EKLE, DÜZENLE, SİL, TAMAMLA)
  // =========================================================
  function setPaperSelection(paper) {
    selectedPaper = paper;
    paperSwatches.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.paper === paper);
    });
  }

  function setPinSelection(pin) {
    selectedPin = pin;
    pinSwatches.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.pin === pin);
    });
  }

  function openNewNoteModal() {
    noteModalTitle.textContent = 'Yeni Not Sabitle';
    saveNoteBtn.textContent = 'Duvara Sabitle';
    noteForm.reset();
    noteIdInput.value = '';
    setPaperSelection('cream');
    setPinSelection('red');
    noteModal.classList.remove('hidden');
    noteTitleInput.focus();
  }

  function openEditNoteModal(id) {
    const note = notes.find((n) => n.id === id);
    if (!note) return;

    noteModalTitle.textContent = 'Notu Düzenle';
    saveNoteBtn.textContent = 'Değişiklikleri Kaydet';
    noteIdInput.value = note.id;
    noteTitleInput.value = note.title;
    noteContentInput.value = note.content;
    noteDeadlineInput.value = note.deadline || '';
    noteCategoryInput.value = note.category || 'İş';
    noteImportantInput.checked = Boolean(note.important);
    setPaperSelection(note.paper || 'cream');
    setPinSelection(note.pin || 'red');
    noteModal.classList.remove('hidden');
    noteTitleInput.focus();
  }

  function closeNoteModal() {
    noteModal.classList.add('hidden');
  }

  async function toggleNoteDone(id) {
    const note = notes.find((n) => n.id === id);
    if (!note || !db) return;
    await db
      .collection(COLLECTIONS.NOTES)
      .doc(id)
      .update({ done: !note.done })
      .catch((err) => console.error('Güncelleme hatası:', err));
  }

  async function deleteNote(id) {
    const note = notes.find((n) => n.id === id);
    if (!note) return;
    if (!window.confirm(`"${note.title}" notunu duvardan kaldırmak istediğinize emin misiniz?`)) {
      return;
    }
    if (db) {
      await db
        .collection(COLLECTIONS.NOTES)
        .doc(id)
        .delete()
        .catch((err) => console.error('Silme hatası:', err));
    }
  }

  noteForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = noteTitleInput.value.trim();
    const content = noteContentInput.value.trim();
    if (!title || !content || !db) return;

    const existingId = noteIdInput.value;
    if (existingId) {
      await db
        .collection(COLLECTIONS.NOTES)
        .doc(existingId)
        .update({
          title,
          content,
          deadline: noteDeadlineInput.value,
          category: noteCategoryInput.value,
          paper: selectedPaper,
          pin: selectedPin,
          important: noteImportantInput.checked,
        })
        .catch((err) => console.error('Not güncellenemedi:', err));
    } else {
      const id = `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const minOrder = notes.reduce(
        (min, n) => (typeof n.order === 'number' && n.order < min ? n.order : min),
        0
      );
      const newNote = {
        id,
        title,
        content,
        deadline: noteDeadlineInput.value,
        category: noteCategoryInput.value,
        paper: selectedPaper,
        pin: selectedPin,
        important: noteImportantInput.checked,
        done: false,
        order: minOrder - 1,
        createdAt: Date.now(),
      };
      await db
        .collection(COLLECTIONS.NOTES)
        .doc(id)
        .set(newNote)
        .catch((err) => console.error('Not eklenemedi:', err));
    }

    closeNoteModal();
  });

  paperSwatches.forEach((btn) => {
    btn.addEventListener('click', () => setPaperSelection(btn.dataset.paper));
  });

  pinSwatches.forEach((btn) => {
    btn.addEventListener('click', () => setPinSelection(btn.dataset.pin));
  });

  newNoteBtn.addEventListener('click', openNewNoteModal);
  closeNoteModalBtn.addEventListener('click', closeNoteModal);
  cancelNoteBtn.addEventListener('click', closeNoteModal);

  // =========================================================
  // FİLTRE, ARAMA VE SIRALAMA OLAYLARI
  // =========================================================
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderBoard();
  });

  sortSelect.addEventListener('change', (e) => {
    currentSort = e.target.value;
    renderBoard();
  });

  filterChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      filterChips.forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      currentFilter = chip.dataset.filter;
      renderBoard();
    });
  });

  // =========================================================
  // AYARLAR MODALI & YEDEKLEME
  // =========================================================
  async function openSettingsModal() {
    const creds = await fetchCloudConfig();
    settingsUsername.value = creds.username;
    settingsPassword.value = creds.password;
    settingsFeedback.classList.add('hidden');
    settingsModal.classList.remove('hidden');
  }

  function closeSettingsModal() {
    settingsModal.classList.add('hidden');
  }

  settingsBtn.addEventListener('click', openSettingsModal);
  closeSettingsModalBtn.addEventListener('click', closeSettingsModal);
  cancelSettingsBtn.addEventListener('click', closeSettingsModal);

  wallThemeButtons.forEach((btn) => {
    btn.addEventListener('click', () => applyWallTheme(btn.dataset.wall, true));
  });

  settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const newUser = settingsUsername.value.trim();
    const newPass = settingsPassword.value;
    if (!newUser || newPass.length < 4) return;

    const updated = { username: newUser, password: newPass };
    localStorage.setItem(STORAGE_KEYS.AUTH, JSON.stringify(updated));
    sessionStorage.setItem(STORAGE_KEYS.SESSION, newUser);
    welcomeUser.textContent = `Hoş geldin, ${newUser}`;

    if (db) {
      await db
        .collection(COLLECTIONS.META)
        .doc(COLLECTIONS.CONFIG_DOC)
        .set(updated, { merge: true })
        .catch((err) => console.error('Ayarlar buluta kaydedilemedi:', err));
    }

    settingsFeedback.classList.remove('hidden');
    setTimeout(() => {
      settingsFeedback.classList.add('hidden');
    }, 2200);
  });

  exportBtn.addEventListener('click', () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), notes }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `panonot-yedek-${toISODateOffset(0)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  importInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file || !db) return;

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const importedNotes = Array.isArray(parsed) ? parsed : parsed.notes;
        if (!Array.isArray(importedNotes)) {
          alert('Geçersiz yedek dosyası.');
          return;
        }
        const batch = db.batch();
        importedNotes.forEach((n, idx) => {
          const id = n.id || `note-${Date.now()}-${idx}`;
          batch.set(db.collection(COLLECTIONS.NOTES).doc(id), { ...n, id, order: idx });
        });
        await batch.commit();
        closeSettingsModal();
      } catch (_) {
        alert('Dosya okunamadı. Lütfen geçerli bir JSON yedeği seçin.');
      }
    };
    reader.readAsText(file);
    importInput.value = '';
  });

  // Modal dışına tıklayınca veya Escape ile kapatma
  [noteModal, settingsModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeNoteModal();
      closeSettingsModal();
    }
  });

  // Başlat
  checkSession();
})();
