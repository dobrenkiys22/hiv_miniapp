import { createHash, createHmac } from 'node:crypto';

// Only explicit approvals belong here. No names, PINs, raw IDs or launch data.
// Key: sha256 of a verified pairing code. Values: sha256(role + ':' + document ID).
const approved = Object.freeze({});

export function resolveAccess(id, token, grants = approved) {
  const code = createHmac('sha256', token).update('hiv:pair:v1:' + id)
    .digest('hex').slice(0, 24).toUpperCase();
  const key = createHash('sha256').update(code).digest('hex');
  const profiles = grants[key];
  return profiles?.length ? { profiles } : { code };
}
