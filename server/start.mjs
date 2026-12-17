import { pilotConfig } from './access.mjs';
import { checkBot } from './telegram.mjs';
import { createApp } from './app.mjs';

const token = process.env.TELEGRAM_BOT_TOKEN;
let ready = false;
createApp(() => ready ? token : null).listen(Number(process.env.PORT || 8080), '0.0.0.0');
if (token && pilotConfig(process.env.HIV_PILOT)) {
  const refresh = async () => { ready = await checkBot(token); };
  await refresh();
  setInterval(refresh, 300000).unref();
}
