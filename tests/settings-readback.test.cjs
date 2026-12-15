const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.value = '';
    this.textContent = '';
  }
  get value() { return this._value; }
  set value(value) { this._value = String(value); }
  append(...children) {
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
    }
  }
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }
  get options() { return this.children; }
  closest() { return this.parent; }
  querySelector(selector) {
    if (selector === 'label') return this.children.find(child => child.tagName === 'LABEL');
    return this.querySelectorAll(selector)[0];
  }
  querySelectorAll(selector) {
    return this.children.flatMap(child => [
      ...(selector === '[data-setting]' && child.dataset.setting ? [child] : []),
      ...(selector === '[data-mask-key]' && child.dataset.maskKey ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  addEventListener() {}
  setAttribute(name, value) { this[name] = value; }
  getAttribute(name) { return this[name]; }
  matches(selector) { return selector === '[data-setting]' && !!this.dataset.setting; }
}

function createPage(filename, profile = 'm1', search = '', useBridge = true) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'appinventor-source', 'assets', filename), 'utf8');
  const inlineScript = html.match(/<script>([\s\S]*?)<\/script>/);
  const script = inlineScript ? inlineScript[1] : fs.readFileSync(path.join(__dirname, '..', 'appinventor-source', 'assets', 'mb-settings.js'), 'utf8');
  const elements = new Map();
  const document = {
    body: { dataset: { settingsPage: filename === 'mb-io-settings.html' ? 'io' : 'device' } },
    createElement: tag => new Element(tag),
    querySelector() { return new Element('button'); },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element('div'));
      return elements.get(id);
    },
  };
  let bridgeValue = '';
  const commands = [];
  const timers = new Map();
  let nextTimer = 0;
  const bridge = {
    setWebViewString(value) { commands.push(value); bridgeValue = value; },
    getWebViewString() { return bridgeValue; },
  };
  const context = vm.createContext({
    document, navigator: {}, window: { AppInventor: useBridge ? bridge : undefined, location: { search }, addEventListener() {} },
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); }, setInterval() {},
    TextEncoder, TextDecoder, URLSearchParams,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'appinventor-source', 'assets', 'mb-ble.js'), 'utf8'), context);
  vm.runInContext(script, context);
  if (filename === 'mb-io-settings.html' && profile) context.setOutputProfile(profile);
  return {
    context, commands, elements,
    setBridge(value) { bridgeValue = value; },
    runTimeout(delay) {
      const timer = [...timers].find(([, item]) => item.delay === delay);
      assert.ok(timer, `no timeout for ${delay}ms`);
      timers.delete(timer[0]);
      timer[1].callback();
    },
    control(key) {
      return document.getElementById('form').querySelectorAll('[data-setting]')
        .find(control => control.dataset.setting === key);
    },
  };
}

test('settings pages reject corrupt framed readbacks without discarding valid ones', async () => {
  for (const [filename, key] of [
    ['mb-radio-settings.html', 'protocol'],
    ['mb-io-settings.html', 'nmea_g'],
    ['mb-display-settings.html', 'rotate'],
  ]) {
    const page = createPage(filename);
    await page.context.pollSettings();
    const initial = page.context.sentence(`PSRFS,0,${key},1`);
    const changed = page.context.sentence(`PSRFS,0,${key},2`);
    page.context.receiveChunk(`${initial}\r\n`);
    assert.equal(page.control(key).dataset.current, '1');
    const wrongChecksum = changed.slice(0, -2) + (changed.endsWith('00') ? 'FF' : '00');
    page.context.receiveChunk(`${wrongChecksum}\r\n${changed.slice(0, -3)}\r\n${changed}junk\r\n`);
    assert.equal(page.control(key).dataset.current, '1');
    page.context.receiveChunk(`${changed}\r\n`);
    assert.equal(page.control(key).dataset.current, '2');
  }
});

test('Info page model and software choose the verified M1 profile', async () => {
  const page = createPage('mb-io-settings.html', '');
  assert.equal(page.control('nmea_out').disabled, true);
  await page.context.pollSettings();
  deliver(page, 'nmea_g,01\r\n');
  assert.equal(page.control('nmea_g').disabled, true);
  page.setBridge('info|Handheld Edition|OO211');
  page.context.pollBridge();
  assert.match(page.elements.get('device-info-status').textContent, /Detected ThinkNode M1/);
  assert.equal(page.control('nmea_g').disabled, false);
  assert.deepEqual(page.control('nmea_out').options.map(option => option.value), ['', '0', '4', '5']);
  page.setBridge('info|Handheld Edition|OO211|Other SoftRF devices');
  page.context.pollBridge();
  assert.ok(page.control('nmea_out').options.some(option => String(option.value) === '2'));
});

test('known M1 firmware and renamed manual selection enable the I/O profile', () => {
  for (const version of ['OO211', '122', 'OO212', 'OO213']) {
    const page = createPage('mb-io-settings.html', '');
    page.setBridge(`info|Handheld Edition|${version}`);
    page.context.pollBridge();
    assert.equal(page.control('nmea_out').disabled, false);
    assert.match(page.elements.get('device-info-status').textContent, new RegExp(version));
  }
  const page = createPage('mb-io-settings.html', '');
  page.setBridge('info|Handheld Edition|unknown|Handheld Edition (Thinknode M1)');
  page.context.pollBridge();
  assert.equal(page.control('nmea_out').disabled, false);
  assert.deepEqual(page.control('nmea_out').options.map(option => option.value), ['', '0', '4', '5']);
});

test('unverified device info does not guess capabilities or discard manual choice', () => {
  const page = createPage('mb-io-settings.html', '');
  page.setBridge('info|Handheld Edition|MB210');
  page.context.pollBridge();
  assert.equal(page.control('nmea_out').disabled, true);
  assert.match(page.elements.get('device-info-status').textContent, /not been verified/);
  page.setBridge('info|Handheld Edition|OO211|Other SoftRF devices');
  page.context.pollBridge();
  assert.match(page.elements.get('device-info-status').textContent, /Other SoftRF devices.*profile selected on Info/);
  assert.ok(page.control('nmea_out').options.some(option => String(option.value) === '2'));
  page.setBridge('info|Handheld Edition|OO211|Other SoftRF-MB devices');
  page.context.pollBridge();
  assert.match(page.elements.get('device-info-status').textContent, /profile selected on Info/);
  assert.ok(page.control('nmea_out').options.some(option => String(option.value) === '2'));
  page.setBridge('info|Handheld Edition|OO211|Automatic (use device information)');
  page.context.pollBridge();
  assert.deepEqual(page.control('nmea_out').options.map(option => option.value), ['', '0', '4', '5']);
});

test('standalone detection reads the Bluetooth device information service', async () => {
  const page = createPage('mb-io-settings.html', '');
  page.context.window.AppInventor = undefined;
  const requested = [];
  page.context.testDevice = { gatt: { connected: true, async getPrimaryService(uuid) {
    requested.push(uuid);
    return { async getCharacteristic(id) {
      requested.push(id);
      return { async readValue() {
        return new TextEncoder().encode(id === 0x2a24 ? 'Handheld Edition' : 'OO211');
      } };
    } };
  } } };
  vm.runInContext('bleDevice = testDevice', page.context);
  await page.context.requestDeviceInfo();
  assert.deepEqual(requested, [0x180a, 0x2a24, 0x2a28]);
  assert.match(page.elements.get('device-info-status').textContent, /Detected ThinkNode M1/);
  page.context.testDevice.gatt.getPrimaryService = async () => { throw new Error('service unavailable'); };
  await page.context.requestDeviceInfo();
  assert.match(page.elements.get('device-info-status').textContent, /service unavailable/);
});

test('standalone I/O applies the profile selected on Info even when detection differs or fails', async () => {
  const page = createPage('mb-io-settings.html', '', '?profile=general', false);
  page.context.applyDeviceInfo('Handheld Edition', 'OO211');
  assert.ok(page.control('nmea_out').options.some(option => String(option.value) === '2'));
  assert.match(page.elements.get('device-info-status').textContent, /selected on Info/);
  page.context.testDevice = { gatt: { connected: true, async getPrimaryService() { throw new Error('unavailable'); } } };
  vm.runInContext('bleDevice = testDevice', page.context);
  await page.context.requestDeviceInfo();
  assert.match(page.elements.get('device-info-status').textContent, /unavailable.*profile selected on Info/);
});

function deliver(page, data) {
  for (let i = 0; i < data.length; i += 7) {
    page.setBridge(`rx|${data.slice(0, i + 7)}`);
    if (i % 35 === 0) page.context.pollBridge();
  }
  page.context.pollBridge();
  page.context.finishRead();
  while (vm.runInContext('typeof retryKey !== "undefined" && retryKey', page.context)) {
    const key = vm.runInContext('retryKey', page.context);
    const value = key === 'antighost' ? '1' : '00';
    data += `${page.context.sentence(`PSRFS,0,${key},${value}`)}\r\n`;
    page.setBridge(`rx|${data}`);
    page.context.pollBridge();
    page.context.finishRead();
  }
}

