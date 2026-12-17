export function forgetLegacyLogin() {
  try {
    localStorage.removeItem('hiv_session_v1');
    localStorage.removeItem('hiv_mgr_session');
  } catch { /* Storage is optional in Telegram WebViews. */ }
}

export function exitProfile() {
  if (document.body.dataset.multipleProfiles) {
    selectedProfile(null);
    location.reload();
    return;
  }
  if (window.Telegram?.WebApp?.initData && window.Telegram.WebApp.close) {
    window.Telegram.WebApp.close();
  }
  location.reload();
}

export function selectedProfile(key) {
  try {
    if (key === undefined) return localStorage.getItem('hiv_last_profile');
    if (key === null) localStorage.removeItem('hiv_last_profile');
    else localStorage.setItem('hiv_last_profile', key);
  } catch { return null; }
}
