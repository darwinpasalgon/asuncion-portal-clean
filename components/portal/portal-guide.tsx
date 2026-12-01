"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Volume2, X } from "lucide-react";
import type { PortalFeature, PortalFeatureGroup } from "@/lib/portal-navigation";
import styles from "./portal-guide.module.css";

type Topic = { question: string; answer: string; feature: PortalFeature; keywords: string };

const greeting = "Hi there! Welcome to the ANHS Academic Portal. Thank you for using the portal!";
// Browser voice lists expose names and locales, but have no standardized gender field.
const feminineVoiceName = /\b(female|feminine|rosa|zira|samantha|karen|moira|tessa|veena|serena|hazel|susan|aria|jenny|joanna|salli|ava|allison|joelle|sara|sonia|libby|stephanie|catherine)\b/i;

function guideVoice(voices: SpeechSynthesisVoice[]) {
  const preferred = voices.filter(voice => feminineVoiceName.test(voice.name));
  const candidates = preferred.length ? preferred : voices;
  return candidates.find(voice => /^en[-_]ph$/i.test(voice.lang)) ?? candidates[0];
}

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
  const [muted, setMuted] = useState(false);
  const welcomed = useRef(false);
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
    try {
      setMuted(localStorage.getItem("anhs-guide-muted") === "yes");
      welcomed.current = sessionStorage.getItem("anhs-guide-welcome") === "yes";
    } catch { /* Preferences are optional on shared browsers. */ }
    const synth = window.speechSynthesis;
    if (!synth) return;
    const refresh = () => setVoices(synth.getVoices().filter(v => v.localService && /^en(?:[-_]|$)/i.test(v.lang)));
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => {
      synth.removeEventListener("voiceschanged", refresh);
      if (speech.current) {
        speech.current = null;
        synth.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    if (muted || welcomed.current || !voices.length) return;
    function greet() {
      if (welcomed.current || document.visibilityState !== "visible") return;
      read(greeting, () => {
        welcomed.current = true;
        try { sessionStorage.setItem("anhs-guide-welcome", "yes"); } catch { /* Tab storage is optional. */ }
      });
    }
    function onInteraction(event: Event) {
      if (event.target instanceof Element && event.target.closest("[data-portal-guide]")) return;
      if (!welcomed.current) greet();
    }
    greet();
    document.addEventListener("visibilitychange", greet);
    window.addEventListener("click", onInteraction);
    window.addEventListener("keydown", onInteraction);
    return () => {
      document.removeEventListener("visibilitychange", greet);
      window.removeEventListener("click", onInteraction);
      window.removeEventListener("keydown", onInteraction);
    };
    // The greeting uses the voice list captured for this subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voices, muted]);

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
  function read(text: string, onStart?: () => void) {
    if (!voices.length) return;
    stop();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onstart = () => {
      if (speech.current !== utterance) return;
      setSpeaking(true);
      onStart?.();
    };
    utterance.onpause = () => { if (speech.current === utterance) setSpeaking(false); };
    utterance.onresume = () => { if (speech.current === utterance) setSpeaking(true); };
    utterance.voice = guideVoice(voices);
    utterance.lang = utterance.voice.lang;
    utterance.pitch = 1.16;
    utterance.rate = 0.98;
    utterance.onend = () => { if (speech.current === utterance) stop(); };
    utterance.onerror = () => {
      if (speech.current !== utterance) return;
      stop();
      setVoiceError("This device could not play the answer.");
    };
    speech.current = utterance;
    window.speechSynthesis.speak(utterance);
  }
  function openGuide() {
    setOpen(true);
    if (muted) return;
    const welcome = welcomed.current ? "" : greeting + " ";
    const intro = current ? "You are in " + current.label + ". " : "";
    read(welcome + intro + "Choose a question or search for a portal feature.", () => {
      welcomed.current = true;
      try { sessionStorage.setItem("anhs-guide-welcome", "yes"); } catch { /* Tab storage is optional. */ }
    });
  }
  function changeMuted() {
    stop();
    setMuted(!muted);
    try { localStorage.setItem("anhs-guide-muted", muted ? "no" : "yes"); } catch { /* Keep the in-page preference. */ }
  }
  return <aside className={styles.guide} data-portal-guide aria-label="Portal guide" onKeyDown={e => { if (open && e.key === "Escape") close(); }}>
    {open && <section id="portal-guide-panel" className={styles.panel} aria-label="Ask the portal guide">
      <header><div><strong>Portal guide</strong><br/><button type="button" aria-pressed={!muted} onClick={changeMuted}>Auto voice {muted ? "off" : "on"}</button></div><button type="button" aria-label="Close guide" onClick={close}><X size={18}/></button></header>
      <label>What would you like to do?<input ref={input} value={query} placeholder="Search portal features" onChange={e => { stop(); setQuery(e.target.value); setSelected(""); }}/></label>
      {topic ? <div aria-live="polite"><strong>{topic.question}</strong><p>{topic.answer}</p>
        <Link href={topic.feature.href} onClick={close}>Open {topic.feature.label}</Link>
        <div className={styles.controls}><button type="button" disabled={!voices.length} onClick={speaking ? stop : () => read(topic.answer)}><Volume2 size={16}/> {speaking ? "Stop reading" : "Read aloud"}</button>
        <button type="button" onClick={() => { stop(); setSelected(""); input.current?.focus(); }}>Other topics</button></div>
        {(!voices.length || voiceError) && <small>{voiceError || "An English device voice is unavailable."}</small>}
      </div> : <div className={styles.topics}>{matches.slice(0, query ? 8 : 4).map(({ t }) => <button type="button" key={t.feature.id} onClick={() => { setSelected(t.feature.id); if (!muted) read(t.answer); }}>{t.question}</button>)}
        {!matches.length && <p>No matching topic. Try a feature name such as Classwork or Profile.</p>}</div>}
    </section>}
    <button ref={toggle} type="button" className={styles.launch} data-speaking={speaking} title={open ? "Close portal guide" : "Ask the portal guide"} aria-label={open ? "Close portal guide" : "Ask the portal guide"} aria-expanded={open} aria-controls={open ? "portal-guide-panel" : undefined} onClick={() => open ? close() : openGuide()}><span className={styles.character} aria-hidden="true"/></button>
  </aside>;
}
