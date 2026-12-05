import { useEffect, useState } from "react";
import styles from "./overview.module.css";

type Notice = { id: string; title: string; published_at: string };
const date = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });

export default function RecentAnnouncements() {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/announcements?view=overview", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Announcements unavailable");
        const data = await response.json();
        if (!controller.signal.aborted) setNotices(data.announcements);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, []);
  return (
    <section className={styles.notices} aria-labelledby="overview-notices">
      <header><h2 id="overview-notices">Announcements</h2><a href="/portal/announcements">View all</a></header>
      {notices?.length ? <ul>{notices.map(notice => <li key={notice.id}>
        <time dateTime={notice.published_at}>{date.format(new Date(notice.published_at))}</time>
        <span>{notice.title}</span>
      </li>)}</ul> : <p>{failed ? "Announcements could not be loaded." : notices ? "No current announcements." : "Loading announcements…"}</p>}
    </section>
  );
}
