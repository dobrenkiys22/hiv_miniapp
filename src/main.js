import { renderNextShiftComposition } from './modules/schedule/team.js';
import { switchSub, switchTab } from './core/navigation.js';
import { loadEventsFromFirestore } from './modules/events/data.js';
import { renderEventsList, openEvModal, closeEvModal } from './modules/events/index.js';
import { showRsvpNoForm, submitRsvpComing, submitRsvpNotComing, clearRsvp } from './modules/events/rsvp.js';
import { answerChoice, answerTF, clickMatchLeft, clickMatchRight, checkInput, toggleCompose, checkCompose, nextQuestion, setQuizCat } from './modules/game/index.js';
import { showShop, showGame, buyItem } from './modules/shop/index.js';
import { loadEmployeesFromFirebase, loadManagers } from './services/employees.js';
import { renderBirthdays, updateClock, renderMiniEvents } from './modules/home/index.js';
import { markTaskDone } from './modules/achievements/index.js';
import { doManagerLogout } from './manager/session.js';
import { switchMgrTab, switchMgrSub } from './manager/navigation.js';
import { _mgrComposePick2, _mgrComposePick } from './manager/team.js';
import { assignTask } from './manager/tasks.js';
import { addManagerEvent, renderMgrMiniEvents } from './manager/events.js';
import { doLogout, togglePwd, doLogin } from './core/auth.js';
import { applyWishShift, wSetShift, submitWishes } from './modules/wishes/index.js';
import { openSwapSheet, closeSwapSheetBD, setSwapMode, selectSwapEmp, sendSwapRequest, sendGiveRequest, respondSwap, acceptGive } from './modules/swaps/index.js';
import { toggleAnonCard, submitAnonFeedback } from './modules/feedback/index.js';
import { applyTwemoji } from './utils/emoji.js';

import { restoreSession } from './core/restore.js';
import './core/keyboard.js';
// Bridge for inline handlers in static and dynamically rendered markup.
Object.assign(window, {
  renderNextShiftComposition,
  switchSub,
  openEvModal,
  showRsvpNoForm,
  submitRsvpComing,
  submitRsvpNotComing,
  clearRsvp,
  closeEvModal,
  switchTab,
  answerChoice,
  answerTF,
  clickMatchLeft,
  clickMatchRight,
  checkInput,
  toggleCompose,
  checkCompose,
  nextQuestion,
  setQuizCat,
  showShop,
  showGame,
  buyItem,
  markTaskDone,
  doManagerLogout,
  switchMgrTab,
  switchMgrSub,
  _mgrComposePick2,
  assignTask,
  addManagerEvent,
  _mgrComposePick,
  doLogout,
  togglePwd,
  doLogin,
  applyWishShift,
  wSetShift,
  submitWishes,
  openSwapSheet,
  closeSwapSheetBD,
  setSwapMode,
  selectSwapEmp,
  sendSwapRequest,
  sendGiveRequest,
  respondSwap,
  acceptGive,
  toggleAnonCard,
  submitAnonFeedback
});

loadEmployeesFromFirebase().then(restoreSession);

loadManagers();

loadEventsFromFirestore(() => {
  renderEventsList();
  renderMiniEvents();
  renderMgrMiniEvents();
});

renderBirthdays();

// ── INIT ──
// Telegram WebApp
if (window.Telegram && Telegram.WebApp) {
  Telegram.WebApp.ready();
  Telegram.WebApp.expand();
}

updateClock();

setInterval(updateClock, 15000);

renderEventsList();

applyTwemoji(document.body);
