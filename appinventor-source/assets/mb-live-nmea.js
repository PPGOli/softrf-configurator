'use strict';

class NmeaStream {
  constructor(onSentence, onInvalid) {
    this.onSentence=onSentence;
    this.onInvalid=onInvalid;
    this.buffer='';
  }
  reset() { this.buffer=''; }
  push(chunk) {
    this.buffer+=chunk;
    while (this.buffer) {
      const start=this.buffer.indexOf('$');
      if (start<0) { this.buffer=''; return; }
      this.buffer=this.buffer.slice(start);
      const next=this.buffer.indexOf('$',1);
      const end=this.buffer.search(/[\r\n]/);
      if (end>=0 && (next<0 || end<next)) {
        this.frame(this.buffer.slice(0,end));
        this.buffer=this.buffer.slice(end+1);
      } else if (next>=0) {
        this.frame(this.buffer.slice(0,next));
        this.buffer=this.buffer.slice(next);
      } else if (this.buffer.length>1024) {
        this.onInvalid('oversized sentence');
        this.buffer='';
      } else return;
    }
  }
  frame(frame) {
    const match=/^\$([^*$\r\n]+)\*([0-9a-f]{2})$/i.exec(frame);
    if (!match) { this.onInvalid('malformed sentence'); return; }
    let checksum=0;
    for (const char of match[1]) checksum^=char.charCodeAt(0);
    if (checksum!==parseInt(match[2],16)) { this.onInvalid('checksum error'); return; }
    const fields=match[1].split(',');
    this.onSentence({type:fields[0],fields,raw:frame});
  }
}

