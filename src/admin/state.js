export { ZONE_CLR, ZONES, RUNNER_ZONES, WNDS, empSt };

'use strict';

/* ──────────────────────────────────────
   CONSTANTS
   ────────────────────────────────────── */
const ZONE_CLR = { 'бар':'#b6d7a8','печка':'#f6b26b','мангал':'#ea9999','лифт':'#9fc5e8' };

const ZONES = ['бар','печка','мангал','лифт'];

const RUNNER_ZONES = new Set(['бар','печка','мангал','лифт']);

// зоны, при которых официант считается в статистике ранеров
const WNDS = ['вс','пн','вт','ср','чт','пт','сб'];

// onSnapshot unsubscribe for wishes
/* employee form state */
const empSt = { off: new Set(), strict: new Set(), shifts: new Map() };
