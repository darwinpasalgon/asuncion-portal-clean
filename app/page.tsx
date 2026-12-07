"use client";

import PortalLoadingScreen from "@/components/portal/portal-loading";
import { PORTAL_LABEL } from "@/lib/portal-brand";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Eye,
  EyeOff,
  GraduationCap,
  LockKeyhole,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import styles from "./login.module.css";

export default function LoginPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;

    async function restoreExistingSession() {
      try {
        const response = await fetch("/api/auth/me", {
          cache: "no-store",
          credentials: "same-origin",
        });
        const result = await response.json().catch(() => ({}));

        if (!active) return;

        if (response.ok && result.profile) {
          if (result.profile.must_change_password) {
            router.replace("/change-password");
          } else {
            router.replace("/portal");
          }
          return;
        }
      } catch {
        // If there is no reusable session, show the normal sign-in form.
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    restoreExistingSession();

    return () => {
      active = false;
    };
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const form = new FormData(event.currentTarget);
    const identifier = String(form.get("identifier") || "").trim();
    const password = String(form.get("password") || "");

    if (!identifier || !password) {
      setError("Enter your LRN or Email Address and password.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(result.error ?? "Unable to sign in.");
        return;
      }

      if (result.profile?.must_change_password) {
        router.replace("/change-password");
      } else {
        router.replace("/portal");
      }
      router.refresh();
    } catch {
      setError("Unable to reach the sign-in service. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (checkingSession) return <PortalLoadingScreen detail="Checking your saved sign-in." />;

  return (
    <main className={styles.page}>
      <section className={styles.brandPanel}>
        <div className={styles.brandTop}>
          <img
            src="/school-logo.png"
            alt="Asuncion National High School logo"
            className={styles.logo}
          />
          <div>
            <p className={styles.schoolLabel}>ASUNCION NATIONAL HIGH SCHOOL</p>
            <p className={styles.portalLabel}>Academic Portal</p>
          </div>
        </div>

        <div className={styles.brandMessage}>
          <span className={styles.badge}>
            <GraduationCap size={16} />
            School Year 2026–2027
          </span>
          <h1>A place to learn. Room to grow.</h1>
          <p>
            One secure place for students, teachers, and school administrators
            to access academic information and school resources.
          </p>
          <div className={styles.portalHighlights} aria-label="Learning tools">
            <div><small>01 · EXPLORE</small><strong>Lessons and resources</strong></div>
            <div><small>02 · PLAN</small><strong>ILAW lesson planning</strong></div>
            <div><small>03 · GROW</small><strong>ARAL learning support</strong></div>
          </div>
        </div>

      </section>

      <section className={styles.formPanel}>
        <div className={styles.formWrap}>
          <div className={styles.mobileBrand}>
            <img src="/school-logo.png" alt="" />
            <div>
              <strong>ASUNCION NHS</strong>
              <span>Academic Portal</span>
            </div>
          </div>

          <div className={styles.intro}>
            <span className={styles.demoPill}>{PORTAL_LABEL}</span>
            <h2>Welcome Back</h2>
            <p>
              Students sign in with their 12-digit LRN. Personnel sign in with
              their DepEd email address.
            </p>
          </div>

          <form className={styles.form} onSubmit={handleSubmit}>
            <label className={styles.field}>
              <span>LRN or Email Address</span>
              <div className={styles.inputWrap}>
                <UserRound size={18} aria-hidden="true" />
                <input
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Student LRN or staff email"
                  aria-label="LRN or Email Address"
                  disabled={loading}
                />
              </div>
            </label>

            <label className={styles.field}>
              <span>Password</span>
              <div className={styles.inputWrap}>
                <LockKeyhole size={18} aria-hidden="true" />
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  aria-label="Password"
                  disabled={loading}
                />
                <button
                  type="button"
                  className={styles.passwordToggle}
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide Password" : "Show Password"}
                  disabled={loading}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>

            <div className={styles.formOptions}>
              <button
                type="button"
                className={styles.textButton}
                onClick={() => router.push("/forgot-password")}
                disabled={loading}
              >
                Forgot Password?
              </button>
            </div>

            {error && <p className={styles.error} role="alert">{error}</p>}

            <button
              type="submit"
              className={styles.signInButton}
              disabled={loading}
            >
              {loading ? "Signing In..." : "Sign In"}
              {!loading && <ArrowRight size={18} />}
            </button>
          </form>

          <div className={styles.accountPrompt}>
            <a className={styles.publicLink} href="/requests">Request or track a school document</a>
          </div>
          <div className={styles.accountPrompt}>
            <a className={styles.publicLink} href="https://drive.usercontent.google.com/download?id=1bJ2DZRoZ4s2iia1tfL62otUPC58rO9Bj&export=download&confirm=t">
              Download Android app · v2.5.0
            </a>
          </div>

          <div className={styles.demoNote}>
            <ShieldCheck size={17} />
            <p>
              Accounts are issued by the school. If you cannot sign in, use
              Forgot Password? above for account recovery.
            </p>
          </div>

        </div>
      </section>
    </main>
  );
}


