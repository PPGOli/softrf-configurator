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
  append(...children) {
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
    }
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
      ...child.querySelectorAll(selector),
    ]);
  }
  addEventListener() {}
  matches(selector) { return selector === '[data-setting]' && !!this.dataset.setting; }
}

function createPage(filename) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'appinventor-source', 'assets', filename), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const elements = new Map();
  const document = {
    createElement: tag => new Element(tag),
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element('div'));
      return elements.get(id);
    },
  };
  let bridgeValue = '';
  const commands = [];
  const bridge = {
    setWebViewString(value) { commands.push(value); bridgeValue = value; },
    getWebViewString() { return bridgeValue; },
  };
  const context = vm.createContext({
    document, navigator: {}, window: { AppInventor: bridge, addEventListener() {} },
    setTimeout() { return 1; }, clearTimeout() {}, setInterval() {},
    TextEncoder, TextDecoder,
  });
  vm.runInContext(script, context);
  return {
    context, commands, elements,
    setBridge(value) { bridgeValue = value; },
    control(key) {
      return document.getElementById('form').querySelectorAll('[data-setting]')
        .find(control => control.dataset.setting === key);
    },
  };
}

function deliver(page, data) {
  for (let i = 0; i < data.length; i += 7) {
    page.setBridge(`rx|${data.slice(0, i + 7)}`);
    if (i % 35 === 0) page.context.pollBridge();
  }
  page.context.pollBridge();
  page.context.finishRead();
}

test('radio readback retains fragmented rapid notifications and clears stale values', async () => {
  const page = createPage('mb-radio-settings.html');
  await page.context.pollSettings();
  deliver(page, 'SoftRF version: MB209, settings loaded from: file\r\nprotocol,7 # Latest\r\nband,1\r\nacft_type,7\r\n');
  assert.equal(page.control('protocol').value, '7');
  assert.equal(page.control('protocol').options.find(option => option.value == 7).textContent, 'Latest');
  assert.equal(page.control('band').value, '1');
  assert.equal(page.control('acft_type').value, '7');
  assert.equal(page.elements.get('storage-status').textContent, 'Settings loaded from: file');
  assert.equal(page.elements.get('output').textContent, '');
  assert.deepEqual(page.commands, ['bridge:ready', '$PSRFS,?*57', 'bridge:storage:file', 'bridge:stop']);
  await page.context.pollSettings();
  assert.equal(page.control('protocol').value, '');
  deliver(page, 'protocol,8\r\n');
  assert.equal(page.control('protocol').value, '8');
  assert.equal(page.elements.get('output').textContent, '');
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
  page.context.receiveChunk('ocol,7 # Latest\r\nband,1\r\n');
  page.context.finishRead();
  assert.equal(writes.join(''), '$PSRFS,?*57\n');
  assert.equal(page.control('protocol').value, '7');
  assert.equal(page.control('band').value, '1');
  assert.equal(page.elements.get('output').textContent, '');
});

for (const filename of ['mb-radio-settings.html', 'mb-display-settings.html']) {
  test(`${filename} keeps setting labels clean after readback`, async () => {
    const page = createPage(filename);
    await page.context.pollSettings();
    const key = filename.startsWith('mb-radio') ? 'protocol' : 'units';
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
    const setting = filename.startsWith('mb-radio') ? 'protocol,7' : 'units,0';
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
    const control = page.control(filename.startsWith('mb-radio') ? 'protocol' : 'units');
    control.value = '1';
    page.context.markChanged({ target: control });
    page.setBridge('bridge:refresh');
    page.context.pollBridge();
    assert.equal(page.commands.at(-1), '$PSRFS,?*57');
    assert.equal(control.value, '1');
    assert.equal(control.dataset.dirty, 'true');
  });

  test(`${filename} automatically reads only when the Android page is connected`, () => {
    const page = createPage(filename);
    assert.deepEqual(page.commands, ['bridge:ready']);
    page.setBridge('bridge:connected');
    page.context.pollBridge();
    assert.deepEqual(page.commands, ['bridge:ready', '$PSRFS,?*57']);
    page.context.pollBridge();
    assert.equal(page.commands.length, 2);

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
