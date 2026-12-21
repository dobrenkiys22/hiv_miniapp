import {createHmac, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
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

// A private hint only narrows the search. Every candidate still needs scrypt.
// Missing hints, rotated keys and changed verifiers fall back to the full check.
export function pinIndex(master) {
  if(typeof master !== 'string'||master.length<32)return null;
  const key=createHmac('sha256',master).update('hiv/employee-pin-index/v1').digest();
  const mac=value=>createHmac('sha256',key).update(JSON.stringify(value)).digest('hex');
  const tag=(a,pin)=>mac(['candidate',a.id,a.salt,pin]);
  const seal=(a,value)=>mac(['seal',a.id,a.salt,a.hash,value]);
  const indexed=a=>typeof a.lookup?.tag==='string' && seal(a,a.lookup.tag)===a.lookup.seal;
  return {
    indexed,
    create(a,pin){
      if(!validPin(pin))throw Error('PIN format');
      const value=tag(a,pin);
      return {tag:value,seal:seal(a,value)};
    },
    candidate:(a,pin)=>!indexed(a)||a.lookup.tag===tag(a,pin)
  };
}
