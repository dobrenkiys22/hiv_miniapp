import {months} from './manager-month.mjs';

const genitive='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
export const when=(cfg,day)=>day+' '+genitive[months.indexOf(cfg.month.toLowerCase())];
export const range=cfg=>when(cfg,cfg.periodStart+'–'+cfg.periodEnd);
export const dateLabel=iso=>Number(iso.slice(8,10))+' '+genitive[Number(iso.slice(5,7))-1];
export const eventLine=e=>'📅 '+dateLabel(e.sortKey)+(e.time?' · '+e.time+' МСК':'');
export function attending(s,id,person){
  const status=s.responses?.[id]?.[person]?.status;
  return status==='booked'||(status==='coming'&&!s.calendar?.events?.[id]?.sheetUrl);
}
export const shiftLabel=value=>({
  У:'утренняя смена',Д12:'дневная смена · Д12',В:'вечерняя смена',Х:'весь день',off:'выходной'
})[value] || value;
