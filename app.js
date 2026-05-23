// app.js — 할 일 관리 앱: Supabase 연동

// ---------- Supabase 클라이언트 ----------

const SUPABASE_URL = 'https://zzqppizzahdakmbsipjk.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp6cXBwaXp6YWhkYWttYnNpcGprIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk1MTI1NjksImV4cCI6MjA5NTA4ODU2OX0.1DrkHjWc7otkeEOnW_YLQCLhSZDI9EsgVDSlwgkcFRI';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ---------- 상수 & 상태 ----------

const LEGACY_STORAGE_KEY = 'todos';

const CATEGORY_LABELS = {
    work: '업무',
    personal: '개인',
    study: '공부',
};

const CATEGORY_KEYWORDS = {
    work: [
        '회의', '미팅', '보고서', '보고', '이메일', '메일', '발표', '프로젝트',
        '클라이언트', '고객', '업무', '출장', '결재', '기획', '마감', '회사',
        '팀', '거래처', '계약',
    ],
    study: [
        '공부', '강의', '수업', '시험', '과제', '숙제', '학습', '독서', '책',
        '영어', '수학', '국어', '인강', '복습', '예습', '학원', '자격증',
        '토익', '토플', '코딩', '논문',
    ],
    personal: [
        '운동', '헬스', '요가', '산책', '조깅', '쇼핑', '장보기', '약속', '친구',
        '가족', '영화', '여행', '식사', '점심', '저녁', '아침', '병원', '청소',
        '빨래', '은행', '미용실',
    ],
};

const AUTO_FALLBACK_CATEGORY = 'personal';

let currentFilter = 'all';
const VALID_FILTERS = new Set(['all', 'work', 'personal', 'study']);

// DOM 참조 — DOMContentLoaded에서 채워진다.
let todoListEl;
let todoInputEl;
let categorySelectEl;
let addButtonEl;
let progressBarFillEl;
let progressBarEl;
let progressTextEl;
let filterButtonEls;
let autoHintEl;

// ---------- 자동 카테고리 분류 ----------

function classifyByKeywords(text) {
    if (!text) return AUTO_FALLBACK_CATEGORY;
    const lower = text.toLowerCase();
    let best = AUTO_FALLBACK_CATEGORY;
    let bestScore = 0;
    for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
        let score = 0;
        for (const kw of keywords) {
            if (lower.includes(kw.toLowerCase())) score++;
        }
        if (score > bestScore) {
            bestScore = score;
            best = category;
        }
    }
    return best;
}

function resolveCategory(selectValue, text) {
    return selectValue === 'auto' ? classifyByKeywords(text) : selectValue;
}

// ---------- 데이터 계층 (Supabase) ----------

async function loadTodos() {
    const { data, error } = await db
        .from('todo')
        .select('*')
        .order('created_at', { ascending: true });
    if (error) {
        console.error('할 일을 불러오지 못했습니다.', error);
        return [];
    }
    return data;
}

async function addTodo(text, category) {
    const { data, error } = await db
        .from('todo')
        .insert({ text, category, completed: false })
        .select()
        .single();
    if (error) {
        console.error('할 일을 추가하지 못했습니다.', error);
        return null;
    }
    return data;
}

async function updateTodo(id, newText, newCategory) {
    const { data, error } = await db
        .from('todo')
        .update({ text: newText, category: newCategory })
        .eq('id', id)
        .select()
        .single();
    if (error) {
        console.error('할 일을 수정하지 못했습니다.', error);
        return null;
    }
    return data;
}

async function deleteTodo(id) {
    const { error } = await db
        .from('todo')
        .delete()
        .eq('id', id);
    if (error) {
        console.error('할 일을 삭제하지 못했습니다.', error);
    }
}

async function setTodoCompleted(id, completed) {
    const { error } = await db
        .from('todo')
        .update({ completed })
        .eq('id', id);
    if (error) {
        console.error('완료 상태를 변경하지 못했습니다.', error);
    }
}

// ---------- localStorage 마이그레이션 ----------

// 기존 localStorage 데이터가 있으면 Supabase로 옮기고 localStorage를 비운다.
async function migrateFromLocalStorage() {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return;
    let legacy;
    try {
        legacy = JSON.parse(raw);
        if (!Array.isArray(legacy) || legacy.length === 0) {
            localStorage.removeItem(LEGACY_STORAGE_KEY);
            return;
        }
    } catch {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
        return;
    }

    const rows = legacy.map((t) => ({
        text: t.text,
        category: t.category,
        completed: t.completed ?? false,
        created_at: t.createdAt ?? new Date().toISOString(),
    }));

    const { error } = await db.from('todo').insert(rows);
    if (error) {
        console.error('기존 데이터 마이그레이션에 실패했습니다.', error);
        return;
    }
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    console.log(`로컬 스토리지의 할 일 ${rows.length}개를 Supabase로 마이그레이션했습니다.`);
}

// ---------- 렌더링 ----------

async function renderTodos() {
    const all = await loadTodos();
    const visible = currentFilter === 'all'
        ? all
        : all.filter((t) => t.category === currentFilter);

    todoListEl.innerHTML = '';

    if (visible.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'empty-state';
        empty.textContent = all.length === 0
            ? '아직 할 일이 없어요. 위에서 추가해보세요!'
            : '이 카테고리에는 할 일이 없어요.';
        todoListEl.appendChild(empty);
    } else {
        const fragment = document.createDocumentFragment();
        for (const todo of visible) {
            fragment.appendChild(buildTodoItem(todo));
        }
        todoListEl.appendChild(fragment);
    }

    updateProgress(all);
}