test('missing I/O mask is queried separately and preserves unexposed bits', async () => {
  const page = createPage('mb-io-settings.html', '');
  page.setBridge('info|Handheld Edition|OO212');
  page.context.pollBridge();
  await page.context.pollSettings();
  const keys = ['nmea_g', 'nmea_s', 'nmea_t', 'nmea_e', 'nmea_d', 'nmea2_g', 'nmea2_s', 'nmea2_t', 'nmea2_e', 'nmea2_d'];
  const bulk = keys.filter(key => key !== 'nmea2_g').map(key => `${key},00\r\n`).join('');
  page.setBridge(`rx|${bulk}`);
  page.context.pollBridge();
  page.runTimeout(1500);
  assert.equal(page.commands.at(-1), page.context.sentence('PSRFS,0,nmea2_g,?'));
  const reply = page.context.sentence('PSRFS,0,nmea2_g,31');
  page.setBridge(`rx|${bulk}${reply.slice(0, -2)}00\r\n`);
  page.context.pollBridge();
  assert.equal(page.control('nmea2_g').disabled, true);
  page.setBridge(`rx|${bulk}${reply.slice(0, -2)}00\r\n${reply}\r\n`);
  page.context.pollBridge();
  page.runTimeout(0);
  const control = page.control('nmea2_g');
  assert.equal(control.disabled, false);
  assert.equal(control.value, '01');
  control.value = '03';
  page.context.markChanged({ target: control });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea2_g,33\*/);
});

test('I/O masks remain disabled and identify missing settings if individual reads fail', async () => {
  const page = createPage('mb-io-settings.html');
  await page.context.pollSettings();
  const keys = ['nmea_g', 'nmea_s', 'nmea_t', 'nmea_e', 'nmea_d', 'nmea2_g', 'nmea2_s', 'nmea2_t', 'nmea2_e', 'nmea2_d'];
  const bulk = keys.filter(key => key !== 'nmea_g').map(key => `${key},00\r\n`).join('');
  page.setBridge(`rx|${bulk}`);
  page.context.pollBridge();
  page.runTimeout(1500);
  page.runTimeout(2000);
  assert.equal(page.control('nmea_g').disabled, true);
  assert.match(page.elements.get('read-status').textContent, /nmea_g/);
});

test('a failed I/O retry does not prevent reading another missing mask', async () => {
  const page = createPage('mb-io-settings.html');
  await page.context.pollSettings();
  const keys = ['nmea_g', 'nmea_s', 'nmea_t', 'nmea_e', 'nmea_d', 'nmea2_g', 'nmea2_s', 'nmea2_t', 'nmea2_e', 'nmea2_d'];
  const bulk = keys.filter(key => key !== 'nmea_g' && key !== 'nmea2_g').map(key => `${key},00\r\n`).join('');
  page.setBridge(`rx|${bulk}`);
  page.context.pollBridge();
  page.runTimeout(1500);
  assert.equal(page.commands.at(-1), page.context.sentence('PSRFS,0,nmea_g,?'));
  page.runTimeout(2000);
  assert.equal(page.commands.at(-1), page.context.sentence('PSRFS,0,nmea2_g,?'));
  page.setBridge(`rx|${bulk}${page.context.sentence('PSRFS,0,nmea2_g,81')}\r\n`);
  page.context.pollBridge();
  page.runTimeout(0);
  assert.equal(page.control('nmea_g').disabled, true);
  assert.equal(page.control('nmea2_g').disabled, false);
  assert.match(page.elements.get('read-status').textContent, /nmea_g/);
});

test('corrupted bulk ghost removal is recovered by an individual read without losing edits', async () => {
  const page = createPage('mb-radio-settings.html');
  await page.context.pollSettings();
  const bulk = 'protocol,7\r\nviewmode,6 # 0=status ...antighost,1 #team,ABC123\r\n';
  page.setBridge(`rx|${bulk}`);
  page.context.pollBridge();
  const ghost = page.control('antighost');
  ghost.value = '2';
  page.context.markChanged({ target: ghost });
  page.runTimeout(1500);
  assert.equal(page.commands.at(-1), '$PSRFS,0,antighost,?*12');
  assert.equal(page.commands.includes('bridge:stop'), false);
  assert.equal(page.elements.get('output').textContent, '');
  page.setBridge(`rx|${bulk}$PSRFS,0,antighost,1*1C\r\n`);
  page.context.pollBridge();
  page.runTimeout(0);
  assert.equal(ghost.dataset.current, '1');
  assert.equal(ghost.value, '2');
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,antighost,2\*/);
  assert.ok(page.commands.includes('bridge:stop'));
});

test('ghost removal retry is bounded and reports a missing reply', async () => {
  const page = createPage('mb-radio-settings.html');
  await page.context.pollSettings();
  page.setBridge('rx|protocol,7\r\n');
  page.context.pollBridge();
  page.runTimeout(1500);
  page.runTimeout(2000);
  assert.equal(page.commands.filter(command => command === '$PSRFS,0,antighost,?*12').length, 1);
  assert.match(page.elements.get('read-status').textContent, /not reported.*ghost removal/i);
  assert.equal(page.control('antighost').value, '');
});

test('ghost removal retry still ends when unrelated Bluetooth data keeps arriving', async () => {
  const page = createPage('mb-radio-settings.html');
  await page.context.pollSettings();
  page.setBridge('rx|protocol,7\r\n');
  page.context.pollBridge();
  page.runTimeout(1500);
  page.setBridge('rx|protocol,7\r\n$GPRMC,unrelated\r\n');
  page.context.pollBridge();
  page.runTimeout(2000);
  assert.match(page.elements.get('read-status').textContent, /not reported.*ghost removal/i);
  assert.ok(page.commands.includes('bridge:stop'));
});

test('ghost removal already read and I/O pages do not issue a retry', async () => {
  for (const [filename, data] of [['mb-radio-settings.html', 'antighost,1\r\n'], ['mb-io-settings.html', 'nmea_out,5\r\n']]) {
    const page = createPage(filename);
    await page.context.pollSettings();
    deliver(page, data);
    assert.equal(page.commands.some(command => command.includes('antighost,?')), false);
  }
});

test('NMEA output labels omit internal setting names', () => {
  const page = createPage('mb-io-settings.html');
  for (const [key, label] of [
    ['nmea_out', 'Output port'], ['nmea_g', 'GNSS'], ['nmea_s', 'Sensors'], ['nmea_t', 'Traffic'], ['nmea_e', 'External'], ['nmea_d', 'Debug'],
    ['nmea_out2', 'Output port'], ['nmea2_g', 'GNSS'], ['nmea2_s', 'Sensors'], ['nmea2_t', 'Traffic'], ['nmea2_e', 'External'], ['nmea2_d', 'Debug'],
  ]) {
    assert.equal(page.control(key).parent.querySelector('label').textContent, label);
  }
});

test('GNSS talker conversion reads back and sends a staged setting', () => {
  const page = createPage('mb-io-settings.html');
  page.context.receiveLine('config_transaction,1');
  page.context.receiveLine('gn_to_gp,0');
  const control = page.control('gn_to_gp');
  assert.equal(control.value, '0');
  control.value = '1';
  page.context.markChanged({ target: control });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,gn_to_gp,1\*/);
});

test('GNSS talker conversion cannot be sent without readback on older firmware', () => {
  const page = createPage('mb-io-settings.html');
  const control = page.control('gn_to_gp');
  control.value = '1';
  page.context.markChanged({ target: control });
  assert.doesNotMatch(page.elements.get('output').textContent, /\$PSRFS,0,gn_to_gp,1/);
});

test('radio readback retains fragmented rapid notifications and clears stale values', async () => {
  const page = createPage('mb-radio-settings.html');
  await page.context.pollSettings();
  deliver(page, 'SoftRF version: MB209, settings loaded from: file\r\nprotocol,7 # Latest\r\nband,1\r\nacft_type,7\r\n');
  assert.equal(page.control('protocol').value, '7');
  assert.equal(page.control('protocol').options.find(option => option.value == 7).textContent, 'FLRM.V7');
  assert.equal(page.control('band').value, '1');
  assert.equal(page.control('acft_type').value, '7');
  assert.equal(page.elements.get('storage-status').textContent, 'Settings loaded from: file');
  assert.equal(page.elements.get('output').textContent, '');
  assert.deepEqual(page.commands, ['bridge:ready', '$PSRFS,?*57', 'bridge:storage:file', '$PSRFS,0,antighost,?*12', 'bridge:stop']);
  await page.context.pollSettings();
  assert.equal(page.control('protocol').value, '');
  deliver(page, 'protocol,8\r\n');
  assert.equal(page.control('protocol').value, '8');
  assert.equal(page.elements.get('output').textContent, '');
});

test('dropdowns show unread placeholders without offering keep-current choices', async () => {
  for (const filename of ['mb-radio-settings.html', 'mb-io-settings.html', 'mb-display-settings.html']) {
    const page = createPage(filename);
    const selects = page.elements.get('form').querySelectorAll('[data-setting]').filter(control => control.tagName === 'SELECT');
    for (const control of selects) {
      assert.equal(control.options.some(option => option.textContent === 'Keep current'), false);
      assert.equal(control.options[0].disabled, true);
      assert.equal(control.options[0].hidden, true);
      assert.equal(control.value, '');
    }
    await page.context.pollSettings();
    deliver(page, filename === 'mb-io-settings.html' ? 'nmea_out,5\r\n' : filename === 'mb-radio-settings.html' ? 'protocol,7\r\n' : 'units,0\r\n');
    assert.equal(page.elements.get('output').textContent, '');
  }
});

