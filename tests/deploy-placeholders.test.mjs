import test from 'node:test';
import assert from 'node:assert/strict';
import MP_LINKS from '../src/n8n/public-links.js';
import {buildNodeSource, readNodeSources} from '../scripts/node-source.mjs';
import {runNode} from './helpers/n8n.mjs';

// The bundle deploys every Code node built from this repository except the Fetch nodes, whose
// live code is kept (W20). A template placeholder in any of them would reach production as is:
// the first export replaced the account name with YOUR_GITHUB_USERNAME throughout, and the status
// notice carried one until 2026-10-08.
test('no node that deploys from this repository carries a template placeholder', () => {
  for (const name of Object.keys(readNodeSources())) {
    if (name.startsWith('Fetch')) continue;
    assert.doesNotMatch(buildNodeSource(name), /\bYOUR_[A-Z_]+/, name);
  }
});

const STATUSES = ['restored', 'maintenance', 'degraded', 'scheduled_downtime', 'unavailable'];
const notice = json => runNode('compose-status-message', [{json}])[0].json.message;
test('every status notice names MoatPillar, and links the dashboard and the repository\'s issues', () => {
  for (const statusType of STATUSES) {
    const message = notice({statusType});
    assert.match(message, /<b>MoatPillar<\/b> · /, statusType);
    assert.doesNotMatch(message, /YOUR_/, statusType);
    // Addresses follow the repository's name; the words readers see must not.
    assert.doesNotMatch(message.replace(/https:\/\/\S+/g, ''), /MarketPulse/, statusType);
    for (const address of [MP_LINKS.REPOSITORY + '/issues', '<a href="' + MP_LINKS.DASHBOARD + '">']) assert.ok(message.includes(address), statusType + ' links ' + address);
  }
});

test('a service notice says what the sender has checked, and claims nothing else (W89)', () => {
  const CHECKED = 'US brief of Dec 30, on Telegram and on the dashboard, 9:05 PM', confirmed = message => /briefs are back|published again/.test(message);
  // Only a note on what was checked confirms a restart, and no other status does, one that is not in the form's list
  // included. Until W89 such a status was announced as a restored service.
  assert.ok(confirmed(notice({statusType: 'restored', customNote: CHECKED})) && notice({statusType: 'restored', customNote: CHECKED}).includes('\n<b>Checked:</b> ' + CHECKED + '\n'));
  for (const customNote of [undefined, null, '', '   ']) assert.ok(!confirmed(notice({statusType: 'restored', customNote})) && notice({statusType: 'restored', customNote}).includes('We have not yet checked a new brief'));
  for (const statusType of [...STATUSES.slice(1), 'fixed', 'constructor', '', null, undefined]) for (const customNote of [undefined, CHECKED]) assert.ok(!confirmed(notice({statusType, customNote})), String(statusType));
  for (const statusType of ['fixed', 'constructor', '', null, undefined]) assert.ok(notice({statusType}).includes('We have not confirmed whether the daily briefs are running normally.'), String(statusType));
  // No cause, no watch around the clock, no promise of the next brief, no praise of the service.
  for (const statusType of [...STATUSES, 'fixed']) {
    for (const customNote of [undefined, CHECKED]) assert.doesNotMatch(notice({statusType, customNote}), /operational|operating normally|all systems|fully|monitor|engineer|our team|failover|reliab|will (?:resume|notify|provide|be back)|next scheduled|shortly|trust/im, statusType);
  }
  // The note is a person's own text and stays text. The time is Malaysia's, whatever the host's clock says.
  const typed = notice({statusType: ' Degraded ', customNote: 'Gold <b>and</b> oil & more'});
  assert.ok(typed.includes('Some figures may be missing\n<i>Thursday, September 10, 2026 at 8:00 PM, Malaysia time</i>\n') && typed.includes('<b>Note:</b> Gold &lt;b&gt;and&lt;/b&gt; oil &amp; more\n'));
  assert.ok(notice({statusType: 'scheduled_downtime', customNote: 'Sat Jan 2, 10:00 to 12:00'}).includes('<b>When:</b> Sat Jan 2') && notice({statusType: 'scheduled_downtime'}).includes('The time is not fixed yet.'));
});
