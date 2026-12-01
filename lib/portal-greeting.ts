const manilaHour = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila", hour: "2-digit", hourCycle: "h23",
});

export function greetingPeriod(now = new Date()) {
  const hour = Number(manilaHour.format(now));
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

export function portalGreeting(fullName: string, now = new Date()) {
  const period = greetingPeriod(now);
  const [leadingName, givenNames] = fullName.trim().split(",");
  const name = (givenNames || leadingName).trim().replace(/^(?:(?:mr|ms|mrs|dr|atty)\.?\s+)+/i, "").split(/\s+/)[0];
  return `Welcome and good ${period}${name ? ", " + name : ""}! Thank you for using the Asuncion National High School Academic Portal.`;
}