test('M1 device options reflect firmware and preserve unsupported readbacks', async () => {
  const page = createPage('mb-radio-settings.html');
  assert.equal(page.control('mode').disabled, true);
  await page.context.pollSettings();
  deliver(page, 'mode,1\r\nvolume,3\r\nrotate,2\r\npointer,1\r\nacft_type,11\r\n');
  page.context.applyDeviceInfo('Handheld Edition', 'OO211');
  for (const [key, supported, reported] of [
    ['mode', ['0', '4', '9'], '1'],
    ['volume', ['0', '1', '2'], '3'],
    ['pointer', ['2'], '1'],
  ]) {
    const control = page.control(key);
    assert.deepEqual(control.options.filter(option => option.value && !option.disabled).map(option => String(option.value)), supported);
    assert.equal(control.value, reported);
    assert.equal(control.options.find(option => option.value === reported).disabled, true);
  }
  assert.equal(page.control('acft_type').options.find(option => option.value == 11).textContent, 'Balloon');
  assert.equal(page.control('acft_type').options.find(option => option.value == 13).textContent, 'UAV');
  assert.equal(page.control('viewmode').options.some(option => String(option.value) === '3'), true);
  assert.equal(page.control('viewmode').options.some(option => String(option.value) === '5'), false);
  assert.equal(page.control('viewmode').options.some(option => String(option.value) === '7'), true);
  assert.equal(page.elements.get('output').textContent, '');
  page.control('mode').value = '9';
  page.context.markChanged({ target: page.control('mode') });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,mode,9\*/);
  page.context.setOutputProfile('general');
  page.control('volume').value = '3';
  page.context.markChanged({ target: page.control('volume') });
  page.context.setOutputProfile('m1');
  assert.equal(page.control('volume').value, '3');
  assert.match(page.elements.get('status').textContent, /Choose an available option/);
  assert.equal(page.elements.get('output').textContent, '');
});

test('M1 screen rotation offers all angles and sends the selected value', async () => {
  const page = createPage('mb-radio-settings.html');
  await page.context.pollSettings();
  deliver(page, 'rotate,0\r\n');
  page.context.applyDeviceInfo('Handheld Edition', 'OO212');
  const rotation = page.control('rotate');
  assert.equal(rotation.disabled, false);
  assert.deepEqual(rotation.options.filter(option => option.value && !option.disabled).map(option => String(option.value)), ['0', '1', '2', '3']);
  rotation.value = '2';
  page.context.markChanged({ target: rotation });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,rotate,2\*/);
});

test('radio protocol names match firmware codes and command keys', async () => {
  const page = createPage('mb-radio-settings.html');
  await page.context.pollSettings();
  deliver(page, 'protocol,7\r\naltprotocol,5\r\nflr_adsl,0\r\n');
  for (const key of ['protocol', 'altprotocol']) {
    const options = page.control(key).options;
    for (const [value, label] of [['1', 'OGNTP'], ['2', 'PilotAware (PAW)'], ['5', 'FANET'], ['7', 'FLRM.V7'], ['8', 'ADS-L']]) {
      assert.equal(options.find(option => String(option.value) === value).textContent, label);
    }
    assert.equal(options.some(option => String(option.value) === '6'), false);
  }
  const alt = page.control('altprotocol');
  alt.value = '2';
  page.context.markChanged({ target: alt });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,altprotocol,2\*/);
});

test('alternate None is sent when changed and readback remains distinct from an edit', async () => {
  const page = createPage('mb-radio-settings.html');
  page.context.applyDeviceInfo('Handheld Edition', 'OO212');
  await page.context.pollSettings();
  deliver(page, 'protocol,7\r\naltprotocol,5\r\n');
  const alternate = page.control('altprotocol');
  const readback = alternate.parent.children.find(child => child.className === 'protocol-readback');
  assert.equal(readback.textContent, 'Device last reported: FANET.');
  alternate.value = '0';
  page.context.markChanged({ target: alternate });
  assert.equal(page.elements.get('output').textContent, '$PSRFS,0,altprotocol,0*07\n$PSRFC,SAV*3C');
  await page.context.pollSettings();
  assert.equal(readback.textContent, 'Device value not read.');
  deliver(page, 'protocol,7\r\naltprotocol,5\r\n');
  assert.equal(alternate.value, '0');
  assert.equal(readback.textContent, 'Device last reported: FANET.');
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,altprotocol,0\*07/);
  await page.context.pollSettings();
  deliver(page, 'protocol,7\r\naltprotocol,0\r\n');
  assert.equal(alternate.value, '0');
  assert.equal(readback.textContent, 'Device last reported: None.');
  assert.equal(page.elements.get('output').textContent, '');
});

test('M1 rejects unsupported radio pairs but accepts reversed pairs and None', async () => {
  const page = createPage('mb-radio-settings.html');
  page.context.applyDeviceInfo('Handheld Edition', 'OO212');
  await page.context.pollSettings();
  deliver(page, 'protocol,1\r\naltprotocol,0\r\n');
  const primary = page.control('protocol');
  const alternate = page.control('altprotocol');
  alternate.value = '5';
  page.context.markChanged({ target: alternate });
  assert.match(page.elements.get('status').textContent, /combination is not supported/);
  assert.equal(page.elements.get('output').textContent, '');
  primary.value = '5';
  alternate.value = '1';
  page.context.markChanged({ target: primary });
  page.context.markChanged({ target: alternate });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,protocol,5\*/);
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,altprotocol,1\*/);
  primary.value = '1';
  page.context.markChanged({ target: primary });
  assert.match(page.elements.get('status').textContent, /combination is not supported/);
  alternate.value = '0';
  page.context.markChanged({ target: alternate });
  assert.equal(page.elements.get('status').textContent, 'No changes selected.');
});

test('radio-pair validation does not guess missing values or restrict other devices', async () => {
  const page = createPage('mb-radio-settings.html');
  page.context.applyDeviceInfo('Handheld Edition', 'OO212');
  await page.context.pollSettings();
  deliver(page, 'altprotocol,0\r\n');
  const alternate = page.control('altprotocol');
  alternate.value = '5';
  page.context.markChanged({ target: alternate });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,altprotocol,5\*/);
  page.context.receiveLine('protocol,8');
  assert.match(page.elements.get('status').textContent, /combination is not supported/);
  page.context.setOutputProfile('general');
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,altprotocol,5\*/);
});

test('M1 radio pairing accepts the firmware-supported directed combinations', async () => {
  const page = createPage('mb-radio-settings.html');
  page.context.applyDeviceInfo('Handheld Edition', 'OO212');
  await page.context.pollSettings();
  deliver(page, 'protocol,7\r\naltprotocol,0\r\n');
  const primary = page.control('protocol');
  const alternate = page.control('altprotocol');
  const allowed = { '1': ['7', '8'], '2': ['1', '5', '7', '8'], '5': ['1', '2', '7', '8'], '7': ['1', '2', '5', '8'], '8': ['1', '7'] };
  for (const main of Object.keys(allowed)) {
    for (const alt of Object.keys(allowed)) {
      primary.value = main;
      alternate.value = alt;
      page.context.markChanged({ target: primary });
      page.context.markChanged({ target: alternate });
      const output = page.elements.get('output').textContent;
      if (allowed[main].includes(alt)) {
        assert.match(output, new RegExp(`\\$PSRFS,0,altprotocol,${alt}\\*`), `${main} + ${alt}`);
      } else {
        assert.equal(output, '', `${main} + ${alt}`);
        assert.match(page.elements.get('status').textContent, /combination is not supported/);
      }
    }
  }
});

test('legacy protocol readback is shown but cannot be selected or sent accidentally', async () => {
  for (const key of ['protocol', 'altprotocol']) {
    const page = createPage('mb-radio-settings.html');
    await page.context.pollSettings();
    deliver(page, `${key},6\r\n`);
    const control = page.control(key);
    const legacy = control.options.find(option => String(option.value) === '6');
    assert.equal(control.value, '6');
    assert.equal(legacy.textContent, 'Legacy (reported by device)');
    assert.equal(legacy.hidden, true);
    assert.equal(legacy.disabled, true);
    assert.equal(page.elements.get('output').textContent, '');
    control.value = '7';
    page.context.markChanged({ target: control });
    assert.match(page.elements.get('output').textContent, new RegExp(`\\$PSRFS,0,${key},7\\*`));
  }
});

test('e-paper ghost removal supports the firmware 10-minute option', async () => {
  for (const filename of ['mb-radio-settings.html', 'mb-display-settings.html']) {
    const page = createPage(filename);
    await page.context.pollSettings();
    deliver(page, 'antighost,4\r\n');
    const control = page.control('antighost');
    assert.equal(control.options.find(option => String(option.value) === '4').textContent, '10 minutes');
    assert.equal(control.value, '4');
    control.value = '2';
    page.context.markChanged({ target: control });
    assert.match(page.elements.get('output').textContent, /\$PSRFS,0,antighost,2\*/);
  }
});

test('FANET name follows aircraft ID', () => {
  const page = createPage('mb-radio-settings.html');
  const group = page.control('aircraft_id').parent.parent;
  assert.equal(group.children.indexOf(page.control('fanet_name').parent), group.children.indexOf(page.control('aircraft_id').parent) + 1);
});

test('every device and I/O setting has labelled inline help without changing settings', () => {
  for (const filename of ['mb-radio-settings.html', 'mb-io-settings.html']) {
    const page = createPage(filename);
    for (const control of page.elements.get('form').querySelectorAll('[data-setting]')) {
      const help = control.parent.children.find(child => child.tagName === 'DETAILS');
      assert.ok(help, `missing help for ${control.dataset.setting}`);
      const [summary, description] = help.children;
      assert.equal(summary.tagName, 'SUMMARY');
      assert.match(summary.getAttribute('aria-label'), /^Help for .+/);
      assert.ok(description.textContent.length > 20);
      assert.equal(control.dataset.dirty, 'false');
    }
    page.context.updateOutput();
    assert.equal(page.elements.get('output').textContent, '');
    assert.deepEqual(page.commands, ['bridge:ready']);
  }
});

