function localParts(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return { weekday: get('weekday'), minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

const isWeekday = (w) => !['Sat', 'Sun'].includes(w);

// 台股 09:00–13:30（含 13:30 收盤集合競價）
export function isTwMarketOpen(now) {
  const { weekday, minutes } = localParts(now, 'Asia/Taipei');
  return isWeekday(weekday) && minutes >= 9 * 60 && minutes <= 13 * 60 + 30;
}

// 美股 09:30–16:00（16:00 起算收盤）
export function isUsMarketOpen(now) {
  const { weekday, minutes } = localParts(now, 'America/New_York');
  return isWeekday(weekday) && minutes >= 9 * 60 + 30 && minutes < 16 * 60;
}
