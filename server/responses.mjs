const eventId = id => typeof id === 'string' && /^tg-[a-f0-9]{24}$/.test(id);

export function openForResponse(event, now) {
  const today = new Date(now + 10800000).toISOString().slice(0,10);
  return Boolean((event?.sheetUrl || event?.internalSignup) && !event.past && (event.endKey || event.sortKey) >= today);
}

// Store separately from calendar reads, and never serialize the private record into a pilot view.
export function eventView(s, self, now) {
  const account=s.roster.find(a=>a.id===self);
  const liveBooking=account?.liveSheets===true;
  return Object.values(s.calendar?.events || {}).map(event => ({
    ...event,liveBooking:liveBooking && !!event.sheetUrl,
    accepting: openForResponse(event, now),
    myResponse: s.responses?.[event.id]?.[self]?.status || null
  }));
}

export function respond(s, self, cmd, now) {
  if (!eventId(cmd.id) || !openForResponse(s.calendar?.events?.[cmd.id], now)) return false;
  const {status} = cmd;
  if(['booked','pending'].includes(s.responses?.[cmd.id]?.[self]?.status))return false;
  if(status==='coming'&&s.calendar.events[cmd.id].sheetUrl&&s.roster.find(a=>a.id===self)?.liveSheets)return false;
  if (!['coming','declined','clear'].includes(status)) return false;
  const reason = typeof cmd.reason === 'string' ? cmd.reason.trim() : '';
  if (status === 'declined' && (!reason || reason.length > 300)) return false;
  const responses = s.responses ??= {};
  const replies = responses[cmd.id] ??= {};
  if (status === 'clear') delete replies[self];
  else replies[self] = {status, at:now, ...(status === 'declined' ? {reason} : {})};
  if (!Object.keys(replies).length) delete responses[cmd.id];
  return Buffer.byteLength(JSON.stringify(responses)) <= 20000;
}

export function ownerReport(s, id) {
  if (!eventId(id) || !s.calendar?.events?.[id]) return null;
  return {answers:s.roster.filter(a=>a.active).map(({id:person,name})=>{
    const reply=s.responses?.[id]?.[person];
    return {name,status:reply?.status || 'waiting',reason:reply?.reason || ''};
  })};
}
