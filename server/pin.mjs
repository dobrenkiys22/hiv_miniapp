import {randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const derive = promisify(scrypt);
export const validPin = pin => typeof pin === 'string' && /^[0-9]{8}$/.test(pin);
async function digest(pin, salt) {
  return derive(pin, Buffer.from(salt,'hex'), 32, {N:32768,r:8,p:3,maxmem:64*1024*1024});
}
export async function makePin(pin) {
  if (!validPin(pin)) throw Error('PIN format');
  const salt = randomBytes(16).toString('hex');
  return {salt,hash:(await digest(pin,salt)).toString('hex')};
}
export async function matchesPin(pin, account) {
  if (!validPin(pin)) return false;
  return timingSafeEqual(await digest(pin, account.salt), Buffer.from(account.hash,'hex'));
}
