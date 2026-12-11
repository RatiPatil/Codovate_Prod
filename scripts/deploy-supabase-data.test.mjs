import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deploySupabaseData, dataDeploymentSteps } from './deploy-supabase-data.mjs';
test('data deployment checks the backend and publishes the PostgreSQL API before Hosting',()=>{
  const calls=[];deploySupabaseData((command,args)=>{calls.push([command,args]);return {status:0};});
  assert.deepEqual(calls,dataDeploymentSteps);
  assert.deepEqual(calls.map(([,args])=>args.at(-1)),['check','build','functions:codovate-jobs','hosting']);
  assert.equal(calls.some(([,args])=>args.some(a=>a.includes('firestore:'))),false);
});
test('any failed check, build or API deploy prevents the Hosting release',()=>{
  for(let step=1;step<=3;step++) {let calls=0;assert.throws(()=>deploySupabaseData(()=>({status:++calls===step?1:0})),/Deployment stopped/);assert.equal(calls,step);}
});
