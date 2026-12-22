import {planner} from './reminders.mjs';
import {delivery} from './notify.mjs';
import {verifyOwner} from './owner.mjs';
import {googleSheets} from './sheets.mjs';
import {calendarService} from './calendar.mjs';
import {checkBot} from './telegram.mjs';
import {createApp} from './app.mjs';
import {firestoreStore} from './registry.mjs';
import {accessService} from './access.mjs';

const token=process.env.TELEGRAM_BOT_TOKEN;
const config=JSON.parse(process.env.HIV_AUTH_STORE||'null');
const store=config&&firestoreStore(config);
const sheets=process.env.HIV_SHEETS_CREDENTIALS&&googleSheets(JSON.parse(process.env.HIV_SHEETS_CREDENTIALS));
const calendar=config?.calendar&&calendarService(store,config.calendar,Date.now,sheets,verifyOwner);
const service=config?accessService(store,config.secret,Date.now,sheets,config.calendar?.key):null;
let ready=false;
createApp(()=>ready?token:null,service,calendar).listen(Number(process.env.PORT||8080),'0.0.0.0');
if(token && service){
  const deliver=delivery(store,token);
  const check=planner(store,deliver);
  if(calendar){
    const admin=calendar.admin,receive=calendar.receive;
    calendar.admin=async command=>{
      const result=await admin(command);
      if(result&&['create','delete','checkNotices'].includes(command.action))void check();
      return result;
    };
    calendar.receive=async update=>{
      const result=await receive(update);
      if(result)void check();
      return result;
    };
  }
  const action=service.action;
  service.action=async(ticket,cmd)=>{
    const result=await action(ticket,cmd);
    if(result?.pilot?.work){
      if(cmd.action==='createEvent')void check();
      else if(['assignTask','submitTask','confirmTask','returnTask','swap','give','accepted','declined','approve','reject'].includes(cmd.action))void deliver();
    }
    return result;
  };
  const refresh=async()=>{
    try { ready=Boolean(await checkBot(token)&&await service.probe()); }
    catch { ready=false; }
    if(ready)void check();
    if(!ready) console.warn('Telegram or registry health check unavailable');
  };
  await refresh();
  setInterval(refresh,300000).unref();
  setInterval(()=>{if(ready&&[7,15].includes(new Date().getUTCHours()))void check();},60000).unref();
}
