import { beforeEach, afterEach, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({request:vi.fn(),auth:{currentUser:{uid:'alice'}}}));
vi.mock('./apiTransport',()=>({apiRequest:mocks.request}));
vi.mock('./firebase',()=>({auth:mocks.auth}));
import { doc,collection,query,where,orderBy,limit,getDoc,getDocs,runTransaction,Timestamp,serverTimestamp,onSnapshot,setDoc,startAfter } from './dataStore';
const record=(path='users/alice',version='1')=>({path,id:path.split('/').at(-1),version,data:{name:'ALICE',createdAt:{__codovateType:'timestamp',milliseconds:1000}}});
beforeEach(()=>{vi.useRealTimers();mocks.request.mockReset();mocks.auth.currentUser={uid:'alice'};});
afterEach(()=>vi.useRealTimers());
it('restores PostgreSQL timestamp types used by existing screens',async()=>{
  mocks.request.mockResolvedValue(record());const snap=await getDoc(doc({},'users','alice'));
  expect(snap.data().createdAt.toDate()).toEqual(new Date(1000));expect(snap.exists()).toBe(true);expect(snap.version).toBe('1');
});
it('represents missing records without manufacturing a profile',async()=>{
  mocks.request.mockResolvedValue({...record(),data:null,version:null});const snap=await getDoc(doc({},'users','alice'));
  expect(snap.exists()).toBe(false);expect(snap.data()).toBeUndefined();
});
it('sends filters and typed cursors to the authenticated application API',async()=>{
  mocks.request.mockResolvedValue({docs:[record('jobPosts/job1')]});
  const ref=query(collection({},'jobPosts'),where('status','==','published'),orderBy('createdAt','desc'),limit(20));
  const result=await getDocs(ref);await getDocs(query(ref,startAfter(result.docs[0])));
  expect(mocks.request.mock.calls[1][1].constraints.at(-1)).toMatchObject({type:'startAfter',document:{id:'job1',data:{createdAt:{__codovateType:'timestamp',milliseconds:1000}}}});
});
it('retries optimistic conflicts with fresh reads instead of losing an update',async()=>{
  let tries=0;mocks.request.mockImplementation(async(_name,data)=>{
    if(data.action==='get') return record('users/alice',String(++tries));
    if(tries===1) throw Object.assign(new Error('changed'),{code:'aborted'});
    return {committed:true};
  });
  await runTransaction({},async tx=>{const ref=doc({},'users','alice');await tx.get(ref);tx.update(ref,{name:'NEW',updatedAt:serverTimestamp()});});
  expect(mocks.request.mock.calls.filter(([,d])=>d.action==='commit').map(([,d])=>d.reads[0].version)).toEqual(['1','2']);
});
it('does not retry permission failures as transaction conflicts',async()=>{
  mocks.request.mockRejectedValue(Object.assign(new Error('denied'),{code:'permission-denied'}));
  await expect(runTransaction({},tx=>{tx.set(doc({},'users','alice'),{name:'NEW'});})).rejects.toThrow('denied');expect(mocks.request).toHaveBeenCalledTimes(1);
});
it('does not commit a transaction after the authenticated user changes',async()=>{
  await expect(runTransaction({},tx=>{tx.set(doc({},'users','alice'),{name:'NEW'});mocks.auth.currentUser={uid:'bob'};})).rejects.toThrow('account changed');
  expect(mocks.request).not.toHaveBeenCalled();
});
it('shares subscriptions, refreshes after a save and stops all timers on unmount',async()=>{
  vi.useFakeTimers();mocks.request.mockImplementation(async(_name,d)=>d.action==='get'?record():{committed:true});
  const a=vi.fn(),b=vi.fn(),ref=doc({},'users','alice');const stopA=onSnapshot(ref,a),stopB=onSnapshot(ref,b);
  await vi.advanceTimersByTimeAsync(0);expect(mocks.request).toHaveBeenCalledTimes(1);expect(a).toHaveBeenCalledTimes(1);expect(b).toHaveBeenCalledTimes(1);
  await setDoc(ref,{name:'NEW',updatedAt:serverTimestamp()});await vi.advanceTimersByTimeAsync(0);
  expect(a).toHaveBeenCalledTimes(2);expect(b).toHaveBeenCalledTimes(2);
  stopA();stopB();const n=mocks.request.mock.calls.length;await vi.advanceTimersByTimeAsync(20000);expect(mocks.request).toHaveBeenCalledTimes(n);
});
it('stops polling on an error and permits an explicit fresh subscription',async()=>{
  vi.useFakeTimers();mocks.request.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(record());
  const error=vi.fn(),ref=doc({},'users','alice'),stop=onSnapshot(ref,vi.fn(),error);
  await vi.advanceTimersByTimeAsync(16000);expect(error).toHaveBeenCalledTimes(1);expect(mocks.request).toHaveBeenCalledTimes(1);
  const next=vi.fn(),retry=onSnapshot(ref,next);stop();await vi.advanceTimersByTimeAsync(0);expect(next).toHaveBeenCalledTimes(1);retry();
});
it('never publishes an in-flight private response after sign-out',async()=>{
  vi.useFakeTimers();let resolve;mocks.request.mockReturnValue(new Promise(r=>resolve=r));const next=vi.fn(),stop=onSnapshot(doc({},'users','alice'),next);
  await vi.advanceTimersByTimeAsync(0);mocks.auth.currentUser=null;resolve(record());await vi.advanceTimersByTimeAsync(0);expect(next).not.toHaveBeenCalled();stop();
});
it('keeps millisecond precision before and after epoch',()=>{
  for(const ms of [-1234,0,1234]) expect(Timestamp.fromMillis(ms).toMillis()).toBe(ms);
});
