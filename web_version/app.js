// app.js — 할 일 관리 앱(데스크탑 버전): 데이터 / 렌더링 / 이벤트 / 초기화

// ---------- 상수 & 상태 ----------

const STORAGE_KEY = "todos";

const CATEGORY_LABELS = {
    work: "업무",
    personal: "개인",
    study: "공부",
};

const FILTER_TITLES = {
    all: "전체 할 일",
    work: "업무",
    personal: "개인",
    study: "공부",
};

// 자동 분류용 키워드 — 텍스트에 포함된 키워드 수가 가장 많은 카테고리로 분류한다.
const CATEGORY_KEYWORDS = {
    work: [
        "회의", "미팅", "보고서", "보고", "이메일", "메일", "발표", "프로젝트",
        "클라이언트", "고객", "업무", "출장", "결재", "기획", "마감", "회사",
        "팀", "거래처", "계약",
    ],
    study: [
        "공부", "강의", "수업", "시험", "과제", "숙제", "학습", "독서", "책",
        "영어", "수학", "국어", "인강", "복습", "예습", "학원", "자격증",
        "토익", "토플", "코딩", "논문",
    ],
    personal: [
        "운동", "헬스", "요가", "산책", "조깅", "쇼핑", "장보기", "약속", "친구",
        "가족", "영화", "여행", "식사", "점심", "저녁", "아침", "병원", "청소",
        "빨래", "은행", "미용실",
    ],
};

const AUTO_FALLBACK_CATEGORY = "personal";

let currentFilter = "all";

// 허용된 필터 값 — setFilter()에서 유효성 검사에 사용한다.
const VALID_FILTERS = new Set(["all", "work", "personal", "study"]);

// 모듈 레벨 인메모리 캐시 — localStorage 왕복과 JSON.parse 비용을 줄인다.
// loadTodos()는 캐시가 있으면 캐시를 반환하고, saveTodos()는 캐시와 localStorage를 함께 갱신한다.
let cachedTodos = null;

// 충돌 위험이 없는 고유 ID를 생성한다 (crypto.randomUUID 우선, 미지원 환경에서는 폴백).
function generateId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    return Date.now() + "-" + Math.random().toString(36).slice(2, 10);
}

let todoListEl;
let todoInputEl;
let categorySelectEl;
let addButtonEl;
let progressBarFillEl;
let progressBarEl;
let progressTextEl;
let filterButtonEls;
let autoHintEl;
let listTitleEl;
let listMetaEl;
let statTotalEl;
let statDoneEl;
let statRemainingEl;
let countEls;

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
    return selectValue === "auto" ? classifyByKeywords(text) : selectValue;
}

// ---------- 데이터 계층 ----------

// localStorage에서 할 일 배열을 불러온다 (없으면 빈 배열 반환).
// 캐시가 있으면 캐시를 반환해 localStorage I/O와 JSON.parse를 건너뛴다.
// 저장된 JSON이 손상되어 있으면 빈 배열로 폴백한다 (앱 크래시 방지).
function loadTodos() {
    if (cachedTodos !== null) return cachedTodos;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
        cachedTodos = [];
        return cachedTodos;
    }
    try {
        const parsed = JSON.parse(raw);
        cachedTodos = Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        console.error("저장된 할 일 데이터를 파싱하지 못했습니다. 빈 목록으로 시작합니다.", err);
        cachedTodos = [];
    }
    return cachedTodos;
}

// 주어진 배열을 캐시에 반영하고 localStorage에 JSON으로 저장한다.
// 저장 용량 초과(QuotaExceededError) 발생 시 사용자에게 알리고 캐시는 유지한다.
function saveTodos(todos) {
    cachedTodos = todos;
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
    } catch (err) {
        if (
            err &&
            (err.name === "QuotaExceededError" ||
                err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
                err.code === 22 ||
                err.code === 1014)
        ) {
            alert("저장 공간이 가득 찼습니다. 일부 할 일을 삭제한 뒤 다시 시도해주세요.");
        } else {
            console.error("할 일을 저장하지 못했습니다.", err);
        }
    }
}

function addTodo(text, category) {
    const todos = loadTodos();
    const todo = {
        id: generateId(),
        text,
        category,
        completed: false,
        createdAt: new Date().toISOString(),
    };
    todos.push(todo);
    saveTodos(todos);
    return todo;
}