test('display readback selects values, preserves unknowns and writes the firmware key', async () => {
  const page = createPage('mb-display-settings.html');
  await page.context.pollSettings();
  deliver(page, 'epdidpref,3\r\nviewmode,9\r\nunits,0\r\n');
  const preference = page.control('epdidpref');
  assert.equal(preference.value, '3');
  assert.equal(page.control('viewmode').value, '9');
  assert.equal(page.control('viewmode').options.at(-1).textContent, '9 (reported by device)');
  assert.equal(page.elements.get('output').textContent, '');
  preference.value = '4';
  page.context.markChanged({ target: preference });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,epdidpref,4\*11/);
  await page.context.pollSettings();
  assert.equal(preference.value, '4');
  deliver(page, 'epdidpref,4\r\n');
  assert.equal(page.elements.get('output').textContent, '');
});

test('default view reports Settings for mode 6 and sends Status as mode 0', async () => {
  const page = createPage('mb-display-settings.html');
  await page.context.pollSettings();
  deliver(page, 'viewmode,6\r\n');
  const view = page.control('viewmode');
  assert.equal(view.value, '6');
  assert.equal(view.options.find(option => option.value == 6).textContent, 'Settings');
  view.value = '0';
  page.context.markChanged({ target: view });
  assert.equal(page.elements.get('output').textContent, '$PSRFS,0,viewmode,0*66\n$PSRFC,SAV*3C');
});

test('NMEA dropdowns read masks and preserve unrelated bits', async () => {
  const page = createPage('mb-io-settings.html');
  assert.equal(page.control('nmea_g').disabled, true);
  await page.context.pollSettings();
  deliver(page, 'nmea_out,5\r\nnmea_g,31\r\nnmea_s,03\r\nnmea_t,01\r\nnmea2_g,00\r\nlogflight,0\r\n');
  const gnss = page.control('nmea_g');
  assert.equal(gnss.value, '01');
  assert.equal(gnss.options[0].disabled, true);
  assert.equal(gnss.options.find(option => option.value === '03').textContent, '03 - GGA / RMC + GSA');
  assert.equal(page.control('nmea_s').value, '03');
  assert.equal(page.control('nmea2_g').value, '00');
  assert.equal(gnss.disabled, false);
  assert.equal(page.elements.get('output').textContent, '');
  gnss.value = '03';
  page.context.markChanged({ target: gnss });
  assert.match(page.elements.get('output').textContent, /^\$PSRFS,0,nmea_g,33\*[0-9A-F]{2}\n\$PSRFC,SAV\*3C$/);
  gnss.value = '01';
  page.context.markChanged({ target: gnss });
  assert.equal(page.elements.get('output').textContent, '');
});

test('NMEA controls enable individually during read but cannot be sent early', async () => {
  const page = createPage('mb-io-settings.html');
  await page.context.pollSettings();
  page.context.receiveChunk('nmea_g,31\r\n');
  const gnss = page.control('nmea_g');
  assert.equal(gnss.disabled, false);
  assert.equal(page.control('nmea_t').disabled, true);
  gnss.value = '03';
  page.context.markChanged({ target: gnss });
  assert.equal(page.elements.get('output').textContent, '');
  assert.match(page.elements.get('status').textContent, /Wait for the settings read/);
  page.context.receiveChunk('nmea_g,41\r\n');
  assert.equal(gnss.value, '03');
  page.context.receiveChunk('nmea_s,00\r\nnmea_t,00\r\nnmea_e,00\r\nnmea_d,00\r\nnmea2_g,00\r\nnmea2_s,00\r\nnmea2_t,00\r\nnmea2_e,00\r\nnmea2_d,00\r\n');
  page.context.finishRead();
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea_g,43\*/);
});

test('interrupted NMEA reads invalidate received masks and preserve unsent edits', async () => {
  for (const interruption of ['overflow|', 'rx|']) {
    const page = createPage('mb-io-settings.html');
    await page.context.pollSettings();
    page.setBridge('rx|nmea_g,31\r\n');
    page.context.pollBridge();
    const gnss = page.control('nmea_g');
    assert.equal(gnss.disabled, false);
    gnss.value = '03';
    page.context.markChanged({ target: gnss });
    page.setBridge(interruption);
    page.context.pollBridge();
    assert.equal(gnss.disabled, true);
    assert.equal(gnss.value, '03');
    assert.equal(page.elements.get('output').textContent, '');
    assert.match(page.elements.get('status').textContent, /Read nmea_g/);
  }
});

test('Android requests device profile before reading and falls back on timeout', () => {
  const page = createPage('mb-io-settings.html', '');
  page.setBridge('bridge:connected');
  page.context.pollBridge();
  assert.deepEqual(page.commands, ['bridge:ready', 'bridge:info']);
  page.setBridge('info|Handheld Edition|OO211');
  page.context.pollBridge();
  assert.equal(page.commands.at(-1), '$PSRFS,?*57');
  page.context.receiveChunk('nmea_g,01\r\n');
  assert.equal(page.control('nmea_g').disabled, false);
  const fallback = createPage('mb-io-settings.html', '');
  fallback.setBridge('bridge:connected');
  fallback.context.pollBridge();
  fallback.runTimeout(2000);
  assert.equal(fallback.commands.at(-1), '$PSRFS,?*57');
  assert.match(fallback.elements.get('device-info-status').textContent, /unavailable/);
});

test('M1 output options match firmware and preserve unsupported readback bits', async () => {
  const page = createPage('mb-io-settings.html');
  for (const key of ['nmea_out', 'nmea_out2', 'gdl90']) {
    assert.deepEqual(page.control(key).options.map(option => String(option.value)), ['', '0', '4', '5']);
  }
  assert.deepEqual(page.control('d1090').options.map(option => String(option.value)), ['', '0']);
  assert.equal(page.control('nmea_s').options.some(option => option.textContent.includes('AHRS')), false);
  await page.context.pollSettings();
  deliver(page, 'nmea_s,41\r\nnmea_out,2\r\n');
  assert.equal(page.control('nmea_out').value, '2');
  assert.equal(page.control('nmea_out').options.at(-1).disabled, true);
  const sensors = page.control('nmea_s');
  assert.equal(sensors.value, '01');
  sensors.value = '03';
  page.context.markChanged({ target: sensors });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea_s,43\*/);
});

test('M1 enables Dump1090 destinations only when firmware advertises support', async () => {
  const page = createPage('mb-io-settings.html');
  await page.context.pollSettings();
  deliver(page, 'config_d1090,1\r\nd1090,0\r\n');
  assert.deepEqual(page.control('d1090').options.map(option => String(option.value)), ['', '0', '4', '5']);
  await page.context.pollSettings();
  assert.deepEqual(page.control('d1090').options.map(option => String(option.value)), ['', '0']);
});

test('ported M1 advertises its limited primary GNSS and traffic masks', async () => {
  const page = createPage('mb-io-settings.html');
  await page.context.pollSettings();
  deliver(page, 'config_m1_nmea_t,1\r\nconfig_m1_nmea_g,1\r\nnmea_t,01\r\nnmea_g,01\r\n');
  const traffic = page.control('nmea_t');
  assert.deepEqual(traffic.options.map(option => String(option.value)), ['', '00', '01']);
  assert.equal(traffic.value, '01');
  assert.deepEqual(page.control('nmea_g').options.map(option => String(option.value)), ['', '00', '01']);
  assert.equal(page.control('nmea2_t').options.some(option => option.value === '04'), true);
  traffic.value = '00';
  page.context.markChanged({ target: traffic });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea_t,00\*/);
  await page.context.pollSettings();
  assert.equal(traffic.options.some(option => option.value === '04'), true);
});

test('traffic choices exclude mutually incompatible formats without hiding a reported value', async () => {
  const page = createPage('mb-io-settings.html');
  await page.context.pollSettings();
  deliver(page, 'nmea_t,89\r\n');
  const traffic = page.control('nmea_t');
  assert.equal(traffic.value, '09');
  assert.equal(traffic.options.find(option => option.value === '09').disabled, true);
  assert.equal(traffic.options.some(option => option.value === '0D'), false);
  assert.equal(page.elements.get('output').textContent, '');
  traffic.value = '08';
  page.context.markChanged({ target: traffic });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea_t,88\*/);
});

test('switching output profiles preserves edits and blocks unavailable choices', async () => {
  const page = createPage('mb-io-settings.html');
  page.context.showSettingsPage('primary');
  await page.context.pollSettings();
  deliver(page, 'nmea_out,5\r\nnmea_s,01\r\n');
  page.context.setOutputProfile('general');
  const sensors = page.control('nmea_s');
  sensors.value = '41';
  page.context.markChanged({ target: sensors });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea_s,41\*/);
  page.context.setOutputProfile('m1');
  assert.equal(sensors.value, '41');
  assert.equal(page.elements.get('output').textContent, '');
  assert.match(page.elements.get('status').textContent, /Choose an available option/);
  page.context.setOutputProfile('general');
  assert.equal(sensors.value, '41');
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea_s,41\*/);
});

test('NMEA edits merge with fresh readback and cannot be sent without it', async () => {
  const page = createPage('mb-io-settings.html');
  await page.context.pollSettings();
  deliver(page, 'nmea_g,01\r\n');
  const gsa = page.control('nmea_g');
  gsa.value = '03';
  page.context.markChanged({ target: gsa });
  await page.context.pollSettings();
  assert.equal(gsa.disabled, true);
  assert.equal(page.elements.get('output').textContent, '');
  assert.match(page.elements.get('status').textContent, /Wait for the settings read/);
  deliver(page, 'nmea_g,41\r\n');
  assert.equal(gsa.value, '03');
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea_g,43\*/);
});

