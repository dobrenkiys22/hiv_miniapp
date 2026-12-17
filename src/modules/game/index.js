import { granatiki, SHOP_ITEMS } from '../shop/catalog.js';
import { state } from '../../core/state.js';
import { QUIZ_CATS, ALL_QUESTIONS } from './questions.js';
import { applyTwemoji } from '../../utils/emoji.js';
export { renderGame, answerChoice, answerTF, clickMatchLeft, clickMatchRight, checkInput, toggleCompose, checkCompose, nextQuestion, setQuizCat };

let quizStreak = 3;

let currentQIdx = 0;

let activeCat = 'all';

// Per-question state (reset on next/cat change)
let answeredChoice = -1;

let answeredTF = null;

let matchLeftSel = null;

let matchPaired = {};

let matchComplete = false;

let matchError = null;

let inputChecked = false;

let inputCorrect = false;

let composeSelected = new Set();

let composeChecked = false;

let composeCorrect = false;

let bannerText = '';

let bannerGood = false;

// ── Helpers ──
function getCurrentQ() {
  const qs = getFilteredQuestions();
  return qs[currentQIdx % qs.length];
}

function getFilteredQuestions() {
  if (activeCat === 'all') return ALL_QUESTIONS;
  return ALL_QUESTIONS.filter(q => q.cat === activeCat);
}

function isAnswered(q) {
  if (!q) return false;
  if (q.type === 'choice' || q.type === 'odd') return answeredChoice >= 0;
  if (q.type === 'tf') return answeredTF !== null;
  if (q.type === 'match') return matchComplete;
  if (q.type === 'input') return inputChecked;
  if (q.type === 'compose') return composeChecked;
  return false;
}

function resetQuestionState() {
  answeredChoice = -1; answeredTF = null;
  matchLeftSel = null; matchPaired = {}; matchComplete = false; matchError = null;
  inputChecked = false; inputCorrect = false;
  composeSelected = new Set(); composeChecked = false; composeCorrect = false;
  bannerText = ''; bannerGood = false;
}

// ── Render ──
function renderGame() {
  renderContent();
  applyTwemoji(document.getElementById("tab-game"));
}

