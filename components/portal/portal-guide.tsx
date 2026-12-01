"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Volume2, X } from "lucide-react";
import type { PortalFeature, PortalFeatureGroup } from "@/lib/portal-navigation";
import styles from "./portal-guide.module.css";
import { portalGreeting } from "@/lib/portal-greeting";

type Topic = { question: string; answer: string; feature: PortalFeature; keywords: string };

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

export function PortalGuide({ groups, current, student, userId, fullName, onPortalHome }: { groups: PortalFeatureGroup[]; current?: PortalFeature | null; student: boolean; userId: string; fullName: string; onPortalHome: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [muted, setMuted] = useState(false);
  const [ready, setReady] = useState(false);
  const recording = useRef<HTMLAudioElement | null>(null);
  const startTimer = useRef<number | undefined>(undefined);
  const preferRecording = useRef(false);
  const playbackId = useRef(0);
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
      welcomed.current = !onPortalHome && sessionStorage.getItem("anhs-guide-welcome") === userId;
    } catch { /* Preferences are optional on shared browsers. */ }
    const synth = window.speechSynthesis;
    const refresh = () => setVoices((synth?.getVoices() ?? []).filter(v => v.localService && /^en(?:[-_]|$)/i.test(v.lang)));
    refresh();
    setReady(true);
    synth?.addEventListener("voiceschanged", refresh);
    return () => {
      synth?.removeEventListener("voiceschanged", refresh);
      window.clearTimeout(startTimer.current);
      recording.current?.pause();
      recording.current = null;
      if (speech.current) {
        speech.current = null;
        synth.cancel();
      }
    };
  }, [userId, onPortalHome]);

  function rememberWelcome() {
    welcomed.current = true;
    try { sessionStorage.setItem("anhs-guide-welcome", userId); } catch { /* Tab storage is optional. */ }
  }

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!ready || muted || welcomed.current) return;
    function greet() {
      if (welcomed.current || document.visibilityState !== "visible") return;
      welcome();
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
  }, [ready, voices, muted, fullName, userId]);

  useEffect(() => {
    if (open || muted || !groups.length) return;
    const features = groups.flatMap(group => group.items);
    let lastId = "";
    let tipPlayback = -1;
    let nextClip = Math.random() < 0.5 ? "help" : "search";
    let timer = window.setTimeout(offerTip, 25000 + Math.random() * 20000);

    function dismiss() {
      if (tipPlayback === playbackId.current) stop();
      tipPlayback = -1;
    }
    function offerTip() {
      timer = window.setTimeout(offerTip, 120000 + Math.random() * 120000);
      if (document.visibilityState !== "visible" || !document.hasFocus() ||
          document.activeElement?.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]') ||
          document.querySelector('dialog[open], [aria-modal="true"]') ||
          recording.current || speech.current || window.speechSynthesis?.speaking) return;
      const options = features.filter(f => f.id !== lastId || features.length === 1);
      const feature = options[Math.floor(Math.random() * options.length)];
      if (!feature) return;
      lastId = feature.id;
      const message = feature.id === "classwork"
        ? (student ? "Working on an assignment? You can save a draft in Classwork and finish it later." : "Sharing a lesson? In Classwork, you can attach a Google Drive link for your students.")
        : feature.label + ". " + feature.description;
      read(message, undefined, nextClip);
      tipPlayback = playbackId.current;
      nextClip = nextClip === "help" ? "search" : "help";
    }
    function onVisibility() { if (document.hidden) dismiss(); }
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("input", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("input", dismiss);
      window.removeEventListener("blur", dismiss);
      dismiss();
    };
    // Each schedule uses the active user's available tools and local voice list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, student, open, muted, voices]);

  function stop() {
    window.clearTimeout(startTimer.current);
    const audio = recording.current;
    recording.current = null;
    audio?.pause();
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
  function playClip(clip: string, onStart?: () => void) {
    const audio = new Audio(clip === "welcome" ? "/api/portal/welcome" : "/guide-audio/" + clip + ".wav");
    recording.current = audio;
    audio.onplaying = () => {
      if (recording.current !== audio) return;
      setSpeaking(true);
      onStart?.();
    };
    audio.onended = () => { if (recording.current === audio) stop(); };
    void audio.play().catch(() => {
      if (recording.current !== audio) return;
      stop();
      setVoiceError("Tap Play welcome to start audio.");
    });
  }
  function welcome() {
    const now = new Date();
    read(portalGreeting(fullName, now), rememberWelcome, "welcome");
  }
  function read(text: string, onStart?: () => void, clip?: string) {
    playbackId.current++;
    stop();
    if (clip && (!voices.length || preferRecording.current)) {
      playClip(clip, onStart);
      return;
    }
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setVoiceError("This browser cannot read this answer aloud.");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onstart = () => {
      if (speech.current !== utterance) return;
      window.clearTimeout(startTimer.current);
      setSpeaking(true);
      onStart?.();
    };
    utterance.onpause = () => { if (speech.current === utterance) setSpeaking(false); };
    utterance.onresume = () => { if (speech.current === utterance) setSpeaking(true); };
    utterance.voice = guideVoice(voices) ?? null;
    utterance.lang = utterance.voice?.lang ?? "en-PH";
    utterance.pitch = 1.16;
    utterance.rate = 0.98;
    utterance.onend = () => { if (speech.current === utterance) stop(); };
    function failed() {
      if (speech.current !== utterance) return;
      stop();
      if (clip) {
        preferRecording.current = true;
        playClip(clip, onStart);
        return;
      }
      setVoiceError("This device could not play the answer.");
    }
    utterance.onerror = failed;
    speech.current = utterance;
    startTimer.current = window.setTimeout(failed, 3500);
    try { window.speechSynthesis.speak(utterance); } catch { failed(); }
  }
  function openGuide() {
    setOpen(true);
    if (muted) return;
    if (!welcomed.current) { welcome(); return; }
    const intro = current ? "You are in " + current.label + ". " : "";
    read(intro + "Choose a question or search for a portal feature.", undefined, "help");
  }
  function changeMuted() {
    stop();
    setMuted(!muted);
    try { localStorage.setItem("anhs-guide-muted", muted ? "no" : "yes"); } catch { /* Keep the in-page preference. */ }
  }
  return <aside className={styles.guide} data-portal-guide aria-label="Portal guide" onKeyDown={e => { if (open && e.key === "Escape") close(); }}>
    {open && <section id="portal-guide-panel" className={styles.panel} aria-label="Ask the portal guide">
      <header><div><strong>Portal guide</strong><br/><button type="button" aria-pressed={!muted} onClick={changeMuted}>Auto voice {muted ? "off" : "on"}</button></div><button type="button" aria-label="Close guide" onClick={close}><X size={18}/></button></header>
      <button type="button" onClick={speaking ? stop : welcome}><Volume2 size={16}/> {speaking ? "Stop audio" : "Play welcome"}</button>
      {voiceError && <small role="status">{voiceError}</small>}
      <label>What would you like to do?<input ref={input} value={query} placeholder="Search portal features" onChange={e => { stop(); setQuery(e.target.value); setSelected(""); }}/></label>
      {topic ? <div aria-live="polite"><strong>{topic.question}</strong><p>{topic.answer}</p>
        <Link href={topic.feature.href} onClick={close}>Open {topic.feature.label}</Link>
        <div className={styles.controls}><button type="button" onClick={speaking ? stop : () => read(topic.answer)}><Volume2 size={16}/> {speaking ? "Stop reading" : "Read aloud"}</button>
        <button type="button" onClick={() => { stop(); setSelected(""); input.current?.focus(); }}>Other topics</button></div>
      </div> : <div className={styles.topics}>{matches.slice(0, query ? 8 : 4).map(({ t }) => <button type="button" key={t.feature.id} onClick={() => { setSelected(t.feature.id); if (!muted) read(t.answer); }}>{t.question}</button>)}
        {!matches.length && <p>No matching topic. Try a feature name such as Classwork or Profile.</p>}</div>}
    </section>}
    <button ref={toggle} type="button" className={styles.launch} data-speaking={speaking} title={open ? "Close portal guide" : "Ask the portal guide"} aria-label={open ? "Close portal guide" : "Ask the portal guide"} aria-expanded={open} aria-controls={open ? "portal-guide-panel" : undefined} onClick={() => open ? close() : openGuide()}><span className={styles.character} aria-hidden="true"/></button>
  </aside>;
}
