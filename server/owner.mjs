// Access to this document is restricted to the verified Google owner by Firestore.
// Never substitute the service account's credential for the caller's ID token.
export async function verifyOwner(token, request=fetch) {
  if(typeof token!=='string'||token.length>8192||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))return false;
  const r=await request('https://firestore.googleapis.com/v1/projects/scheduletrubnaya/databases/(default)/documents/hivAccess/owner',{
    headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000)
  });
  return r.ok && Boolean((await r.json()).fields?.uid?.stringValue);
}
