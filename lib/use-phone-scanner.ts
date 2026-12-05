"use client";
import { useEffect, useState } from "react";

// UI availability, not an authentication boundary. Desktop mode and tablets are excluded where identifiable.
export function usePhoneScanner(): boolean | null {
  const [phone, setPhone] = useState<boolean | null>(null);
  useEffect(() => {
    const ua = navigator.userAgent;
    const androidPhone = /Android/i.test(ua) && (/Mobile/i.test(ua) || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) <= 600));
    setPhone(!/iPad|Tablet/i.test(ua) && (/iPhone|iPod|Windows Phone/i.test(ua) || androidPhone));
  }, []);
  return phone;
}