test('debug dropdown reflects any nonzero mask and disables all debug bits', async () => {
  const page = createPage('mb-io-settings.html');
  await page.context.pollSettings();
  deliver(page, 'nmea_d,80\r\n');
  const debug = page.control('nmea_d');
  assert.equal(debug.value, '01');
  debug.value = '00';
  page.context.markChanged({ target: debug });
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea_d,00\*/);
});

test('invalid device mask cannot be edited or silently sent', async () => {
  const page = createPage('mb-io-settings.html');
  await page.context.pollSettings();
  deliver(page, 'nmea_g,ZZ\r\n');
  assert.equal(page.control('nmea_g').disabled, true);
  assert.match(page.elements.get('read-status').textContent, /Invalid nmea_g/);
  assert.equal(page.elements.get('output').textContent, '');
});

test('separate I/O page retains edits when switching between NMEA sections', async () => {
  const page = createPage('mb-io-settings.html');
  const device = createPage('mb-radio-settings.html');
  await page.context.pollSettings();
  deliver(page, 'tx_power,2\r\nnmea_t,01\r\nnmea2_g,00\r\nbaud_rate,4\r\n');
  assert.equal(page.control('nmea_p'), undefined);
  assert.equal(page.control('nmea2_p'), undefined);
  assert.equal(page.control('tx_power'), undefined);
  assert.equal(device.control('nmea_t'), undefined);
  assert.ok(device.control('tx_power'));
  assert.ok(device.control('viewmode'));
  page.context.showSettingsPage('primary');
  assert.equal(page.elements.get('primary-page-button')['aria-pressed'], 'true');
  assert.equal(page.control('nmea_t').parent.parent.hidden, false);
  assert.equal(page.control('nmea2_g').parent.parent.hidden, true);
  for (const key of ['baud_rate', 'gdl90', 'd1090']) {
    assert.equal(page.control(key).parent.parent.hidden, false);
    assert.equal(page.control(key).parent.parent.children.find(child => child.tagName === 'H2').textContent, 'Other output settings');
  }
  assert.equal(device.control('baud_rate'), undefined);
  const baud = page.control('baud_rate');
  assert.equal(baud.value, '4');
  baud.value = '6';
  page.context.markChanged({ target: baud });
  const traffic = page.control('nmea_t');
  assert.equal(traffic.tagName, 'SELECT');
  traffic.value = '05';
  page.context.markChanged({ target: traffic });
  page.context.showSettingsPage('secondary');
  assert.equal(traffic.parent.parent.hidden, true);
  const secondary = page.control('nmea2_g');
  assert.equal(secondary.parent.parent.hidden, false);
  assert.equal(page.control('gdl90').parent.parent.hidden, true);
  secondary.value = '01';
  page.context.markChanged({ target: secondary });
  page.context.showSettingsPage('primary');
  assert.equal(secondary.parent.parent.hidden, true);
  assert.equal(traffic.parent.parent.hidden, false);
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea_t,05\*/);
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,nmea2_g,01\*/);
  assert.match(page.elements.get('output').textContent, /\$PSRFS,0,baud_rate,6\*/);
});

test('team ID stays empty until read and preserves user edits', async () => {
  for (const filename of ['mb-radio-settings.html', 'mb-display-settings.html']) {
    const page = createPage(filename);
    const team = page.control('team');
    assert.equal(team.value, '');
    page.context.updateOutput();
    assert.equal(page.elements.get('output').textContent, '');
    await page.context.pollSettings();
    assert.equal(team.value, '');
    deliver(page, 'team,ABC123\r\n');
    assert.equal(team.value, 'ABC123');
    assert.equal(page.elements.get('output').textContent, '');
    team.value = '000000';
    page.context.markChanged({ target: team });
    assert.match(page.elements.get('output').textContent, /\$PSRFS,0,team,000000\*/);
    await page.context.pollSettings();
    deliver(page, 'team,ABC123\r\n');
    assert.equal(team.value, '000000');
    assert.match(page.elements.get('output').textContent, /\$PSRFS,0,team,000000\*/);
    const unreadPage = createPage(filename);
    await unreadPage.context.pollSettings();
    deliver(unreadPage, 'team,000000\r\n');
    assert.equal(unreadPage.control('team').value, '000000');
    assert.equal(unreadPage.elements.get('output').textContent, '');
  }
});

test('device settings combine display and radio edits in one save', async () => {
  const page = createPage('mb-radio-settings.html');
  await page.context.pollSettings();
  deliver(page, 'tx_power,2\r\nidpref,3\r\nviewmode,6\r\nteam,000000\r\n');
  assert.equal(page.control('epdidpref').value, '3');
  assert.equal(page.control('viewmode').value, '6');
  const preference = page.control('epdidpref');
  preference.value = '4';
  page.context.markChanged({ target: preference });
  const power = page.control('tx_power');
  power.value = '1';
  page.context.markChanged({ target: power });
  const team = page.control('team');
  team.value = 'BAD';
  page.context.markChanged({ target: team });
  assert.match(page.elements.get('status').textContent, /exactly six hexadecimal/);
  team.value = 'abc123';
  page.context.markChanged({ target: team });
  const output = page.elements.get('output').textContent;
  assert.match(output, /\$PSRFS,0,epdidpref,4\*11/);
  assert.match(output, /\$PSRFS,0,tx_power,1\*/);
  assert.match(output, /\$PSRFS,0,team,ABC123\*/);
  assert.equal(output.split('$PSRFC,SAV*3C').length - 1, 1);
});

test('new text and numeric settings reject invalid commands and allow clearing text', async () => {
  const page = createPage('mb-radio-settings.html');
  await page.context.pollSettings();
  deliver(page, 'igc_cs,ABC\r\nrfc,0\r\n');
  const callsign = page.control('igc_cs');
  callsign.value = 'BAD,ID';
  page.context.markChanged({ target: callsign });
  assert.equal(page.elements.get('output').textContent, '');
  assert.match(page.elements.get('status').textContent, /unsupported/);
  callsign.value = '';
  page.context.markChanged({ target: callsign });
  assert.match(page.elements.get('output').textContent, /^\$PSRFS,0,igc_cs,\*[0-9A-F]{2}/);
  const frequency = page.control('rfc');
  frequency.value = '31';
  page.context.markChanged({ target: frequency });
  assert.equal(page.elements.get('output').textContent, '');
  assert.match(page.elements.get('status').textContent, /-30 to 30/);
});

test('M1 wind view is recognized and selectable', async () => {
  const page = createPage('mb-display-settings.html');
  await page.context.pollSettings();
  deliver(page, 'viewmode,7\r\n');
  assert.equal(page.control('viewmode').options.find(option => option.value == 7).textContent, 'Wind (M1 OO211)');
  assert.equal(page.elements.get('output').textContent, '');
});

test('external pointer value 2 is shown as off', async () => {
  const page = createPage('mb-display-settings.html');
  await page.context.pollSettings();
  deliver(page, 'pointer,2\r\n');
  assert.equal(page.control('pointer').options.find(option => option.value == 2).textContent, 'Off');
});

test('bridge overflow and interruptions are reported rather than silently accepted', async () => {
  const page = createPage('mb-display-settings.html');
  await page.context.pollSettings();
  page.setBridge('rx|units,');
  page.context.pollBridge();
  page.setBridge('rx|u');
  page.context.pollBridge();
  assert.match(page.elements.get('read-status').textContent, /interrupted/);
  await page.context.pollSettings();
  page.setBridge('overflow|');
  page.context.pollBridge();
  assert.match(page.elements.get('read-status').textContent, /Too much Bluetooth data/);
});

test('standalone Bluetooth still sends the query and processes fragmented replies', async () => {
  const page = createPage('mb-radio-settings.html');
  const writes = [];
  page.context.window.AppInventor = undefined;
  page.context.testDevice = { gatt: { connected: true } };
  page.context.testCharacteristic = {
    properties: { write: true },
    async writeValueWithResponse(bytes) { writes.push(Buffer.from(bytes).toString()); },
  };
  vm.runInContext('bleDevice = testDevice; bleCharacteristic = testCharacteristic;', page.context);
  await page.context.pollSettings();
  page.context.receiveChunk('prot');
  page.context.receiveChunk('ocol,7 # Latest\r\nband,1\r\nantighost,1\r\n');
  page.context.finishRead();
  assert.equal(writes.join(''), '$PSRFS,?*57\n');
  assert.equal(page.control('protocol').value, '7');
  assert.equal(page.control('band').value, '1');
  assert.equal(page.elements.get('output').textContent, '');
});

test('standalone Bluetooth retries missing ghost removal and reads the reply', async () => {
  const page = createPage('mb-radio-settings.html', 'm1', '', false);
  const writes = [];
  page.context.testDevice = { gatt: { connected: true } };
  page.context.testCharacteristic = {
    properties: { write: true },
    async writeValueWithResponse(bytes) { writes.push(Buffer.from(bytes).toString()); },
  };
  vm.runInContext('bleDevice = testDevice; bleCharacteristic = testCharacteristic;', page.context);
  await page.context.pollSettings();
  page.context.receiveChunk('viewmode,6 # ...antighost,1 #team,ABC123\r\n');
  page.runTimeout(1500);
  await new Promise(resolve => setImmediate(resolve));
  page.runTimeout(20);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.join(''), '$PSRFS,?*57\n$PSRFS,0,antighost,?*12\n');
  page.context.receiveChunk('$PSRFS,0,antighost,1*1C\r\n');
  page.runTimeout(0);
  assert.equal(page.control('antighost').value, '1');
  assert.equal(page.elements.get('output').textContent, '');
});

