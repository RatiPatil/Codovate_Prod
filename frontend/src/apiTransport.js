import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';
import { app, auth } from './firebase';
let functions;
const host=(import.meta.env.VITE_API_BASE_URL||'').replace(/\/$/,'');
export async function apiRequest(command, data) {
  if(host) {
    const url=new URL(host);
    if(url.protocol!=='https:' && !(import.meta.env.DEV && ['localhost','127.0.0.1'].includes(url.hostname))) throw new Error('Use a secure application API URL.');
    const token=await auth?.currentUser?.getIdToken();
    let response,body;
    try {
      response=await fetch(`${host}/api/${command}`,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({data}),signal:AbortSignal.timeout(30000)});
      body=await response.json();
    } catch {
      // A sleeping external host may return a loading page or time out. Keep
      // writes single-attempt: retrying an ambiguous POST can duplicate work.
      throw Object.assign(new Error('The application API is starting or unavailable. Please wait a minute and retry.'),{code:'unavailable'});
    }
    if(!response.ok||body.error) throw Object.assign(new Error(body.error?.message||'Could not complete the request.'),{code:body.error?.code||'unavailable'});
    return body.result;
  }
  if(!app) throw new Error('Configure Firebase sign-in and the application API.');
  if(!functions) {
    functions=getFunctions(app,'asia-south1');
    if(import.meta.env.DEV&&import.meta.env.VITE_USE_EMULATORS==='true') connectFunctionsEmulator(functions,'127.0.0.1',5001);
  }
  try { return (await httpsCallable(functions,command,{timeout:30000})(data)).data; }
  catch(error) {
    // Preserve the plain data error codes used by existing screens/retry logic.
    if(command==='applicationData'&&typeof error?.code==='string') error.code=error.code.replace(/^functions\//,'');
    throw error;
  }
}
export function uploadApiUrl() { return new URL(`${host}/api/jobs-uploads`,window.location.origin); }
