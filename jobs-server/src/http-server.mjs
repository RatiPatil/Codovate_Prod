// Optional Node host when Firebase Functions deployment/billing is unavailable.
// Only authentication uses Firebase; every application record is PostgreSQL.
import express from 'express';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { UTApi } from 'uploadthing/server';
import { pathToFileURL } from 'node:url';
import { runtimeStore, DataError } from './postgres/store.mjs';
import { dataGateway } from './postgres/gateway.mjs';
import { executeJobsCommand, authorizeResumeDownload, validateResumeDownloadRequest, JobsError } from './core.mjs';
import { makeUploadsApp } from './uploads.mjs';
export function createHttpServer({db,auth,uploadToken,callbackUrl,origins=['https://codovate.in','https://www.codovate.in'],isDev=false}) {
  const app=express();app.disable('x-powered-by');
  app.use((req,res,next)=>{
    const origin=req.headers.origin;
    if(origin&&!origins.includes(origin)) return res.status(403).json({error:{code:'permission-denied',message:'This origin is not allowed.'}});
    if(origin) {res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
    res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type, x-uploadthing-package, x-uploadthing-version');
    res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    res.setHeader('Cache-Control','no-store');
    if(req.method==='OPTIONS') return res.status(204).end();next();
  });
  const verifyToken=token=>auth.verifyIdToken(token,true);
  async function identity(req,optional=false) {
    const header=req.headers.authorization;
    if(!header&&optional) return null;
    if(!header?.startsWith('Bearer ')) throw new DataError('unauthenticated','Sign in to continue.');
    const token=await verifyToken(header.slice(7)),account=await auth.getUser(token.uid);
    if(account.disabled) throw new DataError('permission-denied','This account is disabled.');
    return {uid:account.uid,email:account.email||'',admin:account.customClaims?.admin===true,isPlatformAdmin:account.customClaims?.admin===true};
  }
  async function rateLimit(uid) {
    const ref=db.doc(`jobRateLimits/${uid}`),now=Date.now();
    await db.runTransaction(async tx=>{
      const saved=(await tx.get(ref)).data(),same=saved&&now-saved.windowStart<60000;
      if(same&&saved.count>=30) throw new DataError('resource-exhausted','Please wait a minute before retrying.');
      tx.set(ref,{windowStart:same?saved.windowStart:now,count:same?saved.count+1:1,updatedAt:new Date(now)});
    });
  }
  if(uploadToken) app.use('/api/jobs-uploads',makeUploadsApp({token:uploadToken,db,verifyToken,rateLimit,callbackUrl,isDev}));
  app.use(express.json({limit:'1mb'}));
  const endpoint=(name,handler)=>app.post(`/api/${name}`,async(req,res)=>{
    try {res.json({result:await handler(req,req.body?.data)});}
    catch(error) {
      const known=error instanceof DataError||error instanceof JobsError;
      const authError=String(error?.code||'').startsWith('auth/');
      const code=known?error.code:authError?'unauthenticated':'internal';
      res.status(code==='unauthenticated'?401:code==='permission-denied'?403:code==='internal'?503:400)
        .json({error:{code,message:known?error.message:authError?'Sign in again to continue.':'The application API is temporarily unavailable.'}});
    }
  });
  endpoint('applicationData',async(req,data)=>dataGateway({db,actor:await identity(req,true),data}));
  endpoint('jobsCommand',async(req,data)=>{const actor=await identity(req);await rateLimit(actor.uid);return executeJobsCommand({db,uid:actor.uid,data});});
  endpoint('jobsResumeDownload',async(req,data)=>{
    const actor=await identity(req);await rateLimit(actor.uid);
    if(!uploadToken) throw new DataError('failed-precondition','Configure the file upload service.');
    const key=await authorizeResumeDownload({db,...actor,...validateResumeDownloadRequest(data)});
    const signed=await new UTApi({token:uploadToken}).generateSignedURL(key,{expiresIn:120});
    return {url:signed.ufsUrl,expiresIn:120};
  });
  let readiness, readinessAt=0;
  app.get('/health',async(_req,res)=>{
    try {
      // Render also probes this route. Cache/coalesce checks without exposing
      // database addresses, credentials, Firebase accounts or application data.
      if(!readiness || Date.now()-readinessAt>10000) {
        readinessAt=Date.now();
        readiness=Promise.resolve().then(()=>db.health());
      }
      await readiness;
      res.json({service:'codovate-application-api',apiVersion:1,ready:true});
    } catch {
      readiness=null;
      res.status(503).json({service:'codovate-application-api',apiVersion:1,ready:false});
    }
  });
  app.use((error,_req,res,_next)=>res.status(error?.status===413?413:400).json({error:{code:'invalid-argument',message:'Invalid request body.'}}));
  app.use((_req,res)=>res.status(404).json({error:{code:'not-found',message:'Route not found.'}}));
  return app;
}
export function renderCallbackUrl(env) {
  const value=env.JOBS_UPLOAD_CALLBACK_URL || (env.RENDER_EXTERNAL_URL ? `${env.RENDER_EXTERNAL_URL.replace(/\/$/,'')}/api/jobs-uploads` : '');
  let url;
  try {url=new URL(value);} catch {throw new Error('Configure the public upload callback URL.');}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/api/jobs-uploads') throw new Error('Configure an HTTPS upload callback URL ending in /api/jobs-uploads.');
  return url.href;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  try {
    const config=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if(process.env.RENDER && (!config||!process.env.UPLOADTHING_TOKEN)) throw new Error('Missing server secrets.');
    const firebase=getApps()[0]||initializeApp({projectId:process.env.FIREBASE_PROJECT_ID||'codovate-dev',...(config?{credential:cert(JSON.parse(config))}:{})});
    const server=createHttpServer({db:runtimeStore(process.env.CODOVATE_POSTGRES_CONFIG),auth:getAuth(firebase),uploadToken:process.env.UPLOADTHING_TOKEN,
      callbackUrl:renderCallbackUrl(process.env),origins:(process.env.ALLOWED_ORIGINS||'https://codovate.in,https://www.codovate.in').split(',').map(origin=>origin.trim()).filter(Boolean)});
    server.listen(Number(process.env.PORT||3001),'0.0.0.0');
  } catch {
    // A JSON parser/provider exception can echo part of an environment secret.
    console.error('The API could not start. Check the PostgreSQL, Firebase service-account, UploadThing and callback URL settings in the server environment.');
    process.exitCode=1;
  }
}