function nmeaNumber(value) {
  if (value==='' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null;
  const number=Number(value);
  return Number.isFinite(number)?number:null;
}

function nmeaCoordinate(value,hemisphere,latitude) {
  const number=nmeaNumber(value);
  if (number===null || number<0 || !(latitude?/^[NS]$/:/^[EW]$/).test(hemisphere)) return null;
  const degrees=Math.floor(number/100), minutes=number-degrees*100;
  const limit=latitude?90:180;
  if (minutes>=60 || degrees>limit || (degrees===limit && minutes!==0)) return null;
  return (degrees+minutes/60)*(/[SW]/.test(hemisphere)?-1:1);
}

function nmeaPosition(sentence) {
  const f=sentence.fields;
  if (/^[A-Z]{2}GGA$/.test(sentence.type)) {
    const quality=nmeaNumber(f[6]||'');
    const lat=nmeaCoordinate(f[2]||'',f[3]||'',true);
    const lon=nmeaCoordinate(f[4]||'',f[5]||'',false);
    if (!(quality>0) || lat===null || lon===null) return null;
    return `Lat ${lat.toFixed(5)}, lon ${lon.toFixed(5)}; altitude ${f[9]||'unavailable'} ${f[10]||''}; satellites ${f[7]||'unavailable'}`;
  }
  if (/^[A-Z]{2}RMC$/.test(sentence.type)) {
    const lat=nmeaCoordinate(f[3]||'',f[4]||'',true);
    const lon=nmeaCoordinate(f[5]||'',f[6]||'',false);
    if (f[2]!=='A' || lat===null || lon===null) return null;
    return `Lat ${lat.toFixed(5)}, lon ${lon.toFixed(5)}; speed ${f[7]||'unavailable'} knots; track ${f[8]||'unavailable'} deg`;
  }
  return undefined;
}

function nmeaTraffic(sentence) {
  const f=sentence.fields;
  if (sentence.type!=='PFLAA' || f.length<12 || !f[6]) return null;
  const north=nmeaNumber(f[2]), east=nmeaNumber(f[3]), vertical=nmeaNumber(f[4]);
  if (north===null || east===null || vertical===null) return null;
  const generated=/^([0-9a-f]{6})!(FLR|OGN|FAN|ADL|PAW|ADB|UAT)_([0-9a-f]{6})$/i.exec(f[6]);
  const names={FLR:'FLARM',OGN:'OGN',FAN:'FANET',ADL:'ADS-L',PAW:'PilotAware',ADB:'ADS-B',UAT:'UAT'};
  const sourceHint=generated && generated[1].toUpperCase()===generated[3].toUpperCase()
    ?names[generated[2].toUpperCase()]:null;
  return {
    id:f[6], north, east, vertical, alarm:f[1], track:f[7],
    speed:f[9], climb:f[10], aircraft:f[11], source:f[13], rssi:f[14], sourceHint
  };
}

if (typeof document!=='undefined') {
  const element=id=>document.getElementById(id);
  const bridge=window.AppInventor;
  const appBridge=bridge && typeof bridge.setWebViewString==='function' && typeof bridge.getWebViewString==='function';
  const types=new Map(), traffic=new Map(), recent=[];
  let position=null, positionAt=0, lastData=0, invalid=0, lost=0, connected=false, bridgeTotal=0, device=null;
  const stream=new NmeaStream(sentence=>{
    const now=Date.now();
    lastData=now;
    const old=types.get(sentence.type);
    types.set(sentence.type,{count:old?old.count+1:1,at:now});
    const fix=nmeaPosition(sentence);
    if (fix!==undefined) { position=fix; positionAt=now; }
    const target=nmeaTraffic(sentence);
    if (target) traffic.set(target.id,{...target,at:now});
    recent.unshift(sentence.raw);
    if (recent.length>40) recent.pop();
  },()=>{ invalid++; });

  function reset() {
    stream.reset(); types.clear(); traffic.clear(); recent.length=0;
    position=null; positionAt=0; lastData=0; invalid=0; lost=0; bridgeTotal=0;
  }
  function render() {
    const now=Date.now();
    element('position').textContent=position && now-positionAt<=10000?position:position?'Position stale (over 10 seconds).':'No valid position received.';
    const list=element('traffic'); list.replaceChildren();
    for (const [id,target] of traffic) {
      if (now-target.at>30000) { traffic.delete(id); continue; }
      const item=document.createElement('li');
      item.textContent=`${id}${target.sourceHint?` (callsign prefix suggests ${target.sourceHint})`:''}: N ${target.north} m, E ${target.east} m, relative altitude ${target.vertical} m; alarm ${target.alarm||'unknown'}; track ${target.track||'unknown'} deg; speed ${target.speed||'unknown'} m/s; climb ${target.climb||'unknown'} m/s; aircraft type ${target.aircraft||'unknown'}${target.source?`; NMEA source code ${target.source}`:''}${target.rssi?`; RSSI ${target.rssi}`:''}`;
      list.append(item);
    }
    element('no-traffic').hidden=traffic.size>0;
    const typeList=element('types'); typeList.replaceChildren();
    for (const [type,info] of types) {
      const item=document.createElement('li');
      item.textContent=`${type}: ${info.count} (last ${Math.floor((now-info.at)/1000)} s ago)`;
      typeList.append(item);
    }
    element('no-types').hidden=types.size>0;
    element('sentences').textContent=recent.length?recent.join('\n'):'Waiting for data.';
    element('diagnostics').textContent=`Invalid frames: ${invalid}; data gaps: ${lost}.`;
    if (connected) element('status').textContent=lastData && now-lastData<=10000?'Connected; receiving valid NMEA.':'Connected; no recent valid NMEA. Check Bluetooth NMEA output settings.';
  }
  function receiveSnapshot(value) {
    if (value==='live:connected') { connected=true; return; }
    if (value==='live:disconnected') { connected=false; stream.reset(); element('status').textContent='Disconnected. Reconnect in the app and reopen Live NMEA.'; return; }
    const match=/^live\|(\d+)\|([\s\S]*)$/.exec(value);
    if (!match) return;
    const total=Number(match[1]), buffer=match[2];
    if (!Number.isSafeInteger(total) || total<buffer.length) return;
    const start=total-buffer.length;
    if (total<bridgeTotal || bridgeTotal<start) {
      lost++;
      stream.reset();
      bridgeTotal=start;
    }
    if (total>bridgeTotal) {
      stream.push(buffer.slice(bridgeTotal-start));
      bridgeTotal=total;
    }
    connected=true;
  }
  async function connect() {
    if (!navigator.bluetooth) { element('status').textContent='Web Bluetooth is unavailable in this browser.'; return; }
    let candidate;
    try {
      element('status').textContent='Choose your SoftRF device...';
      candidate=await navigator.bluetooth.requestDevice(softRFBluetoothOptions());
      const server=await candidate.gatt.connect();
      const {notify}=await softRFSerialCharacteristics(server);
      const decoder=new TextDecoder();
      notify.addEventListener('characteristicvaluechanged',event=>{
        if (device===candidate) stream.push(decoder.decode(event.target.value,{stream:true}));
      });
      candidate.addEventListener('gattserverdisconnected',()=>{
        if (device!==candidate) return;
        device=null; connected=false; stream.reset();
        element('status').textContent='Disconnected.';
      });
      reset(); device=candidate;
      await notify.startNotifications();
      connected=true; render();
    } catch (error) {
      if (candidate?.gatt?.connected) candidate.gatt.disconnect();
      device=null; connected=false;
      element('status').textContent=`Bluetooth connection failed: ${error.message||error}`;
    }
  }
  element('connect').addEventListener('click',connect);
  element('disconnect').addEventListener('click',()=>{
    if (device?.gatt?.connected) device.gatt.disconnect();
  });
  if (appBridge) {
    bridge.setWebViewString('bridge:live');
    setInterval(()=>{ receiveSnapshot(bridge.getWebViewString()); render(); },200);
    window.addEventListener('pagehide',()=>bridge.setWebViewString('bridge:live-stop'));
    setTimeout(()=>{ if (!connected) element('status').textContent='App bridge not connected. Connect to the device and reopen Live NMEA.'; },5000);
  } else {
    element('browser-controls').hidden=false;
    element('status').textContent='Not connected.';
    setInterval(render,1000);
  }
}
