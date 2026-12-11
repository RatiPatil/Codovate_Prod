import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({token:vi.fn(),call:vi.fn(),functions:vi.fn()}));
vi.mock('./firebase',()=>({app:{},auth:{currentUser:{uid:'alice',getIdToken:mocks.token}}}));
vi.mock('firebase/functions',()=>({getFunctions:mocks.functions,connectFunctionsEmulator:vi.fn(),httpsCallable:()=>mocks.call}));
beforeEach(()=>{vi.resetModules();vi.clearAllMocks();vi.stubEnv('VITE_API_BASE_URL','');mocks.token.mockResolvedValue('verified-firebase-id-token');mocks.functions.mockReturnValue({});});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
it('sends the Firebase token to a configured HTTPS API without putting database secrets in the body',async()=>{
  vi.stubEnv('VITE_API_BASE_URL','https://api.example.com');const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({result:{committed:true}})});vi.stubGlobal('fetch',fetcher);
  const {apiRequest}=await import('./apiTransport');await apiRequest('applicationData',{action:'commit',writes:[]});
  expect(fetcher).toHaveBeenCalledWith('https://api.example.com/api/applicationData',expect.objectContaining({headers:{'Content-Type':'application/json',Authorization:'Bearer verified-firebase-id-token'},body:JSON.stringify({data:{action:'commit',writes:[]}})}));
  expect(mocks.call).not.toHaveBeenCalled();
});
it('preserves access-denied codes from an external API',async()=>{
  vi.stubEnv('VITE_API_BASE_URL','https://api.example.com');vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:false,json:async()=>({error:{code:'permission-denied',message:'Private record'}})}));
  const {apiRequest}=await import('./apiTransport');await expect(apiRequest('applicationData',{action:'get',path:'users/bob'})).rejects.toMatchObject({code:'permission-denied'});
});
it('uses the existing Firebase callable API and normalizes data errors for screen retry logic',async()=>{
  mocks.call.mockRejectedValue(Object.assign(new Error('changed'),{code:'functions/aborted'}));
  const {apiRequest}=await import('./apiTransport');await expect(apiRequest('applicationData',{action:'commit',writes:[]})).rejects.toMatchObject({code:'aborted'});
  expect(mocks.functions).toHaveBeenCalledWith({},'asia-south1');
});
it('does not send tokens to an insecure non-local API URL',async()=>{
  vi.stubEnv('VITE_API_BASE_URL','http://untrusted.example');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  const {apiRequest}=await import('./apiTransport');await expect(apiRequest('applicationData',{})).rejects.toThrow('secure');expect(fetcher).not.toHaveBeenCalled();
});

it('reports a sleeping external host without silently repeating a write',async()=>{
  vi.stubEnv('VITE_API_BASE_URL','https://api.example.com');const fetcher=vi.fn().mockResolvedValue({ok:false,json:async()=>{throw new SyntaxError('Render loading page');}});vi.stubGlobal('fetch',fetcher);
  const {apiRequest}=await import('./apiTransport');await expect(apiRequest('applicationData',{action:'commit',writes:[]})).rejects.toMatchObject({code:'unavailable',message:expect.stringContaining('wait a minute')});expect(fetcher).toHaveBeenCalledTimes(1);
});
