const manilaHour = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila", hour: "2-digit", hourCycle: "h23",
});

export function portalGreeting(fullName: string, now = new Date()) {
  const hour = Number(manilaHour.format(now));
  const period = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const [leadingName, givenNames] = fullName.trim().split(",");
  const name = (givenNames || leadingName).trim().replace(/^(?:(?:mr|ms|mrs|dr|atty)\.?\s+)+/i, "").split(/\s+/)[0];
  return `Welcome and good ${period}${name ? ", " + name : ""}! Thank you for using the ANHS Academic Portal.`;
}