test('standalone Bluetooth reports an individual-query write failure', async () => {
  const page = createPage('mb-radio-settings.html', 'm1', '', false);
  let writes = 0;
  page.context.testDevice = { gatt: { connected: true } };
  page.context.testCharacteristic = {
    properties: { write: true },
    async writeValueWithResponse() {
      if (++writes > 1) throw new Error('write failed');
    },
  };
  vm.runInContext('bleDevice = testDevice; bleCharacteristic = testCharacteristic;', page.context);
  await page.context.pollSettings();
  page.context.receiveChunk('protocol,7\r\n');
  page.runTimeout(1500);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(page.elements.get('read-status').textContent, /Could not read ghost removal: write failed/);
});

for (const filename of ['mb-radio-settings.html', 'mb-io-settings.html', 'mb-display-settings.html']) {
  test(`${filename} keeps setting labels clean after readback`, async () => {
    const page = createPage(filename);
    await page.context.pollSettings();
    const key = filename === 'mb-io-settings.html' ? 'nmea_out' : filename.startsWith('mb-radio') ? 'protocol' : 'units';
    const control = page.control(key);
    const label = control.parent.querySelector('label');
    const original = label.textContent;
    deliver(page, `${key},7\r\n`);
    assert.equal(label.textContent, original);
    assert.equal(control.value, '7');
    assert.equal(control.dataset.current, '7');
    assert.equal(page.elements.get('output').textContent, '');
  });

  test(`${filename} hides normal Android read statuses but retains errors and storage reporting`, async () => {
    const page = createPage(filename);
    assert.equal(page.elements.get('storage-status').hidden, true);
    assert.equal(page.elements.get('read-status').textContent, '');
    await page.context.pollSettings();
    assert.equal(page.elements.get('read-status').textContent, '');
    const setting = filename === 'mb-io-settings.html' ? 'nmea_out,5' : filename.startsWith('mb-radio') ? 'protocol,7' : 'units,0';
    deliver(page, `SoftRF version: MB209, settings loaded from: file\r\n${setting}\r\n`);
    assert.equal(page.elements.get('read-status').textContent, '');
    assert.ok(page.commands.includes('bridge:storage:file'));
    await page.context.pollSettings();
    page.context.finishRead();
    assert.match(page.elements.get('read-status').textContent, /No settings received/);
  });

  test(`${filename} reports the storage source to the Info page`, async () => {
    const page = createPage(filename);
    await page.context.pollSettings();
    deliver(page, 'SoftRF version: MB209, settings loaded from: EEPROM\r\n');
    assert.ok(page.commands.includes('bridge:storage:EEPROM'));
    await page.context.pollSettings();
    deliver(page, 'units,0\r\n');
    assert.equal(page.commands.at(-1), 'bridge:storage:Not reported');
  });

  test(`${filename} places read between disconnect and send`, () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'appinventor-source', 'assets', filename), 'utf8');
    const controls = html.match(/<div id="pc-ble-controls" hidden>([\s\S]*?)<\/div>/)[1];
    assert.ok(controls.indexOf('disconnectBluetooth()') < controls.indexOf('pollSettings()'));
    assert.ok(controls.indexOf('pollSettings()') < controls.indexOf('sendSettings()'));
    assert.equal((html.match(/onclick="pollSettings\(\)"/g) || []).length, 1);
  });

  test(`${filename} handles Android refresh without losing unsaved changes`, async () => {
    const page = createPage(filename);
    await page.context.pollSettings();
    const control = page.control(filename === 'mb-io-settings.html' ? 'nmea_out' : filename.startsWith('mb-radio') ? 'protocol' : 'units');
    control.value = filename === 'mb-io-settings.html' ? '4' : '1';
    page.context.markChanged({ target: control });
    page.setBridge('bridge:refresh');
    page.context.pollBridge();
    assert.equal(page.commands.at(-1), '$PSRFS,?*57');
    assert.equal(control.value, filename === 'mb-io-settings.html' ? '4' : '1');
    assert.equal(control.dataset.dirty, 'true');
  });

  test(`${filename} automatically reads only when the Android page is connected`, () => {
    const page = createPage(filename);
    assert.deepEqual(page.commands, ['bridge:ready']);
    page.setBridge('bridge:connected');
    page.context.pollBridge();
    if(filename === 'mb-display-settings.html') {
      assert.deepEqual(page.commands, ['bridge:ready', '$PSRFS,?*57']);
    } else {
      assert.deepEqual(page.commands, ['bridge:ready', 'bridge:info']);
      page.setBridge('info|Handheld Edition|OO211');
      page.context.pollBridge();
      assert.equal(page.commands.at(-1), '$PSRFS,?*57');
    }
    page.context.pollBridge();
    assert.equal(page.commands.length, filename === 'mb-display-settings.html' ? 2 : 3);

    const disconnected = createPage(filename);
    disconnected.setBridge('bridge:not-ready');
    disconnected.context.pollBridge();
    assert.deepEqual(disconnected.commands, ['bridge:ready']);
    assert.match(disconnected.elements.get('read-status').textContent, /Connect to SoftRF/);
  });

  test(`${filename} automatically reads after standalone Bluetooth notifications start`, async () => {
    const page = createPage(filename);
    page.context.window.AppInventor = undefined;
    const writes = [];
    let subscribed = false;
    const characteristic = {
      properties: { notify: true, write: true },
      addEventListener() {},
      async startNotifications() { subscribed = true; },
      async writeValueWithResponse(bytes) {
        assert.equal(subscribed, true);
        writes.push(Buffer.from(bytes).toString());
      },
    };
    const device = {
      name: 'SoftRF',
      addEventListener() {},
      gatt: {
        connected: true,
        async connect() {
          return { async getPrimaryService() { return { async getCharacteristic() { return characteristic; } }; } };
        },
      },
    };
    page.context.navigator.bluetooth = { async requestDevice() { return device; } };
    await page.context.connectBluetooth();
    assert.equal(writes.join(''), '$PSRFS,?*57\n');
    assert.match(page.elements.get('read-status').textContent, /Waiting for settings/);
  });
}

const nusService = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const nusWrite = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
const nusNotify = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
function notFound() {
  const error = new Error('not found');
  error.name = 'NotFoundError';
  return error;
}

function bluetoothFixture(page, services) {
  const requests = [];
  const listeners = {};
  const device = {
    name: 'SoftRF',
    addEventListener(type, handler) { listeners[type] = handler; },
    gatt: {
      connected: false,
      async connect() { this.connected = true; return this; },
      disconnect() { this.connected = false; listeners.gattserverdisconnected?.(); },
      async getPrimaryService(uuid) {
        requests.push(uuid);
        if (!services.has(uuid)) throw notFound();
        return services.get(uuid);
      },
    },
  };
  let options;
  page.context.navigator.bluetooth = { async requestDevice(value) { options = value; return device; } };
  return { device, requests, options: () => options };
}

function serialCharacteristic(properties, writes) {
  let listener;
  return {
    properties,
    addEventListener(type, callback) { if (type === 'characteristicvaluechanged') listener = callback; },
    async startNotifications() { this.subscribed = true; },
    async writeValueWithoutResponse(bytes) { writes.push(Buffer.from(bytes).toString()); },
    async writeValueWithResponse(bytes) { writes.push(Buffer.from(bytes).toString()); },
    receive(text) { listener({ target: { value: new TextEncoder().encode(text) } }); },
  };
}

for (const filename of ['mb-radio-settings.html', 'mb-io-settings.html', 'mb-display-settings.html']) {
  for (const profile of ['NUS', 'HM-10']) {
    test(`${filename} connects and exchanges data through ${profile}`, async () => {
      const page = createPage(filename, 'm1', '', false);
      const writes = [];
      const write = serialCharacteristic({ writeWithoutResponse: true }, writes);
      const notify = profile === 'NUS' ? serialCharacteristic({ notify: true }, []) : write;
      if (profile === 'HM-10') write.properties.notify = true;
      const ids = [];
      const service = { async getCharacteristic(id) {
        ids.push(id);
        if (id === nusWrite || id === 0xffe1) return write;
        if (id === nusNotify) return notify;
        throw notFound();
      } };
      const services = new Map([[0xffe0, service]]);
      if (profile === 'NUS') services.set(nusService, service);
      const fixture = bluetoothFixture(page, services);
      await page.context.connectBluetooth();
      assert.deepEqual(Array.from(fixture.options().filters, filter => filter.services[0]), [nusService, 0xffe0]);
      assert.deepEqual(Array.from(fixture.options().optionalServices), filename === 'mb-display-settings.html' ? [nusService, 0xffe0] : [nusService, 0xffe0, 0x180a]);
      assert.deepEqual(fixture.requests.slice(0, profile === 'NUS' ? 1 : 2), profile === 'NUS' ? [nusService] : [nusService, 0xffe0]);
      assert.deepEqual(ids, profile === 'NUS' ? [nusWrite, nusNotify] : [0xffe1]);
      assert.equal(notify.subscribed, true);
      assert.equal(writes.join(''), '$PSRFS,?*57\n');
      const key = filename === 'mb-io-settings.html' ? 'nmea_out' : 'units';
      notify.receive(`${key.slice(0, 2)}`);
      notify.receive(`${key.slice(2)},1\r\n`);
      assert.equal(page.control(key).value, '1');
      writes.length = 0;
      const sending = page.context.sendBluetoothCommand('123456789012345678901');
      await new Promise(resolve => setImmediate(resolve));
      page.runTimeout(20);
      await sending;
      assert.deepEqual(writes, ['12345678901234567890', '1\n']);
      page.context.disconnectBluetooth();
      assert.equal(fixture.device.gatt.connected, false);
      assert.match(page.elements.get('ble-status').textContent, /Disconnected/);
    });
  }
}

