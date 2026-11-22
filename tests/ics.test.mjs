import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

process.env.TZ = "Asia/Makassar";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const src = html.slice(html.indexOf("/* ics:start */"), html.indexOf("/* ics:end */"));
const safeHttps = u => (/^https:\/\//i.test(String(u || "")) ? String(u) : "");
const ICS = new Function("safeHttps", `${src}; return ICS;`)(safeHttps);

const cal = body => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${body.trim().replace(/\n/g, "\r\n")}\r\nEND:VCALENDAR\r\n`;
const range = (a, b) => ICS.between(ICS.parse(text), new Date(a), new Date(b));
let text = "";
const hhmm = d => d.toTimeString().slice(0, 5);
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

test("single timed event in UTC shows in local time with folded and escaped text", () => {
  text = cal(`
BEGIN:VEVENT
UID:a
DTSTART:20261123T020000Z
DTEND:20261123T030000Z
SUMMARY:IT weekly sync\\, POS
LOCATION:Office\\nLevel 2
DESCRIPTION:long line that
 continues here
ATTENDEE;CN=Ayu Lestari;ROLE=REQ-PARTICIPANT:mailto:ayu@example.com
ATTENDEE:mailto:rio@example.com
X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij
END:VEVENT`);
  const [e] = range("2026-11-23T00:00:00+08:00", "2026-11-24T00:00:00+08:00");
  assert.equal(e.title, "IT weekly sync, POS");
  assert.equal(e.loc, "Office\nLevel 2");
  assert.equal(hhmm(e.start), "10:00");
  assert.equal(hhmm(e.end), "11:00");
  assert.deepEqual(e.people, ["Ayu Lestari", "rio@example.com"]);
  assert.equal(e.join, "https://meet.google.com/abc-defg-hij");
  assert.equal(e.allDay, false);
});

test("TZID times convert across zones", () => {
  text = cal(`
BEGIN:VEVENT
UID:b
DTSTART;TZID=Europe/London:20260710T090000
DTEND;TZID=Europe/London:20260710T100000
SUMMARY:London call
END:VEVENT`);
  const [e] = range("2026-07-10T00:00:00+08:00", "2026-07-11T06:00:00+08:00");
  assert.equal(hhmm(e.start), "16:00");
});

test("weekly series with BYDAY, an EXDATE, a moved and a cancelled occurrence", () => {
  text = cal(`
BEGIN:VEVENT
UID:w
DTSTART;TZID=Asia/Makassar:20261102T100000
DTEND;TZID=Asia/Makassar:20261102T103000
RRULE:FREQ=WEEKLY;BYDAY=MO,TH
EXDATE;TZID=Asia/Makassar:20261105T100000
SUMMARY:Stand-up
END:VEVENT
BEGIN:VEVENT
UID:w
RECURRENCE-ID;TZID=Asia/Makassar:20261109T100000
DTSTART;TZID=Asia/Makassar:20261109T140000
DTEND;TZID=Asia/Makassar:20261109T143000
SUMMARY:Stand-up (moved)
END:VEVENT
BEGIN:VEVENT
UID:w
RECURRENCE-ID;TZID=Asia/Makassar:20261112T100000
DTSTART;TZID=Asia/Makassar:20261112T100000
STATUS:CANCELLED
SUMMARY:Stand-up
END:VEVENT`);
  const got = range("2026-11-01T00:00:00+08:00", "2026-11-17T00:00:00+08:00").map(e => `${ymd(e.start)} ${hhmm(e.start)} ${e.title}`);
  assert.deepEqual(got, [
    "2026-11-02 10:00 Stand-up",
    "2026-11-09 14:00 Stand-up (moved)",
    "2026-11-16 10:00 Stand-up",
  ]);
});

test("COUNT and UNTIL stop a series, and INTERVAL skips periods", () => {
  text = cal(`
BEGIN:VEVENT
UID:c
DTSTART:20261101T010000Z
DURATION:PT1H
RRULE:FREQ=DAILY;INTERVAL=2;COUNT=3
SUMMARY:Every other day
END:VEVENT
BEGIN:VEVENT
UID:u
DTSTART;VALUE=DATE:20261101
RRULE:FREQ=WEEKLY;UNTIL=20261115
SUMMARY:Weekly all day
END:VEVENT`);
  const got = range("2026-10-30T00:00:00+08:00", "2026-12-31T00:00:00+08:00").map(e => `${ymd(e.start)} ${e.title}`);
  assert.deepEqual(got, [
    "2026-11-01 Weekly all day",
    "2026-11-01 Every other day",
    "2026-11-03 Every other day",
    "2026-11-05 Every other day",
    "2026-11-08 Weekly all day",
    "2026-11-15 Weekly all day",
  ]);
});

test("monthly last Friday and day 31 skips short months", () => {
  text = cal(`
BEGIN:VEVENT
UID:m
DTSTART;TZID=Asia/Makassar:20260130T160000
DTEND;TZID=Asia/Makassar:20260130T170000
RRULE:FREQ=MONTHLY;BYDAY=-1FR
SUMMARY:Month close
END:VEVENT
BEGIN:VEVENT
UID:d
DTSTART;VALUE=DATE:20260131
DTEND;VALUE=DATE:20260201
RRULE:FREQ=MONTHLY
SUMMARY:Day 31
END:VEVENT`);
  const got = range("2026-01-01T00:00:00+08:00", "2026-05-01T00:00:00+08:00").map(e => `${ymd(e.start)} ${e.title}`);
  assert.deepEqual(got, [
    "2026-01-30 Month close",
    "2026-01-31 Day 31",
    "2026-02-27 Month close",
    "2026-03-27 Month close",
    "2026-03-31 Day 31",
    "2026-04-24 Month close",
  ]);
});

test("all-day events cover their dates and long ones are dropped", () => {
  text = cal(`
BEGIN:VEVENT
UID:h
DTSTART;VALUE=DATE:20261225
DTEND;VALUE=DATE:20261226
SUMMARY:Christmas
END:VEVENT
BEGIN:VEVENT
UID:long
DTSTART;VALUE=DATE:20261201
DTEND;VALUE=DATE:20261231
SUMMARY:Whole month
END:VEVENT`);
  const got = range("2026-12-24T00:00:00+08:00", "2026-12-27T00:00:00+08:00");
  assert.equal(got.length, 1);
  assert.equal(got[0].allDay, true);
  assert.equal(ymd(got[0].start), "2026-12-25");
  assert.equal(ymd(got[0].end), "2026-12-26");
});

test("cancelled single events and nested alarms are ignored", () => {
  text = cal(`
BEGIN:VEVENT
UID:x
DTSTART:20261123T020000Z
STATUS:CANCELLED
SUMMARY:Gone
END:VEVENT
BEGIN:VEVENT
UID:y
DTSTART:20261123T040000Z
SUMMARY:Kept
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:Reminder
TRIGGER:-PT10M
END:VALARM
LOCATION:Desk
END:VEVENT`);
  const got = range("2026-11-23T00:00:00+08:00", "2026-11-24T00:00:00+08:00");
  assert.deepEqual(got.map(e => [e.title, e.loc]), [["Kept", "Desk"]]);
});

test("reads Google's Indonesian holiday calendar export", { skip: !process.env.ICS_FIXTURE }, () => {
  text = readFileSync(process.env.ICS_FIXTURE, "utf8");
  const got = range("2026-12-01T00:00:00+08:00", "2027-01-01T00:00:00+08:00");
  assert.ok(got.some(e => e.title.includes("Christmas") && ymd(e.start) === "2026-12-25"), JSON.stringify(got.map(e => e.title)));
});
