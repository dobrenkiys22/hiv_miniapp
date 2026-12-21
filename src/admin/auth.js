import { state } from './shared.js';
import { hide, showScr } from './ui.js';

// Firestore independently checks the verified Google identity on every operation.
export async function ownerLogin() {
  const auth = firebase.auth();
  const login = document.getElementById('owner-login');
  const status = document.getElementById('login-hint');
  const signOut = async () => {
    document.getElementById('screen-manager').classList.remove('active');
    await auth.signOut();
    location.reload();
  };
  document.getElementById('owner-exit').onclick = signOut;
  login.onclick = async () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({prompt:'select_account'});
    login.disabled = true;
    try {
      await auth.signInWithPopup(provider);
      location.reload();
    } catch (error) {
      status.textContent = 'Проверь разрешение на всплывающие окна и повтори вход. ' + (error.code || '');
      login.disabled = false;
    }
  };
  const user = await new Promise((resolve,reject) => {
    const unsub = auth.onAuthStateChanged(u => { unsub(); resolve(u); },reject);
  });
  if (user?.emailVerified && user.providerData.some(p => p.providerId === 'google.com')) {
    try {
      const owner = await state.db.collection('hivAccess').doc('owner').get({source:'server'});
      if (owner.exists && owner.data().uid === user.uid && auth.currentUser?.uid === user.uid) {
        auth.onAuthStateChanged(u => { if (u?.uid !== user.uid) location.reload(); });
        return true;
      }
    } catch (e) {
      if (e.code !== 'permission-denied') throw e;
    }
  }
  status.textContent = user ? 'У этого аккаунта нет доступа. Выбери аккаунт владельца.' : 'Только для владельца ресторана';
  hide('loading');
  showScr('screen-login');
  return false;
}