test('FFE0-only advertising still allows probing and preferring a non-advertised NUS service', async () => {
  for (const filename of ['mb-radio-settings.html', 'mb-io-settings.html', 'mb-display-settings.html']) {
    const page = createPage(filename, 'm1', '', false);
    const writes = [];
    const nusRx = serialCharacteristic({ write: true }, writes);
    const nusTx = serialCharacteristic({ notify: true }, []);
    const hm = serialCharacteristic({ notify: true, write: true }, []);
    const services = new Map([
      [nusService, { async getCharacteristic(id) { return id === nusWrite ? nusRx : nusTx; } }],
      [0xffe0, { async getCharacteristic() { return hm; } }],
    ]);
    const fixture = bluetoothFixture(page, services);
    page.context.navigator.bluetooth.requestDevice = async options => {
      assert.ok(options.filters.some(filter => filter.services.includes(0xffe0)), 'FFE0 advertisement must match');
      assert.ok(options.optionalServices.includes(nusService), 'non-advertised NUS must be permitted');
      return fixture.device;
    };
    await page.context.connectBluetooth();
    assert.equal(fixture.requests[0], nusService);
    assert.equal(nusTx.subscribed, true);
    assert.equal(hm.subscribed, undefined);
    assert.equal(writes.join(''), '$PSRFS,?*57\n');
  }
});

test('an incomplete NUS profile falls back to HM-10', async () => {
  const page = createPage('mb-radio-settings.html', 'm1', '', false);
  const writes = [];
  const hm = serialCharacteristic({ notify: true, write: true }, writes);
  const fixture = bluetoothFixture(page, new Map([
    [nusService, { async getCharacteristic(id) {
      if (id === nusNotify) throw notFound();
      return serialCharacteristic({ write: true }, []);
    } }],
    [0xffe0, { async getCharacteristic() { return hm; } }],
  ]));
  await page.context.connectBluetooth();
  assert.deepEqual(fixture.requests.slice(0, 2), [nusService, 0xffe0]);
  assert.equal(writes.join(''), '$PSRFS,?*57\n');
});

test('NUS sends edited settings and save through the write characteristic', async () => {
  const page = createPage('mb-radio-settings.html', 'm1', '', false);
  page.context.window.confirm = () => true;
  const writes = [];
  const write = serialCharacteristic({ write: true }, writes);
  const notify = serialCharacteristic({ notify: true }, []);
  bluetoothFixture(page, new Map([[nusService, { async getCharacteristic(id) {
    return id === nusWrite ? write : notify;
  } }]]));
  await page.context.connectBluetooth();
  notify.receive('units,1\r\nantighost,1\r\n');
  page.context.finishRead();
  const control = page.control('units');
  control.value = '2';
  page.context.markChanged({ target: control });
  writes.length = 0;
  const sending = page.context.sendSettings();
  await new Promise(resolve => setImmediate(resolve));
  page.runTimeout(50);
  await sending;
  assert.deepEqual(writes, [`${page.context.sentence('PSRFS,0,units,2')}\n`, '$PSRFC,SAV*3C\n']);
  assert.match(page.elements.get('send-status').textContent, /acceptance and save are not confirmed/);
});

async function connectedEditablePage(filename) {
  const page = createPage(filename, 'm1', '?profile=m1', false);
  page.context.window.confirm = () => true;
  const writes = [];
  const write = serialCharacteristic({ write: true }, writes);
  const notify = serialCharacteristic({ notify: true }, []);
  const fixture = bluetoothFixture(page, new Map([[nusService, { async getCharacteristic(id) {
    return id === nusWrite ? write : notify;
  } }]]));
  await page.context.connectBluetooth();
  const key = filename === 'mb-io-settings.html' ? 'gdl90' : 'units';
  const masks = ['nmea_g', 'nmea_s', 'nmea_t', 'nmea_e', 'nmea_d', 'nmea2_g', 'nmea2_s', 'nmea2_t', 'nmea2_e', 'nmea2_d'];
  notify.receive(`${key},${key === 'gdl90' ? '0' : '1'}\r\nantighost,1\r\n${masks.map(mask => `${mask},00\r\n`).join('')}`);
  page.context.finishRead();
  const control = page.control(key);
  control.value = key === 'gdl90' ? '4' : '2';
  page.context.markChanged({ target: control });
  writes.length = 0;
  return { page, fixture, write, notify, writes, control };
}

