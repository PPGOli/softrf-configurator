const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'..','appinventor-source','assets','mb-live-nmea.js'),'utf8');
const context=vm.createContext({});
vm.runInContext(source,context);
const {NmeaStream,nmeaPosition,nmeaTraffic}=vm.runInContext('({NmeaStream,nmeaPosition,nmeaTraffic})',context);
function frame(body) {
  const checksum=[...body].reduce((sum,c)=>sum^c.charCodeAt(0),0).toString(16).padStart(2,'0').toUpperCase();
  return `$${body}*${checksum}\r\n`;
}

test('streams fragmented and consecutive firmware-style sentences',()=>{
  const received=[], errors=[];
  const stream=new NmeaStream(s=>received.push(s),e=>errors.push(e));
  const messages=frame('GNGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,')+
    frame('PFLAA,1,100,-200,30,1,ABCDEF!FAN_ABCDEF,90,,12,1.2,7,0,0,-72')+
    frame('GPRMC,123519,A,4807.038,N,01131.000,E,22.4,84.4,230394,,,A');
  for (let i=0;i<messages.length;i+=7) stream.push(messages.slice(i,i+7));
  assert.deepEqual(received.map(x=>x.type),['GNGGA','PFLAA','GPRMC']);
  assert.equal(errors.length,0);
  assert.match(nmeaPosition(received[0]),/Lat 48\.11730, lon 11\.51667; altitude 545\.4 M/);
  assert.equal(nmeaTraffic(received[1]).id,'ABCDEF!FAN_ABCDEF');
  assert.equal(nmeaTraffic(received[1]).sourceHint,'FANET');
  assert.equal(nmeaTraffic(received[1]).east,-200);
  assert.match(nmeaPosition(received[2]),/speed 22\.4 knots/);
});

test('recognizes generated source prefixes only when their IDs agree',()=>{
  for (const [prefix,name] of [['FLR','FLARM'],['OGN','OGN'],['FAN','FANET'],['ADL','ADS-L']]) {
    const fields=`PFLAA,0,1,2,3,1,ABCDEF!${prefix}_ABCDEF,90,,10,0,7`.split(',');
    assert.equal(nmeaTraffic({type:'PFLAA',fields}).sourceHint,name);
    fields[6]=`ABCDEF!${prefix}_123456`;
    assert.equal(nmeaTraffic({type:'PFLAA',fields}).sourceHint,null);
  }
});

test('rejects invalid checksums and recovers after malformed frames',()=>{
  const received=[], errors=[];
  const stream=new NmeaStream(s=>received.push(s),e=>errors.push(e));
  stream.push('$PFLAA,broken*00\r\n$BROKEN'+frame('PFLAU,0,1,1,1,0,,0,,,'));
  assert.equal(errors.length,2);
  assert.equal(received.length,1);
  assert.equal(received[0].type,'PFLAU');
});

test('does not fabricate missing traffic fields or invalid GNSS fixes',()=>{
  assert.equal(nmeaTraffic({type:'PFLAA',fields:'PFLAA,0,,2,3,1,ABCDEF,90,,10,0,7'.split(',')}),null);
  assert.equal(nmeaPosition({type:'GPRMC',fields:'GPRMC,123519,V,4807.038,N,01131.000,E,0,0,230394,,,'.split(',')}),null);
  assert.equal(nmeaPosition({type:'GNGGA',fields:'GNGGA,123519,4860.038,N,01131.000,E,1,08,0.9,545.4,M'.split(',')}),null);
  assert.equal(nmeaTraffic({type:'PFLAA',fields:'PFLAA,0,1,2,3,1,ABCDEF,90,,10,0,7'.split(',')}).id,'ABCDEF');
});

test('reset discards a partial frame before reconnect',()=>{
  const received=[];
  const stream=new NmeaStream(s=>received.push(s),()=>{});
  stream.push('$GNGGA,partial');
  stream.reset();
  stream.push(frame('PFLAU,0,1,1,1,0,,0,,,'));
  assert.equal(received.length,1);
  assert.equal(received[0].type,'PFLAU');
});

test('Android snapshots deliver bursts once, report gaps and expire traffic',()=>{
  class Element {
    constructor() { this.textContent=''; this.hidden=false; this.children=[]; }
    addEventListener() {}
    replaceChildren(...children) { this.children=children; }
    append(child) { this.children.push(child); }
  }
  const elements=new Map();
  const document={
    getElementById(id) { if (!elements.has(id)) elements.set(id,new Element()); return elements.get(id); },
    createElement() { return new Element(); },
  };
  const commands=[];
  let value='', tick, now=1000;
  const fakeDate={now:()=>now};
  const page=vm.createContext({
    document, navigator:{}, Date:fakeDate,
    window:{AppInventor:{setWebViewString(v){commands.push(v);},getWebViewString(){return value;}},addEventListener(){}},
    setInterval(callback){tick=callback;},setTimeout(){},
  });
  vm.runInContext(source,page);
  assert.deepEqual(commands,['bridge:live']);
  const msg=frame('PFLAA,0,1,2,3,1,ABCDEF!OGN_ABCDEF,90,,10,0,7');
  value=`live|${msg.length}|${msg}`;
  tick(); tick();
  assert.match(elements.get('types').children[0].textContent,/PFLAA: 1/);
  assert.match(elements.get('traffic').children[0].textContent,/suggests OGN/);
  value=`live|${msg.length+300}|${msg}`;
  tick();
  assert.match(elements.get('diagnostics').textContent,/data gaps: 1/);
  now+=31000; tick();
  assert.equal(elements.get('traffic').children.length,0);
  assert.match(elements.get('status').textContent,/no recent valid NMEA/i);
  value='live:disconnected'; tick();
  assert.match(elements.get('status').textContent,/disconnected/i);
});

test('standalone Bluetooth receives notifications and reports disconnect',async()=>{
  class Element {
    constructor() { this.textContent=''; this.hidden=false; this.children=[]; this.listeners={}; }
    addEventListener(name,fn) { this.listeners[name]=fn; }
    replaceChildren(...children) { this.children=children; }
    append(child) { this.children.push(child); }
  }
  const elements=new Map(), listeners={};
  const document={
    getElementById(id) { if (!elements.has(id)) elements.set(id,new Element()); return elements.get(id); },
    createElement() { return new Element(); },
  };
  const notify={
    addEventListener(name,fn) { listeners[name]=fn; },
    async startNotifications() {},
  };
  const device={
    name:'M1',
    gatt:{connected:true,async connect(){return {};},disconnect(){this.connected=false; listeners.gattserverdisconnected();}},
    addEventListener(name,fn) { listeners[name]=fn; },
  };
  let tick;
  const page=vm.createContext({
    document, navigator:{bluetooth:{async requestDevice(){return device;}}},
    window:{addEventListener(){}}, TextDecoder,
    softRFBluetoothOptions:()=>({}), softRFSerialCharacteristics:async()=>({notify}),
    setInterval(callback){tick=callback;},setTimeout(){},
  });
  vm.runInContext(source,page);
  await elements.get('connect').listeners.click();
  const msg=frame('PFLAA,0,1,2,3,1,ABCDEF!ADL_ABCDEF,90,,10,0,7');
  listeners.characteristicvaluechanged({target:{value:new TextEncoder().encode(msg)}});
  tick();
  assert.match(elements.get('traffic').children[0].textContent,/suggests ADS-L/);
  assert.match(elements.get('status').textContent,/receiving valid NMEA/i);
  elements.get('disconnect').listeners.click();
  tick();
  assert.match(elements.get('status').textContent,/disconnected/i);
});
