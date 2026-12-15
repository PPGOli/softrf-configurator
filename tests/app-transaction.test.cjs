const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function sentence(body) {
  let checksum = 0;
  for (const character of body) checksum ^= character.charCodeAt(0);
  return `$${body}*${checksum.toString(16).toUpperCase().padStart(2, '0')}\r\n`;
}

function fixture() {
  let timerId = 0;
  const timers = new Map(), writes = [], statuses = [], finished = [];
  const context = vm.createContext({
    window: {},
    setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'appinventor-source', 'assets', 'mb-ble.js'), 'utf8'), context);
  const bridge = { setWebViewString(value) { writes.push(value); } };
  const transaction = context.softRFAppTransaction(bridge, value => statuses.push(value),
    error => finished.push(error));
  const commands = [sentence('PSRFS,0,txn_count,1').trim(), sentence('PSRFS,0,units,2').trim(), '$PSRFC,SAV*3C'];
  return {
    transaction, commands, writes, statuses, finished, bridge,
    expire() { const callback = [...timers.values()].at(-1); assert.ok(callback); callback(); },
  };
}

test('Android transaction waits for each checksummed acknowledgement before saving', () => {
  const f = fixture();
  assert.equal(f.transaction.start(f.commands), true);
  assert.deepEqual(f.writes, ['bridge:send-start']);
  f.transaction.poll('send:ready');
  assert.equal(f.writes.at(-1), f.commands[0]);
  const ack = sentence('PSRFS,OK,STAGED');
  f.transaction.poll(`rx|${ack.slice(0, 8)}`);
  assert.equal(f.writes.length, 2);
  f.transaction.poll(`rx|${ack}`);
  assert.equal(f.writes.at(-1), f.commands[1]);
  f.transaction.poll(`rx|${ack}`);
  assert.equal(f.writes.length, 3);
  f.transaction.poll(`rx|${ack}${ack}`);
  assert.equal(f.writes.at(-1), '$PSRFC,SAV*3C');
  assert.match(f.statuses.at(-1), /not confirmed/);
  f.transaction.poll('send:disconnected');
  assert.equal(f.writes.at(-1), 'bridge:send-stop');
  assert.match(f.statuses.at(-1), /read settings to verify/i);
});

test('invalid checksums, errors, and timeouts never trigger save', () => {
  const f = fixture();
  f.transaction.start(f.commands);
  f.transaction.poll('send:ready');
  f.transaction.poll('rx|$PSRFS,OK,STAGED*00\r\n');
  assert.equal(f.writes.length, 2);
  f.expire();
  assert.ok(!f.writes.includes('$PSRFC,SAV*3C'));
  assert.match(f.statuses.at(-1), /Save was not sent/);
  const rejected = fixture();
  rejected.transaction.start(rejected.commands);
  rejected.transaction.poll('send:ready');
  rejected.transaction.poll(`rx|${sentence('PSRFS,ERR,READ_ONLY')}`);
  assert.deepEqual(rejected.finished, ['READ_ONLY']);
  assert.ok(!rejected.writes.includes('$PSRFC,SAV*3C'));
});

test('disconnect and duplicate acknowledgements cannot advance multiple commands', () => {
  const f = fixture();
  f.transaction.start(f.commands);
  f.transaction.poll('send:ready');
  const ack = sentence('PSRFS,OK,STAGED');
  f.transaction.poll(`rx|${ack}${ack}`);
  assert.equal(f.writes.at(-1), f.commands[1]);
  assert.ok(!f.writes.includes('$PSRFC,SAV*3C'));
  f.transaction.poll('send:disconnected');
  assert.match(f.statuses.at(-1), /Save was not sent/);
});

test('response overflow ends the transaction without saving', () => {
  const f = fixture();
  f.transaction.start(f.commands);
  f.transaction.poll('send:ready');
  f.transaction.poll('overflow|');
  assert.equal(f.transaction.active(), false);
  assert.match(f.statuses.at(-1), /overflowed/);
  assert.ok(!f.writes.includes('$PSRFC,SAV*3C'));
});

test('bridge exceptions end the transaction and report the failure', () => {
  const f = fixture();
  f.bridge.setWebViewString = value => {
    if (value !== 'bridge:send-stop') throw new Error('bridge unavailable');
    f.writes.push(value);
  };
  f.transaction.start(f.commands);
  assert.equal(f.transaction.active(), false);
  assert.match(f.statuses.at(-1), /bridge unavailable.*Save was not sent/i);
  assert.deepEqual(f.writes, ['bridge:send-stop']);
});

test('save timeout remains unconfirmed', () => {
  const f = fixture();
  f.transaction.start(f.commands);
  f.transaction.poll('send:ready');
  const ack = sentence('PSRFS,OK,STAGED');
  f.transaction.poll(`rx|${ack}`);
  f.transaction.poll(`rx|${ack}${ack}`);
  f.expire();
  assert.match(f.statuses.at(-1), /not confirmed/i);
  assert.equal(f.transaction.active(), false);
});
