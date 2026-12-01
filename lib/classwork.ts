export type ClassworkKind = "assignment" | "quiz" | "question" | "material";
export type QuizQuestion = { type: "multiple_choice" | "short_answer"; prompt: string; points: number; options: string[]; correct_index: number | null };
export type ClassworkPost = {
 id: string; assignment_id: string; title: string; instructions: string; topic: string; kind: ClassworkKind;
 state: "draft" | "published" | "archived"; published_at: string; due_at: string | null; max_score: number | null;
 resources: { name: string; url: string }[]; questions: QuizQuestion[]; subject: string; section: string; grade_level: number;
 teacher_name: string; major: string | null; created_at: string; updated_at: string;
};
export type DriveAttachment = { id: string; file_id: string; name: string; mime_type: string; url: string; verified_at: string | null };
export type ClassworkSubmission = {
 id: string; post_id: string; student_id: string; student_name: string; response: string; answers: Record<string,string | number>;
 attachment_ids: string[]; attachments: DriveAttachment[]; status: "draft" | "turned_in" | "returned";
 submitted_at: string | null; returned_at: string | null; score: number | null; suggested_score: number | null; feedback: string; updated_at: string;
};
export type TeachingClass = { id: string; subject: string; section: string; grade_level: number; major: string | null; teacher_name: string; year: string };
export function record(value: unknown): Record<string,unknown> {
 if (!value || typeof value!=="object" || Array.isArray(value)) throw new Error("Invalid form data.");
 return value as Record<string,unknown>;
}
export function cwText(value: unknown, label: string, max: number, required=false): string {
 if (value==null && !required) return "";
 if (typeof value!=="string" || value.length>max || (required && !value.trim())) throw new Error(`${label}${required ? " is required and" : ""} must be under ${max+1} characters.`);
 return value.trim();
}
export function cwId(value: unknown): string {
 if(typeof value!=="string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new Error("Choose a valid record.");
 return value;
}
export function cwNumber(value: unknown,max=10000): number | null {
 if(value==="" || value===null || value===undefined)return null;
 if(typeof value==="boolean" || !["number","string"].includes(typeof value) || !Number.isFinite(Number(value)) || Number(value)<0 || Number(value)>max)throw new Error("Enter valid points.");
 return Number(value);
}
export function httpsLink(value:unknown):string {
 const s=cwText(value,"Link",2000,true);
 try {const u=new URL(s);if(u.protocol==="https:" && !u.username && !u.password && !/\s/.test(s))return u.href;}catch{/* Use one validation message. */}
 throw new Error("Use an HTTPS link without a username or password.");
}
export function driveFileId(value:unknown):string {
 const raw=cwText(value,"Google Drive link",2000,true);
 if(/^[a-zA-Z0-9_-]{10,200}$/.test(raw))return raw;
 let u:URL;try{u=new URL(raw);}catch{throw new Error("Paste a valid Google Drive file link.");}
 if(u.protocol!=="https:" || !["drive.google.com","docs.google.com"].includes(u.hostname) || u.username || u.password)throw new Error("Paste a Google Drive or Google Docs file link.");
 const id=u.pathname.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] ?? u.searchParams.get("id") ?? "";
 if(!/^[a-zA-Z0-9_-]{10,200}$/.test(id))throw new Error("Use a link to one file, rather than a Drive folder.");
 return id;
}
export function driveResourceUrl(value: unknown): string {
 const url = new URL(httpsLink(value));
 const filePath = /^\/file\/(?:u\/\d+\/)?d\/[\w-]{10,200}(?:\/|$)/;
 const docsPath = /^\/(?:document|spreadsheets|presentation|drawings|forms)\/(?:u\/\d+\/)?d\/[\w-]{10,200}(?:\/|$)/;
 const openLink = /^\/(?:open|uc)$/.test(url.pathname) && /^[\w-]{10,200}$/.test(url.searchParams.get("id") ?? "");
 if (url.port || !((url.hostname === "drive.google.com" && (filePath.test(url.pathname) || openLink)) ||
     (url.hostname === "docs.google.com" && docsPath.test(url.pathname)))) {
  throw new Error("Paste the HTTPS sharing link for a Google Drive file.");
 }
 return url.href;
}
export function instant(value:unknown):string|null {
 if(value==null||value==="")return null;
 if(typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value)))throw new Error("Choose a valid date and time.");
 return new Date(value).toISOString();
}
/** datetime-local fields are explicitly Philippine time on every device. */
export function manilaInstant(value:string):string|null {
 return value ? instant(value+":00+08:00") : null;
}
export function manilaInput(value:string|null):string {
 if(!value)return "";
 return new Date(Date.parse(value)+8*3600000).toISOString().slice(0,16);
}
export function validatePost(value:unknown) {
 const v=record(value),kind=String(v.kind) as ClassworkKind;
 if(!["assignment","quiz","question","material"].includes(kind)||!["draft","published"].includes(String(v.state)))throw new Error("Choose a valid classwork type and status.");
 const resources=v.resources??[],questions=v.questions??[];
 if(!Array.isArray(resources)||resources.length>10 || !Array.isArray(questions)||questions.length>30)throw new Error("Use up to ten links and thirty quiz questions.");
 const quiz:QuizQuestion[]=kind!=="quiz"?[]:questions.map(raw=>{
  const q=record(raw),type=String(q.type);
  if(!["multiple_choice","short_answer"].includes(type))throw new Error("Choose a valid question type.");
  const points=cwNumber(q.points,1000);if(!points)throw new Error("Each question needs points greater than zero.");
  const options=type==="multiple_choice"?q.options:[];
  if(!Array.isArray(options) || (type==="multiple_choice"&&(options.length<2||options.length>6)))throw new Error("Use two to six choices.");
  const key=type==="multiple_choice"?cwNumber(q.correct_index,5):null;
  if(key!==null&&(!Number.isInteger(key)||key>=options.length))throw new Error("Choose a valid correct answer.");
  return {type:type as QuizQuestion["type"],prompt:cwText(q.prompt,"Question",2000,true),points,options:options.map(x=>cwText(x,"Choice",1000,true)),correct_index:key};
 });
 if(kind==="quiz"&&!quiz.length)throw new Error("Add a quiz question.");
 const max=kind==="material"?null:kind==="quiz"?quiz.reduce((a,q)=>a+q.points,0):cwNumber(v.max_score);
 if(max!==null&&(max<=0||max>10000))throw new Error("Maximum points must be greater than zero and at most 10000.");
 return {id:v.id?cwId(v.id):undefined,expected_updated_at:v.id?cwText(v.expected_updated_at,"Saved version",64,true):undefined,
  assignment_id:cwId(v.assignment_id),kind,title:cwText(v.title,"Title",180,true),instructions:cwText(v.instructions,"Instructions",20000),
  topic:cwText(v.topic,"Topic",100),state:String(v.state),published_at:instant(v.published_at),due_at:kind==="material"?null:instant(v.due_at),max_score:max,
  resources:resources.map(x=>{const r=record(x);return{name:cwText(r.name,"Link name",180,true),url:httpsLink(r.url)};}),questions:quiz};
}
export function validateResponse(value:unknown) {
 const v=record(value),answer=record(v.answers??{}),ids=v.attachment_ids??[];
 if(!Array.isArray(ids)||ids.length>10||new Set(ids).size!==ids.length)throw new Error("Choose up to ten different attachments.");
 const answers:Record<string,string|number>={};
 for(const [key,a] of Object.entries(answer)){
  if(!/^([0-9]|[12][0-9])$/.test(key))throw new Error("Invalid quiz answer.");
  if(typeof a==="number"&&Number.isInteger(a)&&a>=0&&a<=5)answers[key]=a;
  else if(typeof a==="string"&&a.length<=5000)answers[key]=a.trim();
  else throw new Error("Check your quiz answers.");
 }
 return {post_id:cwId(v.post_id),expected_updated_at:v.expected_updated_at?cwText(v.expected_updated_at,"Saved version",64,true):null,
  response:cwText(v.response,"Response",20000),answers,attachment_ids:ids.map(cwId)};
}
export function workStatus(post:Pick<ClassworkPost,"due_at"|"kind">,submission?:ClassworkSubmission|null,now=Date.now()):string {
 if(post.kind==="material")return "Material";
 if(submission?.status==="returned")return "Returned";
 if(submission?.status==="turned_in")return post.due_at&&submission.submitted_at&&Date.parse(submission.submitted_at)>Date.parse(post.due_at)?"Turned in late":"Turned in";
 if(post.due_at&&Date.parse(post.due_at)<now)return "Missing";
 return submission?"Draft":"Assigned";
}