function updateTodo(id, newText, newCategory) {
    const todos = loadTodos();
    const todo = todos.find((t) => t.id === id);
    if (!todo) return null;
    todo.text = newText;
    todo.category = newCategory;
    saveTodos(todos);
    return todo;
}

function deleteTodo(id) {
    const todos = loadTodos();
    const next = todos.filter((t) => t.id !== id);
    saveTodos(next);
}

function toggleTodo(id) {
    const todos = loadTodos();
    const todo = todos.find((t) => t.id === id);
    if (!todo) return null;
    todo.completed = !todo.completed;
    saveTodos(todos);
    return todo;
}

// ---------- 렌더링 ----------

// 현재 필터에 맞는 항목을 ul에 그리고, 빈 상태 안내와 진행률 / 카운트 / 헤더를 갱신한다.
// 데이터는 한 번만 로드해서 하위 갱신 함수에 인자로 전달한다 (loadTodos 중복 호출 제거).
// 항목들은 DocumentFragment에 먼저 쌓아 한 번의 appendChild로 DOM에 붙인다 (리플로우 최소화).
function renderTodos() {
    const all = loadTodos();
    const visible = currentFilter === "all"
        ? all
        : all.filter((t) => t.category === currentFilter);

    todoListEl.innerHTML = "";

    if (visible.length === 0) {
        const empty = document.createElement("li");
        empty.className = "empty-state";
        empty.textContent = all.length === 0
            ? "아직 할 일이 없어요. 위에서 추가해보세요!"
            : "이 카테고리에는 할 일이 없어요.";
        todoListEl.appendChild(empty);
    } else {
        const fragment = document.createDocumentFragment();
        for (const todo of visible) {
            fragment.appendChild(buildTodoItem(todo));
        }
        todoListEl.appendChild(fragment);
    }

    // 진행률 / 카테고리별 카운트를 한 번의 순회로 계산한다.
    const stats = computeStats(all);
    updateProgress(stats);
    updateCounts(stats);
    updateListHeader(visible.length);
}

// 전체 / 완료 / 남은 개수와 카테고리별 카운트를 단일 패스로 계산한다.
function computeStats(all) {
    const counts = { all: all.length, work: 0, personal: 0, study: 0 };
    let done = 0;
    for (const t of all) {
        if (t.completed) done++;
        if (counts[t.category] !== undefined) counts[t.category]++;
    }
    return {
        total: all.length,
        done,
        remaining: all.length - done,
        counts,
    };
}

function buildTodoItem(todo) {
    const li = document.createElement("li");
    li.className = "todo-item";
    li.dataset.id = todo.id;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = todo.completed;
    checkbox.addEventListener("change", () => {
        toggleTodo(todo.id);
        renderTodos();
    });

    const categoryEl = document.createElement("span");
    categoryEl.className = `category-label category-${todo.category}`;
    categoryEl.textContent = CATEGORY_LABELS[todo.category] ?? todo.category;

    const textEl = document.createElement("span");
    textEl.className = "todo-text";
    if (todo.completed) textEl.classList.add("completed");
    textEl.textContent = todo.text;

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "edit-button";
    editBtn.textContent = "수정";
    editBtn.setAttribute("aria-label", `'${todo.text}' 수정`);
    editBtn.addEventListener("click", () => startEdit(li, todo));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "delete-button";
    deleteBtn.textContent = "삭제";
    deleteBtn.setAttribute("aria-label", `'${todo.text}' 삭제`);
    deleteBtn.addEventListener("click", () => {
        deleteTodo(todo.id);
        renderTodos();
    });

    // 체크박스에도 어떤 항목에 대한 토글인지 안내
    checkbox.setAttribute("aria-label", `'${todo.text}' 완료 여부`);

    li.append(checkbox, categoryEl, textEl, editBtn, deleteBtn);
    return li;
}

// 미리 계산된 stats를 받아 프로그레스 바와 텍스트 / 통계 카드를 갱신한다.
function updateProgress(stats) {
    if (!stats) stats = computeStats(loadTodos());
    const { total, done, remaining } = stats;
    const percent = total === 0 ? 0 : Math.round((done / total) * 100);
    progressBarFillEl.style.width = percent + "%";
    progressTextEl.textContent = `${done} / ${total} 완료 (${percent}%)`;
    if (progressBarEl) {
        progressBarEl.setAttribute("aria-valuenow", String(percent));
        progressBarEl.setAttribute(
            "aria-valuetext",
            `${done} / ${total} 완료 (${percent}%)`
        );
    }
    statTotalEl.textContent = total;
    statDoneEl.textContent = done;
    statRemainingEl.textContent = remaining;
}