function renderContent() {
  const tab = document.getElementById('tab-game');
  if (!tab) return;
  const qs = getFilteredQuestions();
  const qIdx = currentQIdx % qs.length;
  const q = qs[qIdx];
  const progress = Math.round((qIdx / qs.length) * 100);
  const answered = isAnswered(q);

  const TYPE_LABEL = { choice:'Выбери ответ', odd:'Найди лишнее', tf:'Верно или нет?', match:'Сопоставление', input:'Открытый вопрос', compose:'Отметь всё верное' };
  const reward = (q.type === 'match' || q.type === 'compose') ? '+2 🍷' : '+1 🍷';
  const bonus = (q.type === 'choice' || q.type === 'odd') && quizStreak >= 3;

  let questionBody = '';
  if (q.type === 'choice' || q.type === 'odd') {
    questionBody = q.opts.map((o,i) => {
      let cls = '';
      if (answeredChoice >= 0) {
        if (i === q.ans) cls = 'correct';
        else if (i === answeredChoice) cls = 'wrong';
        else cls = 'dimmed';
      }
      return `<button class="quiz-opt ${cls}" ${answeredChoice>=0?'disabled':''} onclick="answerChoice(${i},${q.ans})">${o}</button>`;
    }).join('');
    questionBody = `<div class="quiz-options">${questionBody}</div>`;
  } else if (q.type === 'tf') {
    const trueClass = answeredTF !== null ? (q.ans===true ? 'tf-correct' : answeredTF===true ? 'tf-wrong' : '') : '';
    const falseClass = answeredTF !== null ? (q.ans===false ? 'tf-correct' : answeredTF===false ? 'tf-wrong' : '') : '';
    questionBody = `<div class="tf-buttons">
      <button class="tf-btn tf-true ${trueClass}" ${answeredTF!==null?'disabled':''} onclick="answerTF(true)">✓ Верно</button>
      <button class="tf-btn tf-false ${falseClass}" ${answeredTF!==null?'disabled':''} onclick="answerTF(false)">✗ Неверно</button>
    </div>`;
  } else if (q.type === 'match') {
    const rightItems = q.rightOrder.map(i => q.pairs[i]);
    const leftHTML = q.pairs.map((p,i) => {
      const cls = matchPaired.hasOwnProperty(i) ? 'paired' : matchLeftSel===i ? 'sel' : '';
      return `<div class="match-item match-left ${cls}" onclick="clickMatchLeft(${i})">${p.left}</div>`;
    }).join('');
    const rightHTML = rightItems.map((p,j) => {
      const isPaired = Object.values(matchPaired).includes(j);
      const isErr = matchError === j;
      const cls = isPaired ? 'paired' : isErr ? 'error' : '';
      return `<div class="match-item match-right ${cls}" onclick="clickMatchRight(${j})">${p.right}</div>`;
    }).join('');
    questionBody = `<div class="match-grid"><div class="match-col">${leftHTML}</div><div class="match-col">${rightHTML}</div></div>${matchComplete?'<div class="match-success">✅ Все пары! +2 🍷</div>':''}`;
  } else if (q.type === 'input') {
    if (inputChecked) {
      questionBody = `<div class="quiz-input-row">
        <input type="text" class="quiz-input-field" style="border-color:${inputCorrect?'#4ecb8d':'#ef4444'}" value="" disabled placeholder="${inputCorrect ? '✓ Верно!' : 'Неверно — ' + q.answers[0]}">
        <button class="quiz-check-btn" disabled>${inputCorrect?'✓':'✗'}</button>
      </div>`;
    } else {
      questionBody = `<div class="quiz-input-row">
        <input type="text" id="quiz-input" class="quiz-input-field" placeholder="Введи ответ..." onkeydown="if(event.key==='Enter')checkInput()">
        <button class="quiz-check-btn" onclick="checkInput()">→</button>
      </div>`;
    }
  } else if (q.type === 'compose') {
    if (composeChecked) {
      const chips = q.chips.map((chip,i) => {
        const wasSel = composeSelected.has(i);
        let cls = chip.correct ? (wasSel ? 'correct' : 'missed') : (wasSel ? 'wrong' : '');
        return `<span class="compose-chip ${cls}">${chip.label}</span>`;
      }).join('');
      questionBody = `<div class="compose-grid">${chips}</div>`;
    } else {
      const chips = q.chips.map((chip,i) => {
        return `<span class="compose-chip ${composeSelected.has(i)?'sel':''}" onclick="toggleCompose(${i})">${chip.label}</span>`;
      }).join('');
      questionBody = `<div class="compose-grid">${chips}</div>
        <button class="compose-submit" onclick="checkCompose()" ${composeSelected.size>0?'':'disabled'}>Проверить →</button>`;
    }
  }

  tab.innerHTML = `
  <div class="game-wrap">
    <div class="hinkali-balance">
      <div class="hinkali-big" style="font-size:3.2rem;line-height:1">🍷</div>
      <div class="hinkali-info">
        <div class="hinkali-count">${state.hinkaliBalance}</div>
        <div class="hinkali-label">${granatiki(state.hinkaliBalance)} на счету</div>
      </div>
      <button class="hinkali-hist-btn" onclick="showShop()">Магазин</button>
    </div>

    <div id="game-main">
      <div class="cat-row">
        ${QUIZ_CATS.map(c => `<button class="cat-btn${activeCat===c.id?' active':''}" onclick="setQuizCat('${c.id}')">${c.label}</button>`).join('')}
      </div>

      ${bannerText ? `<div class="quiz-result-banner ${bannerGood?'good':'bad'}" style="display:flex">
        <span class="quiz-result-icon">${bannerGood?'✅':'❌'}</span><span>${bannerText}</span>
      </div>` : ''}

      <div class="quiz-card">
        <div class="quiz-progress-bar"><div class="quiz-progress-fill" style="width:${progress}%"></div></div>
        <div class="quiz-body">
          <div class="quiz-cat-label">${q.catLabel} · ${TYPE_LABEL[q.type]||''}</div>
          ${quizStreak >= 2 ? `<div class="quiz-streak">Серия: <span>🔥 ${quizStreak}</span></div>` : ''}
          <div class="quiz-q">${q.q}</div>
          ${questionBody}
        </div>
        <div class="quiz-footer">
          <div class="quiz-reward">Верно: <strong>${reward}</strong>${bonus?' бонус <strong>+1 🥟</strong>':''}</div>
          <button class="quiz-next-btn" onclick="nextQuestion()" style="display:${answered?'inline-block':'none'}">Далее →</button>
        </div>
      </div>
    </div>

    <div id="shop-main" style="display:none">
      <div class="s-label" style="margin-bottom:0.6rem">🍷 Потратить гранатики</div>
      <div class="shop-grid">
        ${SHOP_ITEMS.map(item => `
        <div class="shop-item" onclick="buyItem('${item.name}',${item.price})">
          <div class="shop-emoji">${item.emoji}</div>
          <div class="shop-info">
            <div class="shop-name">${item.name}</div>
            <div class="shop-desc">${item.desc}</div>
          </div>
          <div class="shop-price">${item.price} 🍷</div>
        </div>`).join('')}
      </div>
      <button style="margin-top:0.8rem;width:100%;padding:0.6rem;border-radius:12px;background:rgba(255,255,255,0.05);color:rgba(255,255,255,0.4);border:1px solid rgba(255,255,255,0.1);font-size:0.78rem;cursor:pointer" onclick="showGame()">← Назад к игре</button>
    </div>
  </div>`;

  if (state.shopVisible) {
    const gm = tab.querySelector('#game-main');
    const sm = tab.querySelector('#shop-main');
    if (gm) gm.style.display = 'none';
    if (sm) sm.style.display = 'block';
  }
}

