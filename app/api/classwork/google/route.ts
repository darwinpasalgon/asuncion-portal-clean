import { NextRequest } from "next/server";
import { LearningError, learningBody, learningFailure, learningIdentity, learningJson } from "@/lib/learning-server";
import { classworkOrigin, classworkRpc } from "@/lib/classwork-server";
import { cwId, cwText, record } from "@/lib/classwork";
import { disconnectGoogle, startPicker } from "@/lib/classwork-google";

export async function GET(request:NextRequest){
 try{
  const {token}=await learningIdentity(request),hash=cwText(request.nextUrl.searchParams.get("state_hash"),"Google request",64,true);
  if(!/^[a-f0-9]{64}$/.test(hash))throw new LearningError("Invalid Google request.");
  return learningJson(await classworkRpc("google_status",{state_hash:hash},token));
 }catch(e){return learningFailure(e);}
}
export async function POST(request:NextRequest){
 try{
  classworkOrigin(request);
  const {profile,token}=await learningIdentity(request);
  if(profile.role!=="student")throw new LearningError("Google attachments are connected through each learner's own account.",403);
  const v=record(await learningBody(request)),postId=cwId(v.post_id);
  if(v.action==="cancel")return learningJson(await classworkRpc("cancel_google",{state_hash:cwText(v.state_hash,"Google request",64,true)},token));
  if(v.action==="disconnect"){await disconnectGoogle(profile.id,postId);return learningJson({ok:true});}
  if(v.action!=="start")throw new LearningError("Choose a valid Google action.");
  const origin=process.env.ANHS_PUBLIC_ORIGIN??"https://asuncion-nhs.vercel.app";
  if(new URL(request.url).origin!==origin)throw new LearningError("Connect Google Drive from the published ANHS Portal website.",409);
  return learningJson(await startPicker(profile.id,postId,cwText(v.link,"Drive link",2000)));
 }catch(e){return learningFailure(e);}
}
