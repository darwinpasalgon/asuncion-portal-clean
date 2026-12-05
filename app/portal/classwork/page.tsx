"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { BookOpen, CheckCircle2, ClipboardList, FileDown, FileText, FolderOpen, MessageCircle, Plus, Save, X } from "lucide-react";
import { usePortal } from "@/components/portal/portal-shell";
import { ClassworkPost, ClassworkSubmission, DriveAttachment, QuizQuestion, TeachingClass, manilaInput, manilaInstant, workStatus } from "@/lib/classwork";
import { csvCell } from "@/lib/learning-workspaces";
import { DriveResources } from "./drive-resources";
import styles from "./classwork.module.css";
import { usePhoneScanner } from "@/lib/use-phone-scanner";

type Comment={id:string;student_id:string;author_id:string;author_name:string;message:string;created_at:string};
type Detail={post:ClassworkPost;submissions:ClassworkSubmission[];roster:{id:string;full_name:string}[];comments:Comment[];files:DriveAttachment[]};
type Workspace={classes:TeachingClass[];posts:ClassworkPost[];my_submissions:ClassworkSubmission[];google_email:string|null;google_ready:boolean;hasMore:boolean;page:number};
type PostForm={id?:string;expected_updated_at?:string;assignment_id:string;kind:ClassworkPost["kind"];title:string;instructions:string;topic:string;state:"draft"|"published";published_at:string;due_at:string;max_score:string;resources:{name:string;url:string}[];questions:QuizQuestion[]};
const emptyPost=(id=""):PostForm=>({assignment_id:id,kind:"assignment",title:"",instructions:"",topic:"",state:"published",published_at:"",due_at:"",max_score:"100",resources:[],questions:[]});
const newQuestion=():QuizQuestion=>({type:"multiple_choice",prompt:"",points:1,options:["",""],correct_index:null});
const stamp=(s:string|null)=>s?new Intl.DateTimeFormat("en-PH",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Manila"}).format(new Date(s)):"No deadline";
const classLabel=(c:TeachingClass)=>`${c.subject} · Grade ${c.grade_level} – ${c.section}${c.major?" · "+c.major:""}`;
async function api(url:string,body?:unknown){
 const init:RequestInit={cache:"no-store",...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})};
 let r=await fetch(url,init);
 if(r.status===401){const fresh=await fetch("/api/auth/me",{cache:"no-store"});if(fresh.ok)r=await fetch(url,init);}
 const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error??"Classwork is unavailable. Try again.");return d;
}
export default function ClassworkPage(){
 const phoneScanner=usePhoneScanner();
 const {session}=usePortal(),student=session.profile.role==="student",allowed=["student","teacher","administrator"].includes(session.profile.role);
 const [workspace,setWorkspace]=useState<Workspace|null>(null),[classId,setClassId]=useState(""),[archived,setArchived]=useState(false);
 const [detail,setDetail]=useState<Detail|null>(null),[form,setForm]=useState<PostForm|null>(null),[query,setQuery]=useState(""),[topic,setTopic]=useState(""),[filter,setFilter]=useState("all");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [response,setResponse]=useState(""),[answers,setAnswers]=useState<Record<string,string|number>>({}),[attachmentIds,setAttachmentIds]=useState<string[]>([]),[responseDirty,setResponseDirty]=useState(false);
 const [reviewId,setReviewId]=useState(""),[score,setScore]=useState(""),[feedback,setFeedback]=useState(""),[message,setMessage]=useState("");
 const [driveLink,setDriveLink]=useState(""),[googleUrl,setGoogleUrl]=useState(""),[pendingGoogle,setPendingGoogle]=useState("");
 const selectionVersion=useRef(0),currentPost=useRef("");
 const my=detail?.submissions.find(s=>s.student_id===session.profile.id),review=detail?.submissions.find(s=>s.student_id===reviewId);
 const locked=my?.status==="turned_in" || detail?.post.state==="archived";
 async function loadWorkspace(page=0,append=false){
  const d:Workspace=await api(`/api/classwork?class_id=${classId}&archived=${archived?1:0}&page=${page}`);
  setWorkspace(old=>append&&old?{...d,posts:[...old.posts,...d.posts]}:d);return d;
 }
 useEffect(()=>{
  let active=true;setLoading(true);setError("");setDetail(null);setForm(null);setTopic("");setFilter("all");
  if(!allowed){setLoading(false);return;}
  api(`/api/classwork?class_id=${classId}&archived=${archived?1:0}`).then(d=>{if(active)setWorkspace(d);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[classId,archived,allowed]);
 useEffect(()=>{
  const dirty=!!form||responseDirty||!!message;
  const unload=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue="";}};
  const navigate=(e:Event)=>{if(dirty&&!window.confirm("Leave the unsaved Classwork form?"))e.preventDefault();};
  window.addEventListener("beforeunload",unload);window.addEventListener("anhs-before-navigate",navigate);
  return()=>{window.removeEventListener("beforeunload",unload);window.removeEventListener("anhs-before-navigate",navigate);};
 },[form,responseDirty,message]);
 function canLeave(){return !(form||responseDirty||message)||window.confirm("Leave your unsaved changes?");}
 function applyDetail(d:Detail,keepDraft=false){
  setDetail(d);currentPost.current=d.post.id;
  const own=d.submissions.find(s=>s.student_id===session.profile.id);
  if(!keepDraft){setResponse(own?.response??"");setAnswers(own?.answers??{});setAttachmentIds(own?.attachment_ids??d.files.map(f=>f.id));setResponseDirty(false);}
 }
 async function openPost(id:string){
  if(!canLeave())return;
  const version=++selectionVersion.current;setBusy(true);setError("");setNotice("");setForm(null);setReviewId("");setMessage("");setGoogleUrl("");
  try{const d:Detail=await api("/api/classwork?id="+id);if(version!==selectionVersion.current)return;applyDetail(d);setPendingGoogle(sessionStorage.getItem("anhs-cw-google:"+id)??"");}
  catch(e){setError(e instanceof Error?e.message:"Unable to open activity.");}finally{if(version===selectionVersion.current)setBusy(false);}
 }
 async function perform(work:()=>Promise<void>){
  if(busy)return;setBusy(true);setError("");setNotice("");
  try{await work();}catch(e){setError(e instanceof Error?e.message:"Unable to save Classwork.");}finally{setBusy(false);}
 }
 useEffect(()=>{
  if(!pendingGoogle||!detail)return;
  let active=true,checking=false;const postId=detail.post.id;
  const check=async()=>{
   if(checking||!active)return;checking=true;
   try{
    const s=await api("/api/classwork/google?state_hash="+pendingGoogle);
    if(!active)return;
    if(["complete","failed"].includes(s.status)){
     sessionStorage.removeItem("anhs-cw-google:"+postId);setPendingGoogle("");setGoogleUrl("");
     if(s.status==="failed"){setError(s.error||"Google Drive did not finish connecting. Try again.");return;}
     const d:Detail=await api("/api/classwork?id="+postId);
     if(!active||currentPost.current!==postId)return;
     applyDetail(d,true);setAttachmentIds(ids=>[...new Set([...ids,...(s.attachment_ids as string[]??[])])]);setResponseDirty(true);
     setNotice("Drive files attached. Your teacher has Viewer access. Review your work, then turn it in.");void loadWorkspace();
    }
   }catch(e){if(active)setError(e instanceof Error?e.message:"Unable to check Google Drive.");}finally{checking=false;}
  };
  void check();const timer=window.setInterval(check,3000);window.addEventListener("focus",check);
  return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",check);};
 // Only the pending request and activity identity define the polling session.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[pendingGoogle,detail?.post.id]);
 async function savePost(e:FormEvent){
  e.preventDefault();if(!form)return;
  await perform(async()=>{
   const d=await api("/api/classwork",{action:"save_post",post:{...form,published_at:manilaInstant(form.published_at),due_at:manilaInstant(form.due_at)}});
   setForm(null);applyDetail(await api("/api/classwork?id="+d.post.id));await loadWorkspace();setNotice(form.state==="draft"?"Draft saved. Learners cannot see it yet.":form.published_at&&Date.parse(manilaInstant(form.published_at)!)>Date.now()?"Activity scheduled.":"Classwork published to this class.");
  });
 }
 async function saveResponse(action:"save_response"|"submit"){
  if(!detail)return;
  await perform(async()=>{
   await api("/api/classwork",{action,post_id:detail.post.id,expected_updated_at:my?.updated_at,response,answers,attachment_ids:attachmentIds});
   applyDetail(await api("/api/classwork?id="+detail.post.id));await loadWorkspace();setNotice(action==="submit"?"Your work has been turned in.":"Your response was saved as a draft.");
  });
 }
 function editPost(p:ClassworkPost){
  setForm({...p,state:p.state==="draft"?"draft":"published",published_at:manilaInput(p.published_at),due_at:manilaInput(p.due_at),max_score:p.max_score==null?"":String(p.max_score),expected_updated_at:p.updated_at});setNotice("");
 }
 function chooseReview(id:string){
  if(message&&!window.confirm("Discard your unsent message?"))return;
  const s=detail?.submissions.find(x=>x.student_id===id);setReviewId(id);setScore(s?.score==null?"":String(s.score));setFeedback(s?.feedback??"");setMessage("");
 }
 async function returnWork(e:FormEvent){
  e.preventDefault();if(!detail||!review)return;
  await perform(async()=>{await api("/api/classwork",{action:"return",post_id:detail.post.id,student_id:reviewId,score,feedback,expected_updated_at:review.updated_at});
   const d=await api("/api/classwork?id="+detail.post.id);applyDetail(d);await loadWorkspace();setNotice("Work returned. The learner can now view your score and feedback.");});
 }
 async function sendComment(e:FormEvent){
  e.preventDefault();if(!detail)return;
  await perform(async()=>{await api("/api/classwork",{action:"comment",post_id:detail.post.id,student_id:student?session.profile.id:reviewId,message});setMessage("");applyDetail(await api("/api/classwork?id="+detail.post.id),responseDirty);});
 }
 async function connectDrive(){
  if(!detail)return;
  await perform(async()=>{
   await api("/api/classwork",{action:"save_response",post_id:detail.post.id,expected_updated_at:my?.updated_at,response,answers,attachment_ids:attachmentIds});
   applyDetail(await api("/api/classwork?id="+detail.post.id));
   const d=await api("/api/classwork/google",{action:"start",post_id:detail.post.id,link:driveLink});
   sessionStorage.setItem("anhs-cw-google:"+detail.post.id,d.state_hash);setPendingGoogle(d.state_hash);setGoogleUrl(d.url);
  });
 }
 function exportGrades(){
  if(!detail)return;
  const rows=[["Student","Activity","Status","Submitted (Philippine time)","Score","Maximum","Feedback"],...detail.roster.map(l=>{const s=detail.submissions.find(s=>s.student_id===l.id);return[l.full_name,detail.post.title,workStatus(detail.post,s),s?.submitted_at?stamp(s.submitted_at):"",s?.score??"",detail.post.max_score??"",s?.feedback??""];})];
  const url=URL.createObjectURL(new Blob(["\ufeff"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="ANHS-Classwork.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 if(!allowed)return <div className={styles.card}><h1>Classwork</h1><p>Classwork is available to learners, subject teachers and the school administrator.</p></div>;
 const topics=[...new Set((workspace?.posts??[]).map(p=>p.topic).filter(Boolean))];
 const posts=(workspace?.posts??[]).filter(p=>{
  const s=workspace?.my_submissions.find(s=>s.post_id===p.id),status=workStatus(p,s);
  return (!topic||p.topic===topic)&&(!query||`${p.title} ${p.subject} ${p.topic}`.toLowerCase().includes(query.toLowerCase()))
   &&(filter==="all"||filter==="missing"&&status==="Missing"||filter==="returned"&&status==="Returned"||filter==="assigned"&&["Assigned","Draft"].includes(status));
 });
 const threadStudent=student?session.profile.id:reviewId,thread=detail?.comments.filter(c=>c.student_id===threadStudent)??[];
 const discussion=()=> <section className={styles.discussion} aria-label="Private comments">
  <h3><MessageCircle size={18}/> Private comments</h3><p className={styles.meta}>Visible to this learner and the class teachers.</p>
  {thread.length===0?<p className={styles.muted}>Ask a question or leave a note for your teacher.</p>:thread.map(c=><div className={styles.comment} key={c.id}><strong>{c.author_name}</strong><time>{stamp(c.created_at)}</time><p>{c.message}</p></div>)}
  <form onSubmit={sendComment}><label className={styles.field}>Message<textarea maxLength={5000} rows={3} value={message} onChange={e=>setMessage(e.target.value)} required/></label><button className={styles.secondary} disabled={busy||!message.trim()}>Send private comment</button></form>
 </section>;
 return <div className={styles.page}>
  <header className={styles.hero}><div><span className={styles.eyebrow}><BookOpen size={17}/> {student?"MY LEARNING":"TEACHING & LEARNING"}</span><h1>Classwork</h1><p>{student?"Your activities, learning materials and teacher feedback, together.":"Plan class activities, follow submissions and give each learner a clear next step."}</p></div>
   {!student&&phoneScanner&&<a className={styles.secondary} href="/portal/classwork/paper-quiz" onClick={e=>{if(!canLeave())e.preventDefault();}}>Paper Assessment Scanner</a>}
   {!student&&<button className={styles.primary} disabled={busy||!workspace?.classes.length} onClick={()=>{if(canLeave()){setForm(emptyPost(classId||workspace?.classes[0]?.id));setDetail(null);setError("");setNotice("");}}}><Plus size={18}/> Create classwork</button>}
  </header>
  {error&&<div className={styles.error} role="alert">{error}<button aria-label="Dismiss error" onClick={()=>setError("")}><X size={16}/></button></div>}
  {notice&&<div className={styles.success} role="status"><CheckCircle2 size={18}/>{notice}</div>}
  <div className={styles.layout}>
   <aside className={styles.sidebar} aria-label="Class filters"><h2>Your classes</h2><button className={!classId?styles.activeClass:styles.classButton} disabled={busy} onClick={()=>{if(canLeave()){setClassId("");setResponseDirty(false);}}}>All classes<span>{workspace?.classes.length??0} teaching assignments</span></button>
    {workspace?.classes.map(c=><button key={c.id} disabled={busy} className={classId===c.id?styles.activeClass:styles.classButton} onClick={()=>{if(canLeave()){setClassId(c.id);setResponseDirty(false);}}}><strong>{c.subject}</strong><span>Grade {c.grade_level} · {c.section}</span>{c.major&&<span>{c.major}</span>}</button>)}
    {!student&&<label className={styles.checkbox}><input type="checkbox" checked={archived} disabled={busy} onChange={e=>{if(canLeave())setArchived(e.target.checked);}}/> Archived classwork</label>}
    <div className={styles.sideNote}><FolderOpen size={20}/><p>Attachments stay in Google Drive. The portal keeps links and learning records.</p></div>
   </aside>
   <main className={styles.main} aria-busy={loading||busy}>
    {loading?<div className={styles.skeleton} role="status" aria-label="Loading Classwork"><span/><span/><span/></div>:form?<form className={styles.card} onSubmit={savePost}>
     <div className={styles.cardHead}><div><span className={styles.eyebrow}>PREPARE A LESSON</span><h2>{form.id?"Edit classwork":"New classwork"}</h2></div><button type="button" className={styles.quiet} disabled={busy} onClick={()=>{if(canLeave())setForm(null);}}>Cancel</button></div>
     <div className={styles.formGrid}>
      <label className={`${styles.field} ${styles.wide}`}>Class<select value={form.assignment_id} disabled={busy||!!form.id} required onChange={e=>setForm({...form,assignment_id:e.target.value})}>{workspace?.classes.map(c=><option value={c.id} key={c.id}>{classLabel(c)}</option>)}</select></label>
      <label className={styles.field}>Type<select value={form.kind} onChange={e=>{const kind=e.target.value as PostForm["kind"];setForm({...form,kind,questions:kind==="quiz"?(form.questions.length?form.questions:[newQuestion()]):[]});}}><option value="assignment">Assignment / activity</option><option value="quiz">Quiz</option><option value="question">Question</option><option value="material">Learning material</option></select></label>
      <label className={styles.field}>Topic<input maxLength={100} placeholder="e.g. Computer assembly" value={form.topic} onChange={e=>setForm({...form,topic:e.target.value})}/></label>
      <label className={`${styles.field} ${styles.wide}`}>Title<input maxLength={180} required value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
      <label className={`${styles.field} ${styles.wide}`}>Instructions<textarea rows={6} maxLength={20000} value={form.instructions} onChange={e=>setForm({...form,instructions:e.target.value})}/></label>
      {form.kind!=="material"&&<><label className={styles.field}>Due date and time · Philippines<input type="datetime-local" value={form.due_at} onChange={e=>setForm({...form,due_at:e.target.value})}/><small>Leave blank for no deadline. Late work remains open.</small></label><label className={styles.field}>Maximum points<input type="number" min="0.01" max="10000" step="0.01" readOnly={form.kind==="quiz"} value={form.kind==="quiz"?form.questions.reduce((n,q)=>n+Number(q.points),0):form.max_score} onChange={e=>setForm({...form,max_score:e.target.value})}/><small>{form.kind==="quiz"?"Calculated from the question points.":"Leave blank for ungraded work."}</small></label></>}
      <label className={styles.field}>Visibility<select value={form.state} onChange={e=>setForm({...form,state:e.target.value as PostForm["state"]})}><option value="published">Publish to class</option><option value="draft">Save draft</option></select></label>
      <label className={styles.field}>Publish at · Philippines<input type="datetime-local" value={form.published_at} onChange={e=>setForm({...form,published_at:e.target.value})}/><small>Leave blank to publish immediately. Future dates schedule the activity.</small></label>
     </div>
     {form.kind==="quiz"&&<section className={styles.section}><h3>Quiz questions</h3><p className={styles.muted}>Answer keys stay private. Multiple-choice keys suggest a score for your review; you return the final score.</p>
      {form.questions.map((q,index)=><fieldset className={styles.question} key={index}><legend>Question {index+1}</legend><div className={styles.row}><label className={styles.field}>Type<select value={q.type} onChange={e=>setForm({...form,questions:form.questions.map((x,i)=>i===index?{...x,type:e.target.value as QuizQuestion["type"],correct_index:null}:x)})}><option value="multiple_choice">Multiple choice</option><option value="short_answer">Short answer</option></select></label><label className={styles.field}>Points<input type="number" min="0.01" max="1000" step="0.01" value={q.points} onChange={e=>setForm({...form,questions:form.questions.map((x,i)=>i===index?{...x,points:Number(e.target.value)}:x)})}/></label><button type="button" className={styles.quiet} aria-label={`Remove question ${index+1}`} onClick={()=>setForm({...form,questions:form.questions.filter((_,i)=>i!==index)})}><X size={16}/> Remove</button></div>
       <label className={styles.field}>Question<textarea maxLength={2000} rows={3} required value={q.prompt} onChange={e=>setForm({...form,questions:form.questions.map((x,i)=>i===index?{...x,prompt:e.target.value}:x)})}/></label>
       {q.type==="multiple_choice"&&<><label className={styles.field}>Choices · one per line<textarea rows={4} value={q.options.join("\n")} onChange={e=>setForm({...form,questions:form.questions.map((x,i)=>i===index?{...x,options:e.target.value.split("\n"),correct_index:null}:x)})}/><small>Two to six choices.</small></label><label className={styles.field}>Correct answer<select value={q.correct_index??""} onChange={e=>setForm({...form,questions:form.questions.map((x,i)=>i===index?{...x,correct_index:e.target.value===""?null:Number(e.target.value)}:x)})}><option value="">I will grade this question</option>{q.options.map((o,i)=><option value={i} key={i}>{i+1}. {o||"Empty choice"}</option>)}</select></label></>}
      </fieldset>)}<button type="button" className={styles.secondary} disabled={form.questions.length>=30} onClick={()=>setForm({...form,questions:[...form.questions,newQuestion()]})}><Plus size={16}/> Add question</button>
     </section>}
     <section className={styles.section}><h3>Learning links</h3><p className={styles.muted}>In Google Drive, grant Viewer access to the students or school group who need the file before publishing. Classwork saves the link and leaves Google sharing settings as they are. Students sign in to the portal with their LRN and may need to use their school Google account to open a restricted file.</p>
      {form.resources.map((r,i)=><div className={styles.resourceForm} key={i}><label className={styles.field}>Link name<input maxLength={180} required value={r.name} onChange={e=>setForm({...form,resources:form.resources.map((x,n)=>n===i?{...x,name:e.target.value}:x)})}/></label><label className={styles.field}>HTTPS link<input type="url" required maxLength={2000} value={r.url} onChange={e=>setForm({...form,resources:form.resources.map((x,n)=>n===i?{...x,url:e.target.value}:x)})}/></label><button className={styles.quiet} type="button" aria-label={`Remove link ${i+1}`} onClick={()=>setForm({...form,resources:form.resources.filter((_,n)=>n!==i)})}><X size={18}/></button></div>)}
      <button className={styles.secondary} type="button" disabled={form.resources.length>=10} onClick={()=>setForm({...form,resources:[...form.resources,{name:"",url:""}]})}><Plus size={16}/> Add link</button>
      <DriveResources disabled={busy || form.resources.length >= 10} onAdd={resource => setForm(current =>
       current && current.resources.length < 10 ? {...current,resources:[...current.resources,resource]} : current
      )}/>
     </section><div className={styles.actions}><button className={styles.primary} disabled={busy}><Save size={17}/>{busy?"Saving…":form.state==="draft"?"Save draft":"Save and publish"}</button><span className={styles.meta}>Classwork scores remain separate from official term grades.</span></div>
    </form>:detail?<>
     <button className={styles.back} disabled={busy} onClick={()=>{if(canLeave()){setDetail(null);currentPost.current="";setResponseDirty(false);setMessage("");}}}>All classwork</button>
     <article className={styles.card}><div className={styles.cardHead}><div><span className={styles.eyebrow}>{detail.post.kind} · {detail.post.subject}</span><h2>{detail.post.title}</h2><p className={styles.muted}>Grade {detail.post.grade_level} · {detail.post.section} · {detail.post.teacher_name}</p></div><span className={styles.badge}>{student?workStatus(detail.post,my):detail.post.state==="published"&&Date.parse(detail.post.published_at)>Date.now()?"Scheduled":detail.post.state}</span></div>
      <div className={styles.postMeta}><span>{stamp(detail.post.due_at)}</span>{detail.post.max_score!==null&&<span>{detail.post.max_score} points</span>}{detail.post.topic&&<span>{detail.post.topic}</span>}</div>
      <p className={styles.instructions}>{detail.post.instructions||"Follow your teacher’s instructions for this activity."}</p>
      {!!detail.post.resources.length&&<div className={styles.links}>{detail.post.resources.map((l,i)=><a href={l.url} target="_blank" rel="noopener noreferrer" key={i}><FileText size={20}/><span>{l.name}<small>Open learning material</small></span></a>)}</div>}
      {!student&&<div className={styles.actions}><button className={styles.secondary} disabled={busy||detail.post.state==="archived"} onClick={()=>editPost(detail.post)}>Edit classwork</button><button className={styles.quiet} disabled={busy||detail.post.state==="archived"} onClick={()=>{if(window.confirm("Archive this activity? Learners will no longer see it in Classwork."))void perform(async()=>{await api("/api/classwork",{action:"archive",post_id:detail.post.id,expected_updated_at:detail.post.updated_at});setDetail(null);await loadWorkspace();setNotice("Classwork archived.");});}}>Archive</button></div>}
     </article>
     {student&&detail.post.kind!=="material"&&<section className={styles.card}><div className={styles.cardHead}><h2>Your work</h2><span className={styles.badge}>{workStatus(detail.post,my)}</span></div>
      {my?.status==="returned"&&<div className={styles.returned}><strong>{my.score===null?"Returned for your review":`${my.score} / ${detail.post.max_score} points`}</strong><p>{my.feedback||"Your teacher has returned this activity."}</p></div>}
      <label className={styles.field}>Your response<textarea rows={6} maxLength={20000} disabled={locked||busy} value={response} onChange={e=>{setResponse(e.target.value);setResponseDirty(true);}} placeholder="Write your answer or explain your work…"/></label>
      {detail.post.questions.map((q,i)=><fieldset className={styles.question} key={i} disabled={locked||busy}><legend>{i+1}. {q.prompt} <span className={styles.meta}>({q.points} points)</span></legend>{q.type==="multiple_choice"?q.options.map((o,n)=><label className={styles.choice} key={n}><input type="radio" name={`question-${i}`} checked={answers[String(i)]===n} onChange={()=>{setAnswers({...answers,[i]:n});setResponseDirty(true);}}/>{o}</label>):<textarea aria-label={`Answer to question ${i+1}`} rows={3} maxLength={5000} value={answers[i]??""} onChange={e=>{setAnswers({...answers,[i]:e.target.value});setResponseDirty(true);}}/>}</fieldset>)}
      <div className={styles.section}><h3><FolderOpen size={18}/> Google Drive attachments</h3><p className={styles.muted}>Choose a file from your own Drive. We grant your assigned teacher Viewer access and check it again when you turn in. You keep ownership of your files.</p>
       {detail.files.map(f=><div className={styles.attachment} key={f.id}><label className={styles.checkbox}><input type="checkbox" checked={attachmentIds.includes(f.id)} disabled={locked||busy} onChange={e=>{setAttachmentIds(ids=>e.target.checked?[...ids,f.id]:ids.filter(id=>id!==f.id));setResponseDirty(true);}}/><span>{f.name}<small>{f.verified_at?"Teacher access checked "+stamp(f.verified_at):"Access needs verification"}</small></span></label><a href={f.url} target="_blank" rel="noopener noreferrer">Open</a></div>)}
       {!locked&&(workspace?.google_ready?<><label className={styles.field}>Drive file link · optional<input type="url" maxLength={2000} disabled={busy} value={driveLink} onChange={e=>setDriveLink(e.target.value)} placeholder="Paste a Drive link, then confirm the file in Google"/></label><div className={styles.actions}><button className={styles.secondary} disabled={busy||!!pendingGoogle} onClick={connectDrive}><FolderOpen size={17}/> Attach from Google Drive</button>{workspace.google_email&&<span className={styles.meta}>Connected: {workspace.google_email}</span>}</div></>:<p className={styles.setup}>Google Drive is awaiting school setup. You can save or turn in a typed response now.</p>)}
       {googleUrl&&<div className={styles.googlePrompt}><a className={styles.primary} href={googleUrl} target="_blank" rel="noopener noreferrer">Open Google Drive</a><p>Continue in your browser, choose your files, then return here. Your response has been saved.</p></div>}
       {pendingGoogle&&<div><p className={styles.meta} role="status">Waiting for your Google Drive selection… Return to this activity after choosing your files.</p><button className={styles.quiet} disabled={busy} onClick={()=>void perform(async()=>{await api("/api/classwork/google",{action:"cancel",post_id:detail.post.id,state_hash:pendingGoogle});setPendingGoogle("");setGoogleUrl("");sessionStorage.removeItem("anhs-cw-google:"+detail.post.id);})}>Cancel Google selection</button></div>}
       {workspace?.google_email&&!locked&&<button className={styles.quiet} disabled={busy} onClick={()=>{if(window.confirm("Disconnect Google Drive? Existing links remain, and you will need to reconnect to verify future submissions."))void perform(async()=>{await api("/api/classwork/google",{action:"disconnect",post_id:detail.post.id});setPendingGoogle("");setGoogleUrl("");sessionStorage.removeItem("anhs-cw-google:"+detail.post.id);await loadWorkspace();setNotice("Google Drive disconnected.");});}}>Disconnect Google Drive</button>}
      </div>
      <div className={styles.actions}>{locked?<button className={styles.secondary} disabled={busy} onClick={()=>void perform(async()=>{await api("/api/classwork",{action:"unsubmit",post_id:detail.post.id,expected_updated_at:my?.updated_at});applyDetail(await api("/api/classwork?id="+detail.post.id));await loadWorkspace();setNotice("Work unsubmitted. You can edit and turn it in again.");})}>Unsubmit</button>:<><button className={styles.primary} disabled={busy||!!pendingGoogle} onClick={()=>saveResponse("submit")}><CheckCircle2 size={17}/>{busy?"Saving…":my?.status==="returned"?"Turn in again":"Turn in"}</button><button className={styles.secondary} disabled={busy} onClick={()=>saveResponse("save_response")}><Save size={17}/> Save draft</button></>}</div>
      {discussion()}
     </section>}
     {student&&detail.post.kind==="material"&&<section className={styles.card}>{discussion()}</section>}
     {!student&&<section className={styles.card}><div className={styles.cardHead}><div><h2>{detail.post.kind==="material"?"Private discussions":"Student work"}</h2><p className={styles.muted}>{detail.submissions.filter(s=>s.status==="turned_in").length} awaiting review · {detail.submissions.filter(s=>s.status==="returned").length} returned · {detail.roster.filter(l=>!detail.submissions.some(s=>s.student_id===l.id&&s.status!=="draft")).length} awaiting submission</p></div><button className={styles.secondary} onClick={exportGrades}><FileDown size={17}/> Export CSV</button></div>
      <div className={styles.roster}>{detail.roster.map(l=>{const s=detail.submissions.find(s=>s.student_id===l.id);return <button key={l.id} className={reviewId===l.id?styles.selectedLearner:styles.learner} disabled={busy} onClick={()=>chooseReview(l.id)}><span>{l.full_name}<small>{workStatus(detail.post,s)}</small></span><strong>{s?.score==null?"—":`${s.score} / ${detail.post.max_score}`}</strong></button>;})}{!detail.roster.length&&<p className={styles.muted}>No active learners are enrolled in this class.</p>}</div>
      {reviewId&&<div className={styles.review}><h3>{detail.roster.find(l=>l.id===reviewId)?.full_name}</h3>{review?<><p className={styles.meta}>Last turned in: {review.submitted_at?stamp(review.submitted_at):"Not yet turned in"}</p><p className={styles.instructions}>{review.response||"No written response."}</p>{detail.post.questions.map((q,i)=><div className={styles.answer} key={i}><strong>{i+1}. {q.prompt}</strong><p>{q.type==="multiple_choice"?q.options[Number(review.answers[i])]??"Not answered":review.answers[i]??"Not answered"}</p>{q.correct_index!==null&&q.correct_index!==undefined&&<small>Answer key: {q.options[q.correct_index]}</small>}</div>)}
       <div className={styles.links}>{review.attachments.map(f=><a href={f.url} target="_blank" rel="noopener noreferrer" key={f.id}><FileText size={19}/><span>{f.name}<small>Open in Google Drive</small></span></a>)}</div>
       {review.status!=="draft"&&<form onSubmit={returnWork} className={styles.section}>{review.suggested_score!==null&&<p className={styles.setup}>Suggested quiz score: {review.suggested_score} / {detail.post.max_score}. Review the answers before returning.</p>}<div className={styles.formGrid}><label className={styles.field}>Score{detail.post.max_score!==null?` / ${detail.post.max_score}`:" · ungraded"}<input type="number" min="0" max={detail.post.max_score??0} step="0.01" disabled={busy||detail.post.max_score===null} value={score} onChange={e=>setScore(e.target.value)}/><small>Leave blank to return for revision.</small></label><label className={`${styles.field} ${styles.wide}`}>Feedback<textarea rows={4} maxLength={8000} value={feedback} onChange={e=>setFeedback(e.target.value)}/></label></div><button className={styles.primary} disabled={busy}>Return work and feedback</button></form>}
      </>:<p className={styles.muted}>This learner has not started a submission. You can leave a private reminder below.</p>}{discussion()}</div>}
     </section>}
    </>:<>
     <div className={styles.toolbar}><label className={styles.search}>Search classwork<input type="search" maxLength={180} placeholder="Title, topic or subject" value={query} onChange={e=>setQuery(e.target.value)}/></label><label className={styles.field}>Topic<select value={topic} onChange={e=>setTopic(e.target.value)}><option value="">All topics</option>{topics.map(t=><option key={t}>{t}</option>)}</select></label>{student&&<label className={styles.field}>Status<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All work</option><option value="assigned">To do</option><option value="missing">Missing</option><option value="returned">Returned</option></select></label>}</div>
     {posts.length?<div className={styles.postList}>{posts.map(p=>{const s=workspace?.my_submissions.find(s=>s.post_id===p.id);return <button className={styles.postCard} key={p.id} disabled={busy} onClick={()=>openPost(p.id)}><span className={styles.postIcon}>{p.kind==="material"?<BookOpen size={24}/>:<ClipboardList size={24}/>}</span><span className={styles.postBody}><small>{p.subject} · Grade {p.grade_level} – {p.section}</small><strong>{p.title}</strong><span>{p.topic||p.kind} · {p.kind==="material"?"Learning material":stamp(p.due_at)}</span></span><span className={styles.badge}>{student?workStatus(p,s):p.state==="published"&&Date.parse(p.published_at)>Date.now()?"Scheduled":p.state==="published"?"Published":p.state==="draft"?"Draft":"Archived"}</span></button>;})}</div>:<div className={styles.empty}><BookOpen size={35}/><h2>{query||topic||filter!=="all"?"No matching classwork":workspace?.classes.length?"Your classwork starts here":"No classes assigned yet"}</h2><p>{query||topic||filter!=="all"?"Try another topic, status or search.":student?"Activities will appear here when your subject teachers publish them.":workspace?.classes.length?"Create an activity, ask a question or share a learning material with your class.":"Your active teaching assignments will appear here once assigned in the portal."}</p></div>}
     {workspace?.hasMore&&<button className={styles.secondary} disabled={busy} onClick={()=>void perform(async()=>{await loadWorkspace(workspace.page+1,true);})}>Load more classwork</button>}
    </>}
   </main>
  </div>
 </div>;
}
