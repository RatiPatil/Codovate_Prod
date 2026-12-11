const form=document.getElementById('creator'),button=document.getElementById('download'),status=document.getElementById('status');
let generation=0,activeDownload;
function message(text,error=false) {status.hidden=false;status.textContent=text;status.className=`status ${error?'error':'success'}`;}
document.getElementById('clear').addEventListener('click',()=>{
  generation++;form.reset();button.disabled=false;
  if(activeDownload)URL.revokeObjectURL(activeDownload);activeDownload=undefined;
  message('Private entries cleared.');
});
form.addEventListener('submit',async event=>{
  event.preventDefault();
  const current=++generation;button.disabled=true;status.hidden=true;
  try {
    const firebaseFile=document.getElementById('firebase-file').files[0],caFile=document.getElementById('ca-file').files[0];
    if(!firebaseFile||!caFile)throw new Error('Choose both downloaded files first.');
    if(firebaseFile.size>1000000||caFile.size>1000000)throw new Error('Choose the small Firebase JSON key and Supabase certificate files.');
    const result=await createRenderFile({firebaseJson:await firebaseFile.text(),certificate:await caFile.text(),password:document.getElementById('db-password').value,uploadToken:document.getElementById('upload-token').value});
    if(current!==generation)return;
    if(activeDownload)URL.revokeObjectURL(activeDownload);
    activeDownload=URL.createObjectURL(new Blob([result],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');link.href=activeDownload;link.download='codovate-render.env';document.body.append(link);link.click();link.remove();
    form.reset();message('Your private codovate-render.env file was downloaded. Choose it in Render → Add from .env, then save and deploy. Private form entries have been cleared.');
  } catch(error) {if(current===generation)message(error.message||'The file could not be created. Check the selected files and values.',true);}
  finally {if(current===generation)button.disabled=false;}
});