// ── Answer handlers ──
function answerChoice(chosen, correct) {
  if (answeredChoice >= 0) return;
  answeredChoice = chosen;
  const isRight = chosen === correct;
  const q = getCurrentQ();
  const bonus = isRight && quizStreak >= 3;
  if (isRight) { quizStreak++; state.hinkaliBalance += bonus ? 2 : 1; }
  else quizStreak = 0;
  bannerGood = isRight;
  bannerText = isRight
    ? `Верно!${bonus?' +2 🍷 (серия ×'+quizStreak+'!)':' +1 🍷'}`
    : `Нет. Правильный: ${q.opts[correct]}${q.fact?' — '+q.fact:''}`;
  renderGame();
}

function answerTF(chosen) {
  if (answeredTF !== null) return;
  const q = getCurrentQ();
  const correct = q.ans;
  answeredTF = chosen;
  const isRight = chosen === correct;
  if (isRight) { quizStreak++; state.hinkaliBalance++; }
  else quizStreak = 0;
  bannerGood = isRight;
  bannerText = isRight ? 'Верно! +1 🍷' : `Нет. ${q.fact || (correct ? 'Это верно.' : 'Это неверно.')}`;
  renderGame();
}

function clickMatchLeft(i) {
  const q = getCurrentQ();
  if (matchPaired.hasOwnProperty(i) || matchComplete) return;
  matchLeftSel = (matchLeftSel === i) ? null : i;
  matchError = null;
  renderGame();
}

function clickMatchRight(displayPos) {
  const q = getCurrentQ();
  if (matchComplete || matchLeftSel === null) return;
  if (Object.values(matchPaired).includes(displayPos)) return;
  const actualIdx = q.rightOrder[displayPos];
  if (matchLeftSel === actualIdx) {
    matchPaired[matchLeftSel] = displayPos;
    matchLeftSel = null; matchError = null;
    if (Object.keys(matchPaired).length === q.pairs.length) {
      matchComplete = true; state.hinkaliBalance += 2; quizStreak++;
      bannerGood = true; bannerText = 'Все пары найдены! +2 🍷';
    }
  } else {
    matchError = displayPos; matchLeftSel = null; quizStreak = 0;
    setTimeout(() => { matchError = null; renderGame(); }, 500);
  }
  renderGame();
}

function checkInput() {
  const q = getCurrentQ();
  const field = document.getElementById('quiz-input');
  if (!field || inputChecked) return;
  const val = field.value.trim().toLowerCase();
  if (!val) return;
  inputChecked = true;
  inputCorrect = q.answers.some(a => val.includes(a.toLowerCase()) || a.toLowerCase().includes(val));
  if (inputCorrect) { quizStreak++; state.hinkaliBalance++; }
  else quizStreak = 0;
  bannerGood = inputCorrect;
  bannerText = inputCorrect ? 'Верно! +1 🍷' : `Нет. Правильный ответ: ${q.answers[0]}`;
  renderGame();
}

function toggleCompose(i) {
  if (composeChecked) return;
  if (composeSelected.has(i)) composeSelected.delete(i);
  else composeSelected.add(i);
  renderGame();
}

function checkCompose() {
  const q = getCurrentQ();
  if (composeChecked) return;
  composeChecked = true;
  const correctIdxs = q.chips.map((c,i) => c.correct ? i : -1).filter(i => i >= 0);
  const allCorrectPicked = correctIdxs.every(i => composeSelected.has(i));
  const noWrongPicked = [...composeSelected].every(i => q.chips[i].correct);
  composeCorrect = allCorrectPicked && noWrongPicked;
  if (composeCorrect) { quizStreak++; state.hinkaliBalance += 2; bannerGood = true; bannerText = 'Всё верно! +2 🍷'; }
  else { quizStreak = 0; bannerGood = false; bannerText = 'Не совсем — смотри подсветку выше'; }
  renderGame();
}

function nextQuestion() {
  currentQIdx++;
  state.shopVisible = false;
  resetQuestionState();
  renderGame();
}

function setQuizCat(cat) {
  activeCat = cat; currentQIdx = 0; state.shopVisible = false;
  resetQuestionState(); renderGame();
}