for (const filename of ['mb-radio-settings.html', 'mb-io-settings.html', 'mb-display-settings.html']) {
  test(`${filename} explains USB restriction for file-backed read-only settings`, () => {
    const page = createPage(filename);
    page.context.receiveLine('Settings loaded from: settings.txt');
    page.context.receiveChunk(page.context.sentence('PSRFS,ERR,READ_ONLY') + '\r\n');
    assert.match(page.elements.get('send-status').textContent, /disconnect USB power and reopen/i);
  });

  test(`${filename} Android bridge acknowledges every transaction stage`, () => {
    const page = createPage(filename);
    page.context.window.confirm = () => true;
    const key = filename === 'mb-io-settings.html' ? 'nmea_out' : 'units';
    const current = key === 'nmea_out' ? '4' : '1';
    const updated = key === 'nmea_out' ? '5' : '2';
    page.context.receiveLine('config_transaction,1');
    page.context.receiveLine(`${key},${current}`);
    const control = page.control(key);
    control.value = updated;
    page.context.markChanged({ target: control });
    page.context.window.startAppSettingsSend();
    assert.equal(page.commands.at(-1), 'bridge:send-start');
    page.setBridge('send:ready');
    page.context.pollBridge();
    assert.equal(page.commands.at(-1), page.context.sentence('PSRFS,0,txn_count,1'));
    const ack = page.context.sentence('PSRFS,OK,STAGED') + '\r\n';
    page.setBridge(`rx|${ack}`);
    page.context.pollBridge();
    assert.equal(page.commands.at(-1), page.context.sentence(`PSRFS,0,${key},${updated}`));
    page.setBridge(`rx|${ack}${ack}`);
    page.context.pollBridge();
    assert.equal(page.commands.at(-1), '$PSRFC,SAV*3C');
    page.setBridge('send:disconnected');
    page.context.pollBridge();
    assert.match(page.elements.get('status').textContent, /read settings to verify/i);
    page.context.window.startAppSettingsSend();
    assert.match(page.elements.get('status').textContent, /read settings again before sending/i);
    assert.equal(page.commands.at(-1), 'bridge:send-stop');
  });

  test(`${filename} frames changes for a transactional device`, () => {
    const page = createPage(filename);
    const key = filename === 'mb-io-settings.html' ? 'nmea_out' : 'units';
    page.context.receiveLine('config_transaction,1');
    page.context.receiveLine(`${key},${key === 'nmea_out' ? '4' : '1'}`);
    const control = page.control(key);
    control.value = key === 'nmea_out' ? '5' : '2';
    page.context.markChanged({ target: control });
    const lines = page.elements.get('output').textContent.split('\n');
    assert.equal(lines[0], page.context.sentence('PSRFS,0,txn_count,1'));
    assert.equal(lines[1], page.context.sentence(`PSRFS,0,${key},${control.value}`));
    assert.equal(lines[2], '$PSRFC,SAV*3C');
  });

  test(`${filename} refuses transactional changes to unread settings`, () => {
    const page = createPage(filename);
    const key = filename === 'mb-io-settings.html' ? 'gdl90' : 'units';
    page.context.receiveLine('config_transaction,1');
    const control = page.control(key);
    control.value = '2';
    page.context.markChanged({ target: control });
    assert.equal(page.elements.get('output').textContent, '');
    assert.match(page.elements.get('status').textContent, /not reported/);
  });

  test(`${filename} waits for staged acknowledgements before saving`, async () => {
    const { page, writes, notify } = await connectedEditablePage(filename);
    page.context.receiveLine('config_transaction,1');
    page.context.updateOutput();
    const sending = page.context.sendSettings();
    await new Promise(resolve => setImmediate(resolve));
    page.runTimeout(20);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(writes.join(''), `${page.context.sentence('PSRFS,0,txn_count,1')}\n`);
    const ack = page.context.sentence('PSRFS,OK,STAGED') + '\r\n';
    notify.receive('$PSRFS,OK,STAGED*00\r\n');
    notify.receive(ack.slice(0, 9));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(writes.join(''), `${page.context.sentence('PSRFS,0,txn_count,1')}\n`);
    notify.receive(ack.slice(9));
    await new Promise(resolve => setImmediate(resolve));
    assert.doesNotMatch(writes.join(''), /\$PSRFC,SAV/);
    notify.receive(ack);
    await sending;
    const lines = writes.join('').trim().split('\n');
    assert.equal(lines[0], page.context.sentence('PSRFS,0,txn_count,1'));
    assert.match(lines[1], /^\$PSRFS,0,/);
    assert.equal(lines[2], '$PSRFC,SAV*3C');
    assert.match(page.elements.get('send-status').textContent, /not confirmed/);
    await page.context.sendSettings();
    assert.match(page.elements.get('send-status').textContent, /read settings again/i);
  });

  test(`${filename} stops an unacknowledged transaction and requires a fresh read`, async () => {
    const { page, writes, fixture } = await connectedEditablePage(filename);
    page.context.receiveLine('config_transaction,1');
    page.context.updateOutput();
    const sending = page.context.sendSettings();
    await new Promise(resolve => setImmediate(resolve));
    page.runTimeout(20);
    await new Promise(resolve => setImmediate(resolve));
    page.runTimeout(5000);
    await sending;
    assert.doesNotMatch(writes.join(''), /\$PSRFC,SAV/);
    assert.match(page.elements.get('send-status').textContent, /did not acknowledge/i);
    assert.equal(fixture.device.gatt.connected, false);
    await page.context.pollSettings();
    await page.context.sendSettings();
    assert.match(page.elements.get('send-status').textContent, /read settings again/i);
    assert.doesNotMatch(writes.join(''), /\$PSRFC,SAV/);
  });

  test(`${filename} aborts a rejected transactional write`, async () => {
    const { page, writes, notify, fixture } = await connectedEditablePage(filename);
    page.context.receiveLine('config_transaction,1');
    page.context.updateOutput();
    const sending = page.context.sendSettings();
    await new Promise(resolve => setImmediate(resolve));
    page.runTimeout(20);
    await new Promise(resolve => setImmediate(resolve));
    const error = page.context.sentence('PSRFS,ERR,BUSY') + '\r\n';
    notify.receive(error.slice(0, 10));
    notify.receive(error.slice(10));
    await sending;
    assert.doesNotMatch(writes.join(''), /\$PSRFC,SAV/);
    assert.match(page.elements.get('send-status').textContent, /BUSY.*not confirmed/);
    assert.equal(fixture.device.gatt.connected, false);
  });

  test(`${filename} stops when Bluetooth disconnects while staging`, async () => {
    const { page, writes, fixture } = await connectedEditablePage(filename);
    page.context.receiveLine('config_transaction,1');
    page.context.updateOutput();
    const sending = page.context.sendSettings();
    await new Promise(resolve => setImmediate(resolve));
    page.runTimeout(20);
    await new Promise(resolve => setImmediate(resolve));
    fixture.device.gatt.disconnect();
    await sending;
    assert.doesNotMatch(writes.join(''), /\$PSRFC,SAV/);
    assert.match(page.elements.get('send-status').textContent, /disconnected.*save was not sent/i);
  });

  test(`${filename} handles a fragmented Android read-only reply`, async () => {
    const page = createPage(filename);
    await page.context.pollSettings();
    const error = `${page.context.sentence('PSRFS,ERR,READ_ONLY')}\r\n`;
    page.setBridge(`rx|${error.slice(0, 12)}`);
    page.context.pollBridge();
    page.setBridge(`rx|${error}`);
    page.context.pollBridge();
    const control = page.control(filename === 'mb-io-settings.html' ? 'gdl90' : 'units');
    assert.equal(control.disabled, true);
    assert.equal(page.elements.get('output').textContent, '');
    assert.match(page.elements.get('send-status').textContent, /read-only.*not confirmed/i);
  });

  test(`${filename} discards incomplete Android replies before a new read`, async () => {
    const page = createPage(filename);
    await page.context.pollSettings();
    page.setBridge('rx|$PSRFS,ERR,');
    page.context.pollBridge();
    await page.context.pollSettings();
    page.setBridge(`rx|${page.context.sentence('PSRFS,ERR,READ_ONLY')}\r\n`);
    page.context.pollBridge();
    assert.equal(page.control(filename === 'mb-io-settings.html' ? 'gdl90' : 'units').disabled, true);
  });

  test(`${filename} stops writing and disables editing on a fragmented settings read-only reply`, async () => {
    const { page, write, notify, writes, control } = await connectedEditablePage(filename);
    write.writeValueWithResponse = async bytes => {
      writes.push(Buffer.from(bytes).toString());
      const error = `${page.context.sentence('PSRFS,ERR,READ_ONLY')}\r\n`;
      notify.receive(error.slice(0, 9));
      notify.receive(error.slice(9));
    };
    await page.context.sendSettings();
    assert.equal(writes.length, 1);
    assert.doesNotMatch(writes.join(''), /\$PSRFC,SAV/);
    assert.equal(control.disabled, true);
    assert.equal(page.elements.get('send-settings-button').disabled, true);
    assert.equal(page.elements.get('output').textContent, '');
    assert.match(page.elements.get('send-status').textContent, /read-only.*not confirmed/i);
    await page.context.pollSettings();
    assert.equal(writes.at(-1), '$PSRFS,?*57\n');
    assert.equal(control.disabled, true);
    if (filename === 'mb-io-settings.html') {
      notify.receive('nmea_g,00\r\n');
      page.context.applyDeviceInfo('Handheld Edition', 'OO213');
      assert.equal(page.control('nmea_g').disabled, true);
      assert.equal(page.control('nmea_out').disabled, true);
    }
  });

  test(`${filename} reports a save read-only reply received after transmission`, async () => {
    const { page, notify, writes, control } = await connectedEditablePage(filename);
    const sending = page.context.sendSettings();
    await new Promise(resolve => setImmediate(resolve));
    page.runTimeout(50);
    await sending;
    assert.equal(writes.at(-1), '$PSRFC,SAV*3C\n');
    assert.match(page.elements.get('send-status').textContent, /not confirmed/);
    notify.receive(`${page.context.sentence('PSRFC,ERR,READ_ONLY')}\r\n`);
    assert.match(page.elements.get('send-status').textContent, /read-only.*not confirmed/i);
    assert.equal(control.disabled, true);
    await page.context.sendSettings();
    assert.equal(writes.length, 2);
  });

  test(`${filename} stops a rejected transaction and reports its error`, async () => {
    const { page, write, notify, writes } = await connectedEditablePage(filename);
    write.writeValueWithResponse = async bytes => {
      writes.push(Buffer.from(bytes).toString());
      const error = `${page.context.sentence('PSRFS,ERR,BUSY')}\r\n`;
      notify.receive(error.slice(0, 10));
      notify.receive(error.slice(10));
    };
    await page.context.sendSettings();
    assert.equal(writes.length, 1);
    assert.doesNotMatch(writes.join(''), /\$PSRFC,SAV/);
    assert.match(page.elements.get('send-status').textContent, /BUSY.*not confirmed/);
  });

  test(`${filename} reports a late storage error after sending`, async () => {
    const { page, notify } = await connectedEditablePage(filename);
    const sending = page.context.sendSettings();
    await new Promise(resolve => setImmediate(resolve));
    page.runTimeout(50);
    await sending;
    notify.receive(`${page.context.sentence('PSRFC,ERR,STORAGE')}\r\n`);
    assert.match(page.elements.get('send-status').textContent, /STORAGE.*not confirmed/);
  });
}

test('invalid or unrelated error sentences do not disable editing', async () => {
  const { page, notify, control } = await connectedEditablePage('mb-radio-settings.html');
  notify.receive('$PSRFS,ERR,READ_ONLY*00\r\n');
  notify.receive('$PSRFC,ERR,READ_ONLY\r\n');
  notify.receive(`${page.context.sentence('PSRFC,ERR,OTHER')}\r\n`);
  assert.notEqual(control.disabled, true);
  assert.notEqual(page.elements.get('output').textContent, '');
});

test('a read-only response during save does not get overwritten by transmission status', async () => {
  const { page, write, notify, writes, control } = await connectedEditablePage('mb-radio-settings.html');
  write.writeValueWithResponse = async bytes => {
    const text = Buffer.from(bytes).toString();
    writes.push(text);
    if (text.startsWith('$PSRFC')) notify.receive(`${page.context.sentence('PSRFC,ERR,READ_ONLY')}\r\n`);
  };
  const sending = page.context.sendSettings();
  await new Promise(resolve => setImmediate(resolve));
  page.runTimeout(50);
  await sending;
  assert.equal(control.disabled, true);
  assert.match(page.elements.get('send-status').textContent, /read-only.*not confirmed/i);
});

test('a read-only response between BLE chunks prevents further writes', async () => {
  const { page, notify, writes } = await connectedEditablePage('mb-radio-settings.html');
  const name = page.control('fanet_name');
  name.value = 'Long name over 20 bytes';
  page.context.markChanged({ target: name });
  const sending = page.context.sendSettings();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 1);
  notify.receive(`${page.context.sentence('PSRFS,ERR,READ_ONLY')}\r\n`);
  page.runTimeout(20);
  await sending;
  assert.equal(writes.length, 1);
  assert.match(page.elements.get('send-status').textContent, /read-only/i);
});

test('failed discovery or subscription disconnects and reports the error', async () => {
  for (const failure of ['discovery', 'subscription']) {
    const page = createPage('mb-display-settings.html', 'm1', '', false);
    const characteristic = serialCharacteristic({ notify: true, write: true }, []);
    if (failure === 'subscription') characteristic.startNotifications = async () => { throw new Error('subscription failed'); };
    const services = failure === 'discovery' ? new Map() : new Map([[nusService, { async getCharacteristic() { return characteristic; } }]]);
    const fixture = bluetoothFixture(page, services);
    await page.context.connectBluetooth();
    assert.equal(fixture.device.gatt.connected, false);
    assert.match(page.elements.get('ble-status').textContent, failure === 'discovery' ? /No supported Bluetooth serial service/ : /subscription failed/);
  }
});
