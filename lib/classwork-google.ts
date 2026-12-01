import { LearningError } from "@/lib/learning-server";
import { googleBackend } from "@/lib/classwork-server";
import { challenge, hash, nonce, seal, unseal } from "@/lib/classwork-google-crypto";
import { driveFileId } from "@/lib/classwork";

type Tokens={access_token:string;refresh_token?:string;expires_at:number};
type FileRecord={id:string;file_id:string;name:string;url:string;mime_type:string};
type Context={connection:{email:string;encrypted_tokens:string}|null;teachers:string[];files:FileRecord[]};
type Permission={id:string;type:string;role:string;emailAddress?:string;deleted?:boolean;expirationTime?:string};
const drive="https://www.googleapis.com/drive/v3";
const scope="https://www.googleapis.com/auth/drive.file";
export function googleReady(){return !!(process.env.GOOGLE_DRIVE_CLIENT_ID&&process.env.GOOGLE_DRIVE_CLIENT_SECRET&&process.env.GOOGLE_DRIVE_TOKEN_KEY&&process.env.CLASSWORK_SERVER_KEY);}
function config(){
 if(!googleReady())throw new LearningError("Google Drive is awaiting administrator setup. You can save a typed response while the connection is being prepared.",503);
 const origin=process.env.ANHS_PUBLIC_ORIGIN??"https://asuncion-nhs.vercel.app";
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.origin!==origin)throw new LearningError("The Google callback address is not configured correctly.",503);
 return {clientId:process.env.GOOGLE_DRIVE_CLIENT_ID!,clientSecret:process.env.GOOGLE_DRIVE_CLIENT_SECRET!,origin,redirect:origin+"/api/classwork/google/callback"};
}
async function googleJson(url:string,token:string,init:RequestInit={}) {
 // Callers supply only fixed Google API origins and validated file IDs.
 const r=await fetch(url,{...init,cache:"no-store",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json",...init.headers},signal:AbortSignal.timeout(15000)});
 const d=await r.json().catch(()=>null);
 if(!r.ok){
  const reason=d?.error?.errors?.[0]?.reason;
  if(r.status===401)throw new LearningError("Your Google connection expired or was revoked. Attach the file through Google Drive again.",409);
  if(r.status===404)throw new LearningError("A selected Drive file is unavailable. Select it again through Google Drive.",409);
  if(["domainPolicy","invalidSharingRequest","sharingRateLimitExceeded"].includes(reason)||r.status===403)throw new LearningError("Google could not grant your teacher access. Your Google Workspace sharing policy or file permissions may block this. Ask your teacher for help.",409);
  throw new LearningError("Google Drive could not verify the file. Try again before turning in.",503);
 }
 return d;
}
async function tokenRequest(params:Record<string,string>):Promise<Tokens>{
 const c=config();
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/x-www-form-urlencoded"},
  body:new URLSearchParams({...params,client_id:c.clientId,client_secret:c.clientSecret}),signal:AbortSignal.timeout(15000)});
 const d=await r.json().catch(()=>null);
 if(!r.ok||!d?.access_token)throw new LearningError("Google authorization expired or was declined. Connect Google Drive again.",409);
 if(d.scope&&!d.scope.split(" ").includes(scope))throw new LearningError("Google Drive file access was not granted.",403);
 return {access_token:d.access_token,refresh_token:d.refresh_token,expires_at:Date.now()+Number(d.expires_in??3600)*1000};
}
async function usableTokens(connection:Context["connection"],userId:string){
 if(!connection)throw new LearningError("Attach your file through Google Drive first.",409);
 let t=unseal<Tokens>(connection.encrypted_tokens,"google:"+userId);
 if(t.expires_at<Date.now()+60000){
  if(!t.refresh_token)throw new LearningError("Connect Google Drive again to verify your attachments.",409);
  const fresh=await tokenRequest({grant_type:"refresh_token",refresh_token:t.refresh_token});
  t={...fresh,refresh_token:fresh.refresh_token??t.refresh_token};
 }
 return t;
}
export async function startPicker(userId:string,postId:string,pastedLink?:string){
 const c=config(),state=nonce(),verifier=nonce();
 await googleBackend("start",{user_id:userId,post_id:postId,state_hash:hash(state),encrypted_verifier:seal(verifier,"state:"+hash(state))});
 const params=new URLSearchParams({client_id:c.clientId,redirect_uri:c.redirect,response_type:"code",scope,access_type:"offline",prompt:"consent",
  trigger_onepick:"true",allow_multiple:"true",state,code_challenge:challenge(verifier),code_challenge_method:"S256"});
 if(pastedLink)params.set("file_ids",driveFileId(pastedLink));
 return {url:"https://accounts.google.com/o/oauth2/v2/auth?"+params,state_hash:hash(state)};
}
export async function shareFile(fileId:string,accessToken:string,teachers:string[],lockContext?:{user_id:string;post_id:string}) {
 if(!lockContext)return readAndShareFile(fileId,accessToken,teachers);
 const lease=nonce(),locked=await googleBackend("lock_file",{...lockContext,file_id:fileId,lease});
 if(!locked?.ok)throw new LearningError("This Drive file is being verified in another request. Try again in a moment.",409);
 try{return await readAndShareFile(fileId,accessToken,teachers);}
 finally{await googleBackend("unlock_file",{...lockContext,file_id:fileId,lease}).catch(()=>{});}
}
async function readAndShareFile(fileId:string,accessToken:string,teachers:string[]) {
 if(!/^[a-zA-Z0-9_-]{10,200}$/.test(fileId))throw new LearningError("Google returned an invalid file.");
 const base=`${drive}/files/${encodeURIComponent(fileId)}`;
 const f=await googleJson(base+"?fields=id,name,mimeType,trashed,ownedByMe,capabilities(canShare)",accessToken);
 if(f.trashed||!f.ownedByMe||["application/vnd.google-apps.folder","application/vnd.google-apps.shortcut"].includes(f.mimeType))throw new LearningError("Select a file you own in your Google Drive. Folders and shortcuts cannot be submitted.",409);
 if(!teachers.length||teachers.some(t=>!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)))throw new LearningError("The assigned teacher needs a valid email address before Drive attachments can be shared.",409);
 const permissions:Permission[]=[];let page="";
 for(let n=0;n<20;n++){
  const q=new URLSearchParams({fields:"nextPageToken,permissions(id,type,role,emailAddress,deleted,expirationTime)",pageSize:"100",...(page?{pageToken:page}:{})});
  const d=await googleJson(base+"/permissions?"+q,accessToken);permissions.push(...(d.permissions??[]));page=d.nextPageToken??"";
  if(!page)break;
  if(n===19)throw new LearningError("This file has too many sharing permissions to verify.",409);
 }
 for(const email of [...new Set(teachers.map(t=>t.toLowerCase()))]){
  const existing=permissions.find(p=>!p.deleted&&p.type==="user"&&p.emailAddress?.toLowerCase()===email&&["reader","commenter","writer","owner","organizer","fileOrganizer"].includes(p.role));
  if(existing){
   if(!existing.expirationTime||Date.parse(existing.expirationTime)>Date.now())continue;
   throw new LearningError("Your teacher’s existing access to this file has expired. Renew that permission in Google Drive, then attach the file again.",409);
  }
  if(!f.capabilities?.canShare)throw new LearningError("Google does not allow this file to be shared. Choose another file or ask your teacher for help.",409);
  const granted=await googleJson(base+"/permissions?sendNotificationEmail=false&fields=id,type,role,emailAddress",accessToken,{method:"POST",body:JSON.stringify({type:"user",role:"reader",emailAddress:email})});
  if(!granted?.id||!["reader","commenter","writer","owner"].includes(granted.role)||granted.emailAddress?.toLowerCase()!==email)throw new LearningError("Google did not confirm teacher access. Try again before turning in.",409);
 }
 return {file_id:fileId,name:String(f.name??"Drive file").slice(0,500),mime_type:String(f.mimeType??"application/octet-stream"),url:`https://drive.google.com/file/d/${fileId}/view`,verified_emails:[...new Set(teachers.map(t=>t.toLowerCase()))]};
}
export async function finishPicker(params:URLSearchParams,portalUserId:string){
 const state=params.get("state")??"";
 if(!/^[A-Za-z0-9_-]{43}$/.test(state))throw new LearningError("This Google request is invalid or expired.",400);
 const stateHash=hash(state),saved=await googleBackend("consume",{state_hash:stateHash,expected_user_id:portalUserId});
 try{
  if(params.get("error"))throw new LearningError("Google Drive selection was cancelled. Your portal response is still available.");
  const code=params.get("code")??"",picked=(params.get("picked_file_ids")??"").split(",").filter(Boolean);
  if(!code||code.length>4096||!picked.length||picked.length>10||new Set(picked).size!==picked.length)throw new LearningError("Select between one and ten Google Drive files.");
  const verifier=unseal<string>(saved.encrypted_verifier,"state:"+stateHash);
  const tokens=await tokenRequest({grant_type:"authorization_code",code,redirect_uri:config().redirect,code_verifier:verifier});
  const account=await googleJson(drive+"/about?fields=user(emailAddress)",tokens.access_token),email=account?.user?.emailAddress;
  if(typeof email!=="string")throw new LearningError("Google did not provide an account email. Try again.");
  const context:Context=await googleBackend("context",{user_id:saved.user_id,post_id:saved.post_id});
  if(!tokens.refresh_token&&context.connection?.email.toLowerCase()===email.toLowerCase())tokens.refresh_token=unseal<Tokens>(context.connection.encrypted_tokens,"google:"+saved.user_id).refresh_token;
  const files=[];
  for(const id of picked)files.push(await shareFile(id,tokens.access_token,context.teachers,{user_id:saved.user_id,post_id:saved.post_id}));
  await googleBackend("complete",{state_hash:stateHash,email,encrypted_tokens:seal(tokens,"google:"+saved.user_id),files});
 }catch(e){
  await googleBackend("fail",{state_hash:stateHash,error:e instanceof LearningError?e.message:"Google Drive could not finish connecting. Try again."}).catch(()=>{});
  throw e;
 }
}
export async function verifyAttachments(userId:string,postId:string,attachmentIds:string[]){
 if(!attachmentIds.length)return;
 config();
 const c:Context=await googleBackend("context",{user_id:userId,post_id:postId}),tokens=await usableTokens(c.connection,userId),files=[];
 for(const id of attachmentIds){
  const f=c.files.find(x=>x.id===id);
  if(!f)throw new LearningError("One attachment is no longer available. Reattach it through Google Drive.",409);
  files.push(await shareFile(f.file_id,tokens.access_token,c.teachers,{user_id:userId,post_id:postId}));
 }
 await googleBackend("verify",{user_id:userId,post_id:postId,encrypted_tokens:seal(tokens,"google:"+userId),files});
}
export async function disconnectGoogle(userId:string,postId:string){
 const c:Context=await googleBackend("context",{user_id:userId,post_id:postId});
 // Google revocation is best-effort; deleting encrypted credentials is mandatory.
 if(c.connection){
  try{const t=unseal<Tokens>(c.connection.encrypted_tokens,"google:"+userId);await fetch("https://oauth2.googleapis.com/revoke",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({token:t.refresh_token??t.access_token}),signal:AbortSignal.timeout(10000)});}catch{/* Deleted below even if Google is offline. */}
 }
 await googleBackend("disconnect",{user_id:userId});
}
