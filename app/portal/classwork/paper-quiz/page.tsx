"use client";

import { useRef, useState } from "react";
import { usePortal } from "@/components/portal/portal-shell";
import { choices, maxItems, assessmentTypes, validItemCount, readSheet, sheetMarkup, type Point, type AssessmentType } from "@/lib/paper-quiz";
import styles from "./scanner.module.css";
import { usePhoneScanner } from "@/lib/use-phone-scanner";

const dots = ["top left", "top right", "bottom right", "bottom left"];

export default function PaperQuiz() {
  const { session } = usePortal();
  const phone = usePhoneScanner();
  const [assessment, setAssessment] = useState<AssessmentType>("Quiz");
  const [itemText, setItemText] = useState("20");
  const count = Number(itemText);
  const countValid = validItemCount(count);
  const printable = countValid ? '<!doctype html><title>ANHS answer sheet</title><style>@page{margin:10mm}body{margin:0}svg{display:block;margin:auto;width:100%;height:245mm}</style>'+sheetMarkup(count,assessment) : "";
  const [keyText, setKeyText] = useState("");
  const key = keyText.toUpperCase().replace(/[\s,]/g, "");
  const valid = /^[A-D]+$/.test(key) && countValid && key.length === count;
  const [photo, setPhoto] = useState("");
  const [points, setPoints] = useState<Point[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const pixels = useRef<ImageData | null>(null);
  const revision = useRef(0);
  const frame = useRef<HTMLIFrameElement>(null);
  if (!["teacher","administrator"].includes(session.profile.role)) return <main><h1>Teacher access required</h1></main>;

  if (phone === null) return <main className={styles.page}><p>Checking device…</p></main>;
  if (!phone) return <main className={styles.page}><a href="/portal/classwork">Back to Classwork</a><h1>Available on mobile phones only</h1><p>Open the ANHS portal on your Android phone or iPhone to prepare and scan paper assessments.</p></main>;

  function clearPhoto() { ++revision.current; pixels.current=null; setPhoto(""); resetMarks(); }
  function changeCount(value: string) { setItemText(value); setKeyText(""); clearPhoto(); }
  function downloadSheet() {
    if (!countValid) return;
    const url=URL.createObjectURL(new Blob([sheetMarkup(count,assessment)],{type:"image/svg+xml"}));
    const link=document.createElement("a"); link.href=url; link.download="ANHS-"+assessment.toLowerCase().replace(/ /g,"-")+"-"+count+"-items.svg"; link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function resetMarks() { setPoints([]); setAnswers([]); setConfirmed(false); setError(""); }
  async function loadPhoto(file?: File) {
    if (!file) return;
    const version = ++revision.current;
    resetMarks(); setPhoto(""); pixels.current=null;
    const url=URL.createObjectURL(file);
    try {
      const img=new Image(); img.src=url; await img.decode();
      if(version!==revision.current) return;
      const scale=Math.min(1,2400/Math.max(img.width,img.height));
      const canvas=document.createElement("canvas");
      canvas.width=Math.round(img.width*scale); canvas.height=Math.round(img.height*scale);
      const ctx=canvas.getContext("2d");
      if(!ctx) throw new Error();
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      pixels.current=ctx.getImageData(0,0,canvas.width,canvas.height);
      setPhoto(canvas.toDataURL("image/jpeg",0.87));
    } catch { if(version===revision.current) setError("This photo could not be opened. Try a JPG or PNG."); }
    finally { URL.revokeObjectURL(url); }
  }
  function align(event: React.MouseEvent<HTMLImageElement>) {
    const image=pixels.current;
    if(!valid || !image || points.length>=4) return;
    const bounds=event.currentTarget.getBoundingClientRect();
    const next=[...points,{x:(event.clientX-bounds.left)/bounds.width*image.width,y:(event.clientY-bounds.top)/bounds.height*image.height}];
    setPoints(next);
    if(next.length===4) {
      try { setAnswers(readSheet(image,next,key.length)); }
      catch(e) { resetMarks(); setError(e instanceof Error?e.message:"Please align the sheet again."); }
    }
  }
  return <main className={styles.page}>
    <a href="/portal/classwork">Back to Classwork</a>
    <h1>Paper Assessment Scanner</h1>
    <p>Set up an assessment, print its answer sheet, then scan and review each learner’s answers.</p>
    <section><h2>1. Create assessment</h2>
      <label>Assessment type<select value={assessment} onChange={e=>{setAssessment(e.target.value as AssessmentType);clearPhoto();}}>{assessmentTypes.map(type=><option key={type}>{type}</option>)}</select></label>
      <label>Number of items<input type="number" inputMode="numeric" min={1} max={maxItems} step={1} value={itemText} onChange={e=>changeCount(e.target.value)}/></label>
      <div className={styles.presets}>{[10,20,25,30,40,50,75,100].map(n=><button type="button" key={n} aria-pressed={count===n} onClick={()=>{if(count!==n)changeCount(String(n));}}>{n}</button>)}</div>
      {!countValid&&<p role="alert">Choose a whole number from 1 to 100.</p>}
      <p>Four choices (A–D). Print or download a new sheet matching the selected item count. Use the same layout for every learner.</p>
      <button disabled={!countValid} onClick={()=>frame.current?.contentWindow?.print()}>Print answer sheet</button>
      <button disabled={!countValid} onClick={downloadSheet}>Download answer sheet (SVG)</button>
      <iframe ref={frame} srcDoc={printable} title="Printable blank quiz sheet" className={styles.printFrame}/>
      <label>Answer key <textarea value={keyText} maxLength={400} rows={3} placeholder="Example: A B D C" autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={e=>{setKeyText(e.target.value); resetMarks();}}/></label>
      <small aria-live="polite">{valid ? key.length+" / "+count+" answers ready" : "Enter exactly "+(countValid?count:"the selected number of")+" answers (A, B, C or D). "+key.length+" entered."}</small>
    </section>
    <section><h2>2. Scan the completed sheet</h2>
      <p>{assessment} · {countValid?count:0} items · A–D</p>
      <p>Photograph the whole sheet upright in good light. Photos are processed on this device.</p>
      <label>Use camera <input disabled={!valid} type="file" accept="image/*" capture="environment" onChange={e=>{void loadPhoto(e.target.files?.[0]);e.target.value="";}}/></label>
      <label>Choose an existing photo <input disabled={!valid} type="file" accept="image/*" onChange={e=>{void loadPhoto(e.target.files?.[0]);e.target.value="";}}/></label>
      {error && <p role="alert">{error}</p>}
      {photo && <><p aria-live="polite">{points.length<4 ? "Tap the center of the "+dots[points.length]+" black dot." : "Sheet aligned. Review the marks below."}</p>
      <div className={styles.photo}><img src={photo} alt="Completed answer sheet for alignment and review" onClick={align}/>
        {points.map((p,i)=><span key={i} style={{left:100*p.x/pixels.current!.width+"%",top:100*p.y/pixels.current!.height+"%"}}>{i+1}</span>)}</div>
      <button onClick={resetMarks}>Reset alignment</button></>}
    </section>
    {answers.length>0 && <section><h2>3. Review and score</h2>
      <p>Check each answer against the photo. Blank, faint, or multiple marks need review. Choose “No credit” for an unanswered or invalid item.</p>
      <div className={styles.review}>{answers.map((answer,i)=><label key={i}>Item {i+1}
        <select value={answer} onChange={e=>{setAnswers(answers.map((v,j)=>j===i?e.target.value:v));setConfirmed(false);}}>
          <option value="?">Needs review</option>{choices.map(c=><option key={c}>{c}</option>)}<option value="-">No credit</option>
        </select></label>)}</div>
      <button disabled={answers.includes("?")} onClick={()=>setConfirmed(true)}>Confirm score</button>
      {confirmed && <p role="status"><strong>Score: {answers.filter((v,i)=>v===key[i]).length} / {key.length}</strong> · {Math.round(100*answers.filter((v,i)=>v===key[i]).length/key.length)}% · Record this score before scanning the next sheet.</p>}
      {confirmed && <button onClick={clearPhoto}>Scan next learner</button>}
    </section>}
  </main>;
}
