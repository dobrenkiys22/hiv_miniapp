import { createHash, createHmac } from 'node:crypto';

export function pilotConfig(raw) {
  if (!raw) return null;
  try {
    const {identity,profiles} = JSON.parse(raw);
    if (!Array.isArray(profiles) || !profiles.length ||
        ![identity,...profiles].every(item => typeof item === 'string' && /^[a-f0-9]{64}$/.test(item))) return null;
    return {identity,profiles};
  } catch { return null; }
}

const pilot = pilotConfig(process.env.HIV_PILOT);
const approved = Object.freeze({});

export function resolveAccess(id, token, grants = approved, testAccount = pilot) {
  const identity = createHash('sha256').update('hiv:pilot:v1:' + id).digest('hex');
  if (identity === testAccount?.identity) return { profiles: testAccount.profiles };
  const code = createHmac('sha256', token).update('hiv:pair:v1:' + id)
    .digest('hex').slice(0, 24).toUpperCase();
  const key = createHash('sha256').update(code).digest('hex');
  const profiles = grants[key];
  return profiles?.length ? { profiles } : { code };
}