function buildTodoItem(todo) {
    const li = document.createElement('li');
    li.className = 'todo-item';
    li.dataset.id = todo.id;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = todo.completed;
    checkbox.addEventListener('change', async () => {
        await setTodoCompleted(todo.id, checkbox.checked);
        await renderTodos();
    });

    const categoryEl = document.createElement('span');
    categoryEl.className = `category-label category-${todo.category}`;
    categoryEl.textContent = CATEGORY_LABELS[todo.category] ?? todo.category;

    const textEl = document.createElement('span');
    textEl.className = 'todo-text';
    if (todo.completed) textEl.classList.add('completed');
    textEl.textContent = todo.text;

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'edit-button';
    editBtn.textContent = '수정';
    editBtn.setAttribute('aria-label', `'${todo.text}' 수정`);
    editBtn.addEventListener('click', () => startEdit(li, todo));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'delete-button';
    deleteBtn.textContent = '삭제';
    deleteBtn.setAttribute('aria-label', `'${todo.text}' 삭제`);
    deleteBtn.addEventListener('click', async () => {
        await deleteTodo(todo.id);
        await renderTodos();
    });

    checkbox.setAttribute('aria-label', `'${todo.text}' 완료 여부`);

    li.append(checkbox, categoryEl, textEl, editBtn, deleteBtn);
    return li;
}

function updateProgress(all) {
    const total = all.length;
    let done = 0;
    for (const t of all) {
        if (t.completed) done++;
    }
    const percent = total === 0 ? 0 : Math.round((done / total) * 100);
    progressBarFillEl.style.width = percent + '%';
    progressTextEl.textContent = `${done} / ${total} 완료 (${percent}%)`;
    if (progressBarEl) {
        progressBarEl.setAttribute('aria-valuenow', String(percent));
        progressBarEl.setAttribute('aria-valuetext', `${done} / ${total} 완료 (${percent}%)`);
    }
}

async function setFilter(filter) {
    if (!VALID_FILTERS.has(filter)) return;
    currentFilter = filter;
    for (const btn of filterButtonEls) {
        const isActive = btn.dataset.filter === filter;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
    await renderTodos();
}

// ---------- 이벤트 핸들러 ----------

async function handleAdd() {
    const text = todoInputEl.value.trim();
    if (!text) return;
    const category = resolveCategory(categorySelectEl.value, text);
    await addTodo(text, category);
    todoInputEl.value = '';
    updateAutoHint();
    await renderTodos();
}

function updateAutoHint() {
    if (!autoHintEl) return;
    if (categorySelectEl.value !== 'auto') {
        autoHintEl.hidden = true;
        return;
    }
    const text = todoInputEl.value.trim();
    if (!text) {
        autoHintEl.hidden = true;
        return;
    }
    const category = classifyByKeywords(text);
    autoHintEl.hidden = false;
    autoHintEl.textContent = `자동 분류: ${CATEGORY_LABELS[category]}`;
}

function startEdit(li, todo) {
    li.innerHTML = '';
    li.classList.add('editing');

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'edit-input';
    input.value = todo.text;

    const select = document.createElement('select');
    select.className = 'edit-category';
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = '자동';
    select.appendChild(autoOpt);
    for (const [value, label] of Object.entries(CATEGORY_LABELS)) {
        const opt = document.createElement('option');
        opt.value = value;
        opt.textContent = label;
        if (value === todo.category) opt.selected = true;
        select.appendChild(opt);
    }

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.textContent = '저장';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = '취소';

    const commit = async () => {
        const newText = input.value.trim();
        if (!newText) return;
        const newCategory = resolveCategory(select.value, newText);
        await updateTodo(todo.id, newText, newCategory);
        await renderTodos();
    };

    const cancel = async () => renderTodos();

    saveBtn.addEventListener('click', commit);
    cancelBtn.addEventListener('click', cancel);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') commit();
        else if (e.key === 'Escape') cancel();
    });
    select.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') cancel();
    });

    li.append(input, select, saveBtn, cancelBtn);
    input.focus();
    input.select();
}

// ---------- 초기화 ----------

document.addEventListener('DOMContentLoaded', async () => {
    todoListEl = document.getElementById('todo-list');
    todoInputEl = document.getElementById('todo-input');
    categorySelectEl = document.getElementById('category-select');
    addButtonEl = document.getElementById('add-button');
    progressBarFillEl = document.getElementById('progress-bar-fill');
    progressBarEl = progressBarFillEl ? progressBarFillEl.parentElement : null;
    progressTextEl = document.getElementById('progress-text');
    filterButtonEls = document.querySelectorAll('.filter-button');
    autoHintEl = document.getElementById('auto-hint');

    addButtonEl.addEventListener('click', handleAdd);
    todoInputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleAdd();
    });
    todoInputEl.addEventListener('input', updateAutoHint);
    categorySelectEl.addEventListener('change', updateAutoHint);
    updateAutoHint();

    for (const btn of filterButtonEls) {
        btn.addEventListener('click', () => setFilter(btn.dataset.filter));
    }

    await migrateFromLocalStorage();
    await setFilter(currentFilter);
});
