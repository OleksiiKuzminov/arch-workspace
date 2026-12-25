const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "8 Sep", with the year when it is not this year. Anything that is not a date is returned as it is. */
export function sayDate(date, today) {
  const [, y, m, d] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date) ?? [];
  if (!months[m - 1]) return date;
  return `${Number(d)} ${months[m - 1]}${today.startsWith(y) ? '' : ' ' + y}`;
}
