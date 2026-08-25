import { createWorker } from 'tesseract.js';
import * as chrono from 'chrono-node';
import { DateTime } from 'luxon';

let workerPromise;

async function getWorker() {
  if (!workerPromise) workerPromise = createWorker('eng');
  return workerPromise;
}

export async function readFlyer(imageUrl) {
  const worker = await getWorker();
  const result = await worker.recognize(imageUrl);
  return result.data.text || '';
}

function cleanedLines(text) {
  return text
    .split(/\r?\n/)
    .map(v => v.replace(/[|•]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function valueAfterLabel(lines, labels) {
  const pattern = new RegExp(`^(?:${labels.join('|')})\\s*[:\\-]?\\s*(.+)$`, 'i');
  for (const line of lines) {
    const m = line.match(pattern);
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

function guessTitle(lines) {
  const reject = /(date|time|theme|where|location|host|hosted|pm|am|est|edt|cst|pst|discord|roblox|www\.|https?)/i;
  return lines.find(line => line.length >= 3 && line.length <= 80 && !reject.test(line)) || lines[0] || 'Untitled Event';
}

function guessDate(lines) {
  const rx = /\b(?:mon|tue|wed|thu|fri|sat|sun)?(?:day)?[,]?\s*(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:[,]?\s+\d{4})?\b|\b\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?\b/i;
  return lines.find(line => rx.test(line))?.match(rx)?.[0] || null;
}

function guessTime(lines) {
  const rx = /\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)(?:\s*(?:EST|EDT|CST|CDT|MST|MDT|PST|PDT))?\b/i;
  return lines.find(line => rx.test(line))?.match(rx)?.[0] || null;
}

export function parseWhenToMillis(whenText, zone = 'America/New_York') {
  if (!whenText) return null;
  const results = chrono.parse(whenText, new Date(), { forwardDate: true });
  if (!results.length) return null;

  const c = results[0].start;
  const dt = DateTime.fromObject({
    year: c.get('year'),
    month: c.get('month'),
    day: c.get('day'),
    hour: c.get('hour') ?? 0,
    minute: c.get('minute') ?? 0,
    second: 0
  }, { zone });

  return dt.isValid ? dt.toMillis() : null;
}

export function parseFlyerText(text, zone = 'America/New_York') {
  const lines = cleanedLines(text);
  const title =
    valueAfterLabel(lines, ['event', 'event name', 'name']) ||
    guessTitle(lines);

  const date = valueAfterLabel(lines, ['date', 'when']) || guessDate(lines);
  const time = valueAfterLabel(lines, ['time', 'starts?', 'doors open']) || guessTime(lines);
  const theme = valueAfterLabel(lines, ['theme', 'dress code', 'attire']);
  const location = valueAfterLabel(lines, ['where', 'location', 'venue', 'place']);
  const host = valueAfterLabel(lines, ['hosted by', 'host', 'presented by']);

  const whenText = [date, time].filter(Boolean).join(' ').trim() || null;
  const startAt = parseWhenToMillis(whenText, zone);

  return {
    title,
    date,
    time,
    whenText,
    startAt,
    theme,
    location,
    host,
    rawText: text.trim()
  };
}