// 미리 계산된 stats를 받아 카테고리별 카운트 뱃지를 갱신한다.
function updateCounts(stats) {
    if (!stats) stats = computeStats(loadTodos());
    const { counts } = stats;
    for (const [key, el] of Object.entries(countEls)) {
        el.textContent = counts[key];
    }
}

function updateListHeader(visibleCount) {
    listTitleEl.textContent = FILTER_TITLES[currentFilter] ?? "할 일";
    listMetaEl.textContent = `${visibleCount}개`;
}

// 활성 필터를 바꾸고 버튼의 active 클래스를 동기화한 뒤 다시 그린다.
// 알 수 없는 값이 들어오면 무시한다 (잘못된 dataset.filter로부터 방어).
function setFilter(filter) {
    if (!VALID_FILTERS.has(filter)) return;
    currentFilter = filter;
    for (const btn of filterButtonEls) {
        const isActive = btn.dataset.filter === filter;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-pressed", isActive ? "true" : "false");
    }
    renderTodos();
}

// ---------- 이벤트 핸들러 ----------

function handleAdd() {
    const text = todoInputEl.value.trim();
    if (!text) return;
    const category = resolveCategory(categorySelectEl.value, text);
    addTodo(text, category);
    todoInputEl.value = "";
    updateAutoHint();
    renderTodos();
}

function updateAutoHint() {
    if (!autoHintEl) return;
    if (categorySelectEl.value !== "auto") {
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
    li.innerHTML = "";
    li.classList.add("editing");

    const input = document.createElement("input");
    input.type = "text";
    input.className = "edit-input";
    input.value = todo.text;

    const select = document.createElement("select");
    select.className = "edit-category";
    const autoOpt = document.createElement("option");
    autoOpt.value = "auto";
    autoOpt.textContent = "자동";
    select.appendChild(autoOpt);
    for (const [value, label] of Object.entries(CATEGORY_LABELS)) {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = label;
        if (value === todo.category) opt.selected = true;
        select.appendChild(opt);
    }

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.textContent = "저장";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "취소";

    const commit = () => {
        const newText = input.value.trim();
        if (!newText) return;
        const newCategory = resolveCategory(select.value, newText);
        updateTodo(todo.id, newText, newCategory);
        renderTodos();
    };

    const cancel = () => renderTodos();

    saveBtn.addEventListener("click", commit);
    cancelBtn.addEventListener("click", cancel);
    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") commit();
        else if (e.key === "Escape") cancel();
    });
    // 카테고리 셀렉트에 포커스가 있을 때도 Esc로 편집을 취소할 수 있게 한다.
    select.addEventListener("keydown", (e) => {
        if (e.key === "Escape") cancel();
    });

    li.append(input, select, saveBtn, cancelBtn);
    input.focus();
    input.select();
}

// ---------- 초기화 ----------

document.addEventListener("DOMContentLoaded", () => {
    todoListEl = document.getElementById("todo-list");
    todoInputEl = document.getElementById("todo-input");
    categorySelectEl = document.getElementById("category-select");
    addButtonEl = document.getElementById("add-button");
    progressBarFillEl = document.getElementById("progress-bar-fill");
    progressBarEl = progressBarFillEl ? progressBarFillEl.parentElement : null;
    progressTextEl = document.getElementById("progress-text");
    filterButtonEls = document.querySelectorAll(".filter-button");
    autoHintEl = document.getElementById("auto-hint");
    listTitleEl = document.getElementById("list-title");
    listMetaEl = document.getElementById("list-meta");
    statTotalEl = document.getElementById("stat-total");
    statDoneEl = document.getElementById("stat-done");
    statRemainingEl = document.getElementById("stat-remaining");
    countEls = {
        all: document.getElementById("count-all"),
        work: document.getElementById("count-work"),
        personal: document.getElementById("count-personal"),
        study: document.getElementById("count-study"),
    };

    addButtonEl.addEventListener("click", handleAdd);
    todoInputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") handleAdd();
    });
    todoInputEl.addEventListener("input", updateAutoHint);
    categorySelectEl.addEventListener("change", updateAutoHint);
    updateAutoHint();

    for (const btn of filterButtonEls) {
        btn.addEventListener("click", () => setFilter(btn.dataset.filter));
    }

    setFilter(currentFilter);
});
