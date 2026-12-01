"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bot, Volume2, X } from "lucide-react";
import type { PortalFeature, PortalFeatureGroup } from "@/lib/portal-navigation";
import styles from "./portal-guide.module.css";

type Topic = { question: string; answer: string; feature: PortalFeature; keywords: string };

function topicsFor(groups: PortalFeatureGroup[], student: boolean): Topic[] {
  return groups.flatMap(group => group.items.map(feature => {
    const keywords = [feature.label, feature.keywords, feature.description].join(" ");
    if (feature.id === "classwork") {
      return student
        ? { feature, keywords: keywords + " submit homework", question: "How do I turn in an assignment?", answer: "Open Classwork and choose an activity. Under Your work, enter your response or attach the requested file. Choose Turn in when you are ready. Save draft lets you finish later." }
        : { feature, keywords: keywords + " attach file publish", question: "How do I attach a Drive file?", answer: "Open Classwork and choose Create classwork. Under Learning links, paste the file’s Google Drive sharing link and choose Add Drive link. In Drive, give your students Viewer access before you save and publish." };
    }
    return { feature, keywords, question: "How do I use " + feature.label + "?", answer: feature.description + " You can find " + feature.label + " under " + group.label + " in the portal menu." };
  }));
}

export function PortalGuide({ groups, current, student }: { groups: PortalFeatureGroup[]; current?: PortalFeature | null; student: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const topics = topicsFor(groups, student);
  const topic = topics.find(t => t.feature.id === selected);
  const words = query.toLowerCase().match(/[a-z0-9]+/g)?.filter(w => !["a","i","the","do","how","can","my","is","where","to","use","what","of","an","in","me","find"].includes(w)) ?? [];
  const matches = topics.map(t => ({ t, score: words.reduce((score, w) => score + Number((t.question + " " + t.keywords).toLowerCase().includes(w)), 0) }))
    .filter(hit => !words.length || hit.score > 0)
    .sort((a,b) => b.score - a.score || Number(b.t.feature.id === current?.id) - Number(a.t.feature.id === current?.id));

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const synth = window.speechSynthesis;
    if (!synth) return;
    const refresh = () => setVoices(synth.getVoices().filter(v => v.localService && /^en(?:-|$)/i.test(v.lang)));
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => {
      synth.removeEventListener("voiceschanged", refresh);
      if (speech.current) {
        speech.current = null;
        synth.cancel();
      }
    };
  }, [open]);

  function stop() {
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
    setVoiceError("");
  }
  function close() {
    stop();
    setOpen(false);
    toggle.current?.focus();
  }
  function read() {
    if (!topic || !voices.length || speaking) return;
    const utterance = new SpeechSynthesisUtterance(topic.answer);
    utterance.voice = voices.find(v => v.lang.toLowerCase() === "en-ph") ?? voices[0];
    utterance.lang = utterance.voice.lang;
    utterance.onend = () => { if (speech.current === utterance) stop(); };
    utterance.onerror = () => {
      if (speech.current !== utterance) return;
      stop();
      setVoiceError("This device could not play the answer.");
    };
    speech.current = utterance;
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }
  return <aside className={styles.guide} aria-label="Portal guide" onKeyDown={e => { if (open && e.key === "Escape") close(); }}>
    {open && <section id="portal-guide-panel" className={styles.panel} aria-label="Ask the portal guide">
      <header><Bot aria-hidden="true"/><strong>Portal guide</strong><button type="button" aria-label="Close guide" onClick={close}><X size={18}/></button></header>
      <label>What would you like to do?<input ref={input} value={query} placeholder="Search portal features" onChange={e => { stop(); setQuery(e.target.value); setSelected(""); }}/></label>
      {topic ? <div aria-live="polite"><strong>{topic.question}</strong><p>{topic.answer}</p>
        <Link href={topic.feature.href} onClick={close}>Open {topic.feature.label}</Link>
        <div className={styles.controls}><button type="button" disabled={!voices.length} onClick={speaking ? stop : read}><Volume2 size={16}/> {speaking ? "Stop reading" : "Read aloud"}</button>
        <button type="button" onClick={() => { stop(); setSelected(""); input.current?.focus(); }}>Other topics</button></div>
        {(!voices.length || voiceError) && <small>{voiceError || "An English device voice is unavailable."}</small>}
      </div> : <div className={styles.topics}>{matches.slice(0, query ? 8 : 4).map(({ t }) => <button type="button" key={t.feature.id} onClick={() => setSelected(t.feature.id)}>{t.question}</button>)}
        {!matches.length && <p>No matching topic. Try a feature name such as Classwork or Profile.</p>}</div>}
    </section>}
    <button ref={toggle} type="button" className={styles.launch} aria-expanded={open} aria-controls={open ? "portal-guide-panel" : undefined} onClick={() => open ? close() : setOpen(true)}><Bot aria-hidden="true" size={24}/> Portal guide</button>
  </aside>;
}
