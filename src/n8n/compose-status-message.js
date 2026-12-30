// A service notice for the channel, sent by hand from the form in n8n. It tells readers what to expect and what the
// sender has checked. What nobody has verified is not in it: a cause, a watch around the clock, a date for the next brief
// (W89). A status that is not in the list confirms nothing.
const { statusType: chosen, customNote } = $input.first().json, sentAt = new Date();
const statusType = String(chosen ?? '').toLowerCase().trim(), note = String(customNote ?? '').trim();
const esc = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// [icon, title, text, what the sender's note is called]. Restored is what somebody has seen: the note names the brief
// that was checked on Telegram and on the dashboard, and when. Without a note the restart stays unconfirmed.
const RESTORED = note
  ? ['✅', 'Daily briefs are back', 'The daily briefs are being published again.', 'Checked']
  : ['⚪', 'Restart not confirmed yet', 'We have restarted the service. We have not yet checked a new brief on Telegram and on the dashboard.'];
const NOTICES = new Map([
  ['restored', RESTORED],
  ['maintenance', ['🔧', 'Maintenance', 'We are working on the service. A daily brief may come late or not at all.']],
  ['degraded', ['⚠️', 'Some figures may be missing', 'Some of our sources could not be read. Each brief names at its top what it could not read, and leaves it out.']],
  ['scheduled_downtime', ['📋', 'Planned pause', 'We plan to pause the daily briefs while we work on the service.' + (note ? '' : ' The time is not fixed yet.'), 'When']],
  ['unavailable', ['💤', 'Not available at the moment', 'The daily briefs are not being published at the moment. We cannot yet say when the next one will come.']],
]);
const [icon, title, text, called = 'Note'] = NOTICES.get(statusType) ?? ['⚪', 'Service notice', 'We have not confirmed whether the daily briefs are running normally.'];
const at = sentAt.toLocaleString('en-US', { timeZone: 'Asia/Kuala_Lumpur', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const message = [
  icon + ' <b>MoatPillar</b> · ' + title,
  '<i>' + at + ', Malaysia time</i>',
  '',
  text,
  ...(note ? ['<b>' + called + ':</b> ' + esc(note)] : []),
  '',
  'The <a href="' + MP_LINKS.DASHBOARD + '">dashboard</a> shows the date of the last published brief.',
  // From the shared links module, so the address follows a repository rename (and a fork).
  'Questions: ' + MP_LINKS.REPOSITORY + '/issues',
].join('\n');

return [{ json: { message, statusType, timestamp: sentAt.toISOString() } }];
