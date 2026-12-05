"use client";

import { useRef, useState } from "react";
import { usePortal } from "@/components/portal/portal-shell";
import { choices, maxItems, readSheet, sheetMarkup, type Point } from "@/lib/paper-quiz";
import styles from "./scanner.module.css";

const dots = ["top left", "top right", "bottom right", "bottom left"];
const printable = '<!doctype html><title>ANHS paper quiz</title><style>@page{margin:10mm}body{margin:0}svg{display:block;margin:auto;width:100%;height:245mm}</style>' + sheetMarkup();

export default function PaperQuiz() {
  const { session } = usePortal();
  const [keyText, setKeyText] = useState("");
  const key = keyText.toUpperCase().replace(/[\s,]/g, "");
  const valid = /^[A-D]+$/.test(key) && key.length <= maxItems;
  const [photo, setPhoto] = useState("");
  const [points, setPoints] = useState<Point[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const pixels = useRef<ImageData | null>(null);
  const revision = useRef(0);
  const frame = useRef<HTMLIFrameElement>(null);
  if (!["teacher","administrator"].includes(session.profile.role)) return <main><h1>Teacher access required</h1></main>;

  function resetMarks() { setPoints([]); setAnswers([]); setConfirmed(false); setError(""); }
  async function loadPhoto(file?: File) {
    if (!file) return;
    const version = ++revision.current;
    resetMarks(); setPhoto(""); pixels.current=null;
    const url=URL.createObjectURL(file);
    try {
      const img=new Image(); img.src=url; await img.decode();
      if(version!==revision.current) return;
      const scale=Math.min(1,1800/Math.max(img.width,img.height));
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
    <h1>Scan a paper quiz</h1>
    <section><h2>1. Prepare the quiz</h2>
      <p>Print one sheet per learner. Use the first rows for your quiz, up to 20 questions.</p>
      <button onClick={()=>frame.current?.contentWindow?.print()}>Print blank answer sheet</button>
      <iframe ref={frame} srcDoc={printable} title="Printable blank quiz sheet" className={styles.printFrame}/>
      <label>Answer key <input value={keyText} maxLength={80} placeholder="Example: A B D C" autoComplete="off" onChange={e=>{setKeyText(e.target.value); resetMarks();}}/></label>
      {keyText && <small>{valid ? key.length+" questions" : "Enter 1–20 answers using A, B, C or D."}</small>}
    </section>
    <section><h2>2. Scan the completed sheet</h2>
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
      {confirmed && <p role="status"><strong>Score: {answers.filter((v,i)=>v===key[i]).length} / {key.length}</strong> · Record this score before scanning the next sheet.</p>}
    </section>}
  </main>;
}
