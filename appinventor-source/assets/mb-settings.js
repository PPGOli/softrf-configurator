const outputDestinations=[[0,'Off'],[1,'Serial'],[2,'UDP'],[3,'TCP'],[4,'USB'],[5,'Bluetooth'],[6,'Secondary serial']];
const settingsPage=document.body.dataset.settingsPage;
const groups=[
  ['radio','Protocols and RF',[
    ['mode','Operating mode',[[0,'Normal'],[1,'Watchout'],[2,'Bridge'],[3,'Relay'],[4,'TX/RX test'],[5,'Loopback'],[6,'UAV'],[7,'Receiver'],[8,'Casual'],[9,'GPS bridge']]],
    ['protocol','Primary radio protocol',[[1,'OGNTP'],[2,'PilotAware (PAW)'],[5,'FANET'],[7,'FLRM.V7'],[8,'ADS-L']]],
    ['altprotocol','Alternate radio protocol',[[0,'None'],[1,'OGNTP'],[2,'PilotAware (PAW)'],[5,'FANET'],[7,'FLRM.V7'],[8,'ADS-L']]],
    ['flr_adsl','FLRM.V7 / ADS-L assist',[[0,'Off'],[1,'On']]],
    ['band','Region',[[0,'Auto'],[1,'Europe'],[2,'US / Canada'],[3,'Australia'],[4,'New Zealand'],[5,'Russia'],[6,'China'],[7,'UK'],[8,'India'],[9,'Israel'],[10,'South Korea']]],
    ['acft_type','Aircraft type',[[0,'Landed out'],[1,'Glider'],[2,'Towplane'],[3,'Helicopter'],[4,'Parachute'],[5,'Dropplane'],[6,'Hangglider'],[7,'Paraglider'],[8,'Powered'],[11,'Balloon'],[13,'UAV'],[15,'Static'],[16,'Winch']]],
    ['tx_power','Transmit power',[[0,'Off'],[1,'Low'],[2,'Full']]],
    ['rfc','RF frequency correction (−30 to 30 kHz)','int:-30:30'],
    ['alarm','Collision alarm method',[[0,'None'],[1,'Distance'],[2,'Vector'],[3,'Latest'],[4,'PG Hill'],[5,'No PG']]],
    ['volume','Buzzer volume',[[0,'Off'],[1,'Low'],[2,'Full'],[3,'External']]]
  ]],
  ['radio','Identity and traffic',[
    ['id_method','ID method',[[0,'Random'],[1,'ICAO'],[2,'Device'],[3,'Anonymous'],[5,'FANET-style'],[7,'Override']]],
    ['aircraft_id','Aircraft ID (six hex digits)','hex6'],
    ['fanet_name','FANET name','text:32'],
    ['ignore_id','Ignore aircraft ID (six hex digits)','hex6'],
    ['follow_id','Follow aircraft ID (six hex digits)','hex6'],
    ['relay','Relay',[[0,'Off'],[1,'Landed-out'],[2,'All'],[3,'Relay-only']]],
    ['hrange','Horizontal reporting range (km)','int:0:255'],
    ['vrange','Vertical reporting range (100 m)','int:0:255'],
    ['expire','Traffic expiry (1–30 seconds)','int:1:30'],
    ['pflaa_cs','PFLAA callsigns',[[0,'Off'],[1,'On']]],
    ['stealth','Stealth',[[0,'Off'],[1,'On']]],
    ['no_track','No track',[[0,'Off'],[1,'On']]],
    ['auto_sos','Automatic SOS',[[0,'Off'],[1,'Manual'],[2,'Automatic']]]
  ]],
  ['radio','Display',[
    ['units','Units',[[0,'Metric'],[1,'Imperial'],[2,'Mixed']]],
    ['orientation','Radar orientation',[[0,'Track up'],[1,'North up']]],
    ['rotate','Screen rotation',[[0,'0°'],[1,'90°'],[2,'180°'],[3,'270°']]],
    ['viewmode','Default view',[[0,'Status'],[1,'Radar'],[2,'Text'],[3,'Barometer (requires sensor)'],[4,'Time'],[5,'IMU (requires sensor)'],[6,'Settings'],[7,'Wind (M1 OO211)']]],
    ['zoom','Zoom',[[0,'Lowest'],[1,'Low'],[2,'Medium'],[3,'High']]],
    ['adb','Aircraft database',[[0,'Off'],[2,'FlarmNet'],[3,'GliderNet']]],
    ['epdidpref','Aircraft ID preference',[[0,'Registration'],[1,'Tail / CN'],[2,'Make & model'],[3,'Class'],[4,'Hex ID']]],
    ['antighost','E-paper ghost removal',[[0,'Off'],[1,'Auto'],[2,'2 minutes'],[3,'5 minutes'],[4,'10 minutes']]],
    ['pointer','External direction indicator',[[0,'Track up'],[1,'North up'],[2,'Off']]],
    ['team','Team member ID','team']
  ]],
  ['primary','Primary NMEA output',[
    ['nmea_out','Output port',outputDestinations],
    ['nmea_g','GNSS','mask:gnss'],
    ['nmea_s','Sensors','mask:sensors'],
    ['nmea_t','Traffic','mask:traffic'],
    ['nmea_e','External','mask:external'],
    ['nmea_d','Debug','mask:debug']
  ]],
  ['secondary','Secondary NMEA output',[
    ['nmea_out2','Output port',outputDestinations],
    ['nmea2_g','GNSS','mask:gnss'],
    ['nmea2_s','Sensors','mask:sensors'],
    ['nmea2_t','Traffic','mask:traffic'],
    ['nmea2_e','External','mask:external'],
    ['nmea2_d','Debug','mask:debug']
  ]],
  ['primary','Other output settings',[
    ['baud_rate','Main baud rate',[[0,'Default 38400'],[1,'4800'],[2,'9600'],[3,'19200'],[4,'38400'],[5,'57600'],[6,'115200']]],
    ['gn_to_gp','GNSS talker ID',[[0,'Original'],[1,'Convert to GP']]],
    ['gdl90','GDL90 output',outputDestinations],
    ['d1090','Dump1090 output',outputDestinations]
  ]],
  ['radio','Logging',[
    ['logflight','Flight logging',[[0,'Off'],[1,'Always'],[2,'Airborne'],[3,'Airborne + nearby traffic'],[4,'All traffic']]],
    ['loginterval','Log interval (1–255 seconds)','loginterval'],
    ['compflash','Compressed flight log',[[0,'Off'],[1,'On']]],
    ['igc_pilot','IGC pilot','text:31'],
    ['igc_type','IGC aircraft type','text:19'],
    ['igc_reg','IGC registration','text:11'],
    ['igc_cs','IGC callsign','text:7'],
    ['alarmlog','Alarm log',[[0,'Off'],[1,'On']]]
  ]],
  ['radio','Power and diagnostics',[
    ['power_save','Power save',[[0,'Off'],[1,'On']]],
    ['power_ext','Power-source auto shutdown',[[0,'Off'],[1,'On']]],
    ['debug_flags','Debug flags (hex)','hex8']
  ]]
];

const settingHelp={
  mode:'Normal is for ordinary operation. TX/RX test is for testing; GPS bridge connects the USB port to the GNSS module for diagnostics.',
  protocol:'Select the main radio protocol. FLRM.V7 is the firmware Latest protocol, compatible with FLARM since 2024. PAW means PilotAware. A saved Legacy setting is shown but cannot be selected.',
  altprotocol:'Optionally use a second radio protocol. On the device settings screen, P: shows the primary and alternate together; A: is the alarm method, not the alternate protocol. The Handheld Edition firmware clears incompatible combinations. OGNTP or ADS-L as primary cannot use FANET or PAW as alternate; reverse the order instead. A saved Legacy setting is shown but cannot be selected.',
  flr_adsl:'Adds some FLRM.V7 and ADS-L reception and transmission, depending on the selected protocols.',
  band:'Select the radio region for your location. An incorrect region can prevent communication. Auto depends on GNSS and does not cover every region.',
  acft_type:'Identifies the kind of aircraft in transmitted traffic. Choose the type that describes your aircraft.',
  tx_power:'Controls radio transmit power. Off makes the device receive-only; Low is intended for short-range testing.',
  rfc:'Adjusts radio frequency by up to 30 kHz. Change only with reliable evidence that the radio is off-frequency.',
  alarm:'Selects the collision-warning algorithm. None disables collision warnings. PG Hill and No PG reduce warnings about paragliders.',
  volume:'Controls the audible warning buzzer. Off disables its sound. External buzzer mode is not available on the M1.',
  id_method:'Chooses which aircraft or device ID is transmitted. ICAO and Override use the Aircraft ID field; Random and Anonymous use generated IDs.',
  aircraft_id:'Enter six hexadecimal digits for the aircraft ICAO ID or an override ID. The ID method determines whether this value is transmitted.',
  fanet_name:'Name transmitted in FANET name messages. If empty, the firmware may use an IGC field instead. Avoid unsupported characters such as commas and #.',
  ignore_id:'Six-digit hexadecimal ID to exclude from traffic and collision warnings, except FANET traffic. Use 000000 to disable this filter.',
  follow_id:'Six-digit hexadecimal ID to prioritize in traffic reports. Use 000000 to disable. Collision threats still take priority.',
  relay:'Controls retransmission of other traffic: Off, opted-in landed-out traffic, all traffic, or relay-only operation.',
  hrange:'Maximum horizontal range for traffic reporting, in kilometres.',
  vrange:'Maximum vertical separation for traffic reporting, in units of 100 metres.',
  expire:'Seconds to keep reporting traffic after it was last received. Connected displays may retain it longer.',
  pflaa_cs:'Includes the aircraft callsign after its ID in PFLAA traffic sentences when available.',
  stealth:'Requests reduced long-range visibility between aircraft. Nearby traffic and collision threats may still be visible.',
  no_track:'Requests that ground tracking services do not report your position. Compliance depends on the receiving service.',
  auto_sos:'Controls FANET distress messaging: Off, Manual or Automatic. Availability and activation depend on firmware and device.',
  units:'Selects the measurement units used on the device display.',
  orientation:'Sets whether the radar display has your track or north at the top.',
  rotate:'Rotates the device display when supported by the device firmware.',
  viewmode:'Selects the device display shown by default. Some views require compatible hardware, such as a barometer.',
  zoom:'Sets the default radar display zoom level.',
  adb:'Selects the aircraft database used to look up aircraft details, if available on the device.',
  epdidpref:'Chooses which aircraft database detail is preferred on the display, such as registration or tail number.',
  antighost:'Controls periodic full-screen refreshes to reduce residual images on an e-paper display.',
  pointer:'Controls the orientation of a supported external LED direction indicator. The Handheld Edition does not support the LED ring.',
  team:'Enter another aircraft ID as six hexadecimal digits to mark it on the radar. Use 000000 for no team member.',
  nmea_out:'Choose where primary NMEA data is sent. On the M1, available destinations are USB and Bluetooth, or Off.',
  nmea_g:'Choose GNSS position and satellite sentence types for the primary output.',
  nmea_s:'Choose sensor sentences for the primary output. Availability depends on sensors and firmware; AHRS is not included in the M1 build.',
  nmea_t:'Choose traffic and messaging sentences for the primary output. PFLAA and FNNGB are alternatives and cannot be selected together.',
  nmea_e:'Choose forwarded external data and alarm/strobe messages for the primary output. Enabling either also enables forwarding in this firmware.',
  nmea_d:'Enable or disable diagnostic sentences on the primary output.',
  nmea_out2:'Choose where secondary NMEA data is sent. Do not select the same destination as the primary output; firmware disables the secondary output in that case.',
  nmea2_g:'Choose GNSS position and satellite sentence types for the secondary output.',
  nmea2_s:'Choose sensor sentences for the secondary output. Availability depends on sensors and firmware; AHRS is not included in the M1 build.',
  nmea2_t:'Choose traffic and messaging sentences for the secondary output. PFLAA and FNNGB are alternatives and cannot be selected together.',
  nmea2_e:'Choose forwarded external data and alarm/strobe messages for the secondary output. Enabling either also enables forwarding in this firmware.',
  nmea2_d:'Enable or disable diagnostic sentences on the secondary output.',
  gdl90:'Select an output for GDL90 data, normally Off. Avoid using the same destination as an NMEA output.',
  d1090:'Select an output for Dump1090 data, normally Off. The original M1 firmware does not include it; compatible ports must advertise support. Avoid sharing an NMEA destination.',
  baud_rate:'Sets the main serial/USB data speed. The default is 38400 baud; the connected equipment must use the same speed.',
  gn_to_gp:'Converts forwarded GNSS talker IDs such as GN, GA and GL to GP for older equipment; recalculates the NMEA checksum.',
  logflight:'Controls IGC flight logging and whether nearby or other traffic is included. Logging requires supported storage.',
  loginterval:'Time between recorded flight positions, in seconds, from 1 to 255.',
  compflash:'Controls compressed flight logs. On the M1, Off records IGC files and On records compressed IGZ files.',
  igc_pilot:'Pilot name written into the IGC flight log.',
  igc_type:'Aircraft model or type written into the IGC flight log.',
  igc_reg:'Aircraft registration written into the IGC flight log.',
  igc_cs:'Callsign or contest ID written into the IGC flight log.',
  alarmlog:'Enables recording of collision alarms when supported storage is available.',
  power_save:'Turns off unconnected Bluetooth or Wi-Fi after a period to save power. Reboot to restore connectivity.',
  power_ext:'On a device with an internal battery, enables automatic shutdown after external power is disconnected and affects charging-mode startup.',
  debug_flags:'Advanced hexadecimal bitmask selecting diagnostic output. Change only when troubleshooting with the firmware documentation.'
};

function appendSettingHelp(row,key,label){
  if(!settingHelp[key])throw new Error(`Missing help for ${key}`);
  const details=document.createElement('details');
  details.className='setting-help';
  const summary=document.createElement('summary');
  summary.textContent='Help';
  summary.setAttribute('aria-label',`Help for ${label}`);
  const text=document.createElement('p');
  text.textContent=settingHelp[key];
  details.append(summary,text);
  row.append(details);
}

const maskTypes={
  gnss:[[0x01,'GGA / RMC'],[0x02,'GSA'],[0x04,'GST'],[0x08,'GSV'],[0x80,'Other GNSS']],
  sensors:[[0x01,'PGRMZ'],[0x02,'LK8EX1'],[0x08,'Wind'],[0x40,'AHRS']],
  traffic:[[0x01,'PFLAA'],[0x02,'PFLAJ'],[0x04,'PFLAM'],[0x08,'FNNGB']],
  external:[[0x01,'Forwarded data'],[0x02,'Alarm / strobe']],
  debug:[[0xFF,'Debug output']]
};
const maskControls={};
const profiledControls={};
const protocolReadbacks={};
let outputProfile='';
let m1D1090Supported=false;
let m1LimitedTraffic=false;
let m1LimitedGnss=false;
function availableMaskBits(type,key){
  return maskTypes[type].filter(([bit])=>
    (outputProfile!=='m1'||type!=='sensors'||bit!==0x40)&&
    (outputProfile!=='m1'||!m1LimitedGnss||key!=='nmea_g'||bit===0x01)&&
    (outputProfile!=='m1'||!m1LimitedTraffic||key!=='nmea_t'||bit===0x01));
}
function maskOptions(type,key){
  if(type==='debug')return [[0,'Off'],[1,'On']];
  const combinations=[[0,[]]];
  for(const [bit,description] of availableMaskBits(type,key)){
    for(const [value,names] of combinations.slice()){
      combinations.push([value|bit,[...names,description]]);
    }
  }
  return combinations.filter(([value])=>type!=='traffic'||(value&0x09)!==0x09)
    .sort((a,b)=>a[0]-b[0]).map(([value,names])=>[value,names.length?names.join(' + '):'Off']);
}
function hexByte(value){return value.toString(16).toUpperCase().padStart(2,'0');}
function addPlaceholder(control,text){
  const placeholder=document.createElement('option');
  placeholder.value='';
  placeholder.textContent=text;
  placeholder.disabled=true;
  placeholder.hidden=true;
  control.append(placeholder);
}
function addReportedOption(control,value){
  if(Array.from(control.options).some(option=>option.value===value))return;
  const option=document.createElement('option');
  option.value=value;
  option.textContent=`${value} (unavailable for selected device)`;
  option.disabled=true;
  control.append(option);
}
function profileOptions(key,options){
  if(key==='viewmode'&&outputProfile==='general')return options.filter(([value])=>value!==7);
  if(outputProfile!=='m1')return options;
  if(key==='viewmode')return options.filter(([value])=>value!==5);
  const allowed={mode:[0,4,9],volume:[0,1,2],pointer:[2]};
  if(!allowed[key])return options;
  return options.filter(([value])=>allowed[key].includes(value)).map(([value,text])=>{
    if(key==='pointer')return [value,'Off (LED ring unavailable on M1)'];
    return [value,text];
  });
}
const form=document.getElementById('form');
for(const [page,title,fields] of groups){
  if((page==='radio')!==(settingsPage==='device'))continue;
  const box=document.createElement('section');
  box.className='group';
  box.dataset.page=page;
  box.hidden=page!==(settingsPage==='device'?'radio':'primary');
  const heading=document.createElement('h2');
  heading.textContent=title;
  box.append(heading);
  for(const [key,label,options] of fields){
    if(typeof options==='string'&&options.startsWith('mask:')){
      const type=options.slice(5);
      const row=document.createElement('div');
      row.className='setting';
      const name=document.createElement('label');
      const control=document.createElement('select');
      control.id=key;
      name.htmlFor=key;
      name.textContent=label;
      control.dataset.setting=key;
      control.dataset.validation='hex2';
      control.dataset.current='';
      control.dataset.dirty='false';
      addPlaceholder(control,'Read device first');
      for(const [value,text] of maskOptions(type,key)){
        const option=document.createElement('option');
        option.value=hexByte(value);
        option.textContent=`${option.value} - ${text}`;
        control.append(option);
      }
      control.value='';
      control.disabled=true;
      const bits=availableMaskBits(type,key).reduce((value,[bit])=>value|bit,0);
      maskControls[key]={control,bits,type};
      row.append(name,control);
      appendSettingHelp(row,key,label);
      box.append(row);
      continue;
    }
    const row=document.createElement('div');
    row.className='setting';
    const name=document.createElement('label');
    name.textContent=label;
    let control;
    if(Array.isArray(options)){
      control=document.createElement('select');
      addPlaceholder(control,'Not read');
      if(['mode','volume','rotate','pointer','viewmode'].includes(key)){
        profiledControls[key]=options;
        control.disabled=true;
      }
      const choices=options===outputDestinations?availableDestinations(key):profileOptions(key,options);
      if(options===outputDestinations){
        control.dataset.outputDestination='true';
        control.disabled=true;
      }
      for(const [value,text] of choices){
        const option=document.createElement('option');
        option.value=value;
        option.textContent=text;
        control.append(option);
      }
      control.value='';
    }else{
      control=document.createElement('input');
      control.type=options==='loginterval'||options.startsWith('int:')?'number':'text';
      if(options==='hex2')control.maxLength=2;
      if(options==='hex6'||options==='team')control.maxLength=6;
      if(options==='hex8')control.maxLength=8;
      if(options.startsWith('text:'))control.maxLength=Number(options.split(':')[1]);
      if(options==='loginterval'){
        control.min=1;
        control.max=255;
        control.step=1;
        control.placeholder='Keep current';
      }else if(options.startsWith('int:')){
        const [,min,max]=options.split(':');
        control.min=min;
        control.max=max;
        control.step=1;
        control.placeholder='Keep current';
      }else{
        control.autocomplete='off';
        control.placeholder='Keep current';
      }
    }
    control.id=key;
    name.htmlFor=key;
    control.dataset.setting=key;
    control.dataset.validation=typeof options==='string'?options:'';
    control.dataset.current='';
    control.dataset.dirty='false';
    row.append(name,control);
    if(key==='protocol'||key==='altprotocol'){
      const readback=document.createElement('small');
      readback.className='protocol-readback';
      readback.textContent='Device value not read.';
      protocolReadbacks[key]=readback;
      row.append(readback);
    }
    appendSettingHelp(row,key,label);
    box.append(row);
  }
  form.append(box);
}

function showSettingsPage(page){
  const titles={primary:'I/O: Primary NMEA',secondary:'I/O: Secondary NMEA'};
  if(!Object.prototype.hasOwnProperty.call(titles,page))return;
  for(const group of form.children)group.hidden=group.dataset.page!==page;
  document.getElementById('settings-title').textContent=titles[page];
  for(const name of Object.keys(titles)){
    document.getElementById(`${name}-page-button`).setAttribute('aria-pressed',String(page===name));
  }
}

function availableDestinations(key){
  if(outputProfile!=='m1')return outputDestinations;
  return outputDestinations.filter(([value])=>key==='d1090'&&!m1D1090Supported?value===0:[0,4,5].includes(value));
}

function setOutputProfile(profile){
  if(profile!==''&&profile!=='m1'&&profile!=='general')return;
  outputProfile=profile;
  document.getElementById('m1-output-help').hidden=settingsPage!=='io'||profile!=='m1';
  for(const control of form.querySelectorAll('[data-setting]')){
    const key=control.dataset.setting;
    if(!control.dataset.outputDestination&&!maskControls[key]&&!profiledControls[key])continue;
    const selected=control.value;
    const mask=maskControls[key];
    if(control.dataset.outputDestination||profiledControls[key])control.disabled=!profile||isSending||readOnly;
    if(mask)mask.bits=availableMaskBits(mask.type,key).reduce((value,[bit])=>value|bit,0);
    control.replaceChildren();
    addPlaceholder(control,mask?'Read device first':'Not read');
    const options=mask?maskOptions(mask.type,key):profiledControls[key]?profileOptions(key,profiledControls[key]):availableDestinations(key);
    for(const [value,text] of options){
      const option=document.createElement('option');
      option.value=mask?hexByte(value):String(value);
      option.textContent=mask?`${option.value} - ${text}`:text;
      control.append(option);
    }
    if(selected&&!Array.from(control.options).some(option=>option.value===selected)){
      addReportedOption(control,selected);
    }
    control.value=selected;
    if(mask)refreshMask(key);
  }
  updateOutput();
}

function refreshMask(key){
  const {control,bits,type}=maskControls[key];
  const current=control.dataset.current;
  const valid=/^[0-9a-fA-F]{1,2}$/.test(current);
  control.disabled=!outputProfile||!valid||isSending||readOnly;
  if(control.dataset.dirty!=='true'){
    const value=valid?parseInt(current,16):0;
    const selected=valid?hexByte(type==='debug'?(value?1:0):value&bits):'';
    if(selected)addReportedOption(control,selected);
    control.value=selected;
  }
}

function checksum(body){
  let value=0;
  for(const character of body)value^=character.charCodeAt(0);
  return value.toString(16).toUpperCase().padStart(2,'0');
}

function sentence(body){
  return `$${body}*${checksum(body)}`;
}

let receiveBuffer='';
let readCount=0;
let maskReadError='';
let retryReadError='';
let retryQueue=null;
let retryKey='';
let retryFailures=[];
let readGeneration=0;
let readTimeout;
let readDeadline;
let reading=false;
let bridgeLength=0;
let waitingForApp=false;
let appReadyTimeout;
let storageSource='';
let bleDevice=null;
let bleCharacteristic=null;
let isSending=false;
let sendCompleted=false;
let sendError='';
let readOnly=false;
let transactionMode=false;
let transactionNeedsRead=false;
const stagedWriter=softRFStagedWriter(sendBluetoothCommand,()=>{
  if(bleDevice?.gatt?.connected)bleDevice.gatt.disconnect();
});
let infoTimeout;
let lastInfoMessage='';
let startReadAfterInfo=false;
const appSettingsSender=softRFAppSettingsSender({
  blocked:()=>reading||isSending||readOnly,
  output:()=>document.getElementById('output').textContent,
  transaction:()=>transactionMode,
  sentence,
  status:message=>{document.getElementById('status').textContent=message;},
  sending:()=>{
    isSending=true;
    form.querySelectorAll('[data-setting]').forEach(control=>control.disabled=true);
    for(const key of Object.keys(maskControls))refreshMask(key);
  },
  done:error=>{
    isSending=false;
    if(error==='READ_ONLY')markReadOnly();
    else{
      form.querySelectorAll('[data-setting]').forEach(control=>control.disabled=false);
      for(const key of Object.keys(maskControls))refreshMask(key);
      for(const control of form.querySelectorAll('[data-setting]')){
        if(control.dataset.outputDestination||profiledControls[control.dataset.setting])
          control.disabled=!outputProfile;
      }
    }
  }
});
window.startAppSettingsSend=()=>appSettingsSender.start();
const standaloneProfile=window.AppInventor?'':new URLSearchParams(window.location.search).get('profile');

function selectedProfile(selection){
  if(selection==='Handheld Edition (Thinknode M1)'||selection==='ThinkNode M1 (OO211)'||selection==='m1')return 'm1';
  if(selection==='Other SoftRF devices'||selection==='Other SoftRF-MB devices'||selection==='general')return 'general';
  return '';
}

function resetDeviceInfo(){
  clearTimeout(infoTimeout);
  lastInfoMessage='';
  setOutputProfile(selectedProfile(standaloneProfile));
  document.getElementById('device-info-status').textContent='Device information not yet available. Select a profile on Info if it cannot be detected.';
}

function applyDeviceInfo(model,software,selection){
  clearTimeout(infoTimeout);
  model=String(model).trim();
  software=String(software).trim();
  const status=document.getElementById('device-info-status');
  const manual=selectedProfile(selection||standaloneProfile);
  if(manual){
    setOutputProfile(manual);
    status.textContent=`Using the ${manual==='m1'?'Handheld Edition (Thinknode M1)':'Other SoftRF devices'} profile selected on Info.`;
  }else if(model==='Handheld Edition'&&['OO211','122','OO212','OO213'].includes(software)){
    setOutputProfile('m1');
    status.textContent=`Detected ThinkNode M1, firmware ${software} from device information.`;
  }else{
    setOutputProfile('');
    status.textContent=model||software
      ?`Device information: ${model||'unknown model'}, ${software||'unknown firmware'}. Select a profile on Info; capabilities have not been verified.`
      :'Device information unavailable. Select a profile on Info.';
  }
}

async function requestDeviceInfo(){
  const status=document.getElementById('device-info-status');
  if(reading||isSending){
    status.textContent='Wait for the settings operation to finish before retrying device detection.';
    return;
  }
  const bridge=window.AppInventor;
  if(bridge&&typeof bridge.setWebViewString==='function'){
    status.textContent='Reading device information from the Info page…';
    lastInfoMessage='';
    clearTimeout(infoTimeout);
    infoTimeout=setTimeout(()=>{
      status.textContent='Device information unavailable. Select a profile on Info or retry.';
      if(startReadAfterInfo)pollSettings();
    },2000);
    bridge.setWebViewString('bridge:info');
    return;
  }
  if(!bleDevice?.gatt?.connected){
    status.textContent='Connect to SoftRF before reading device information.';
    return;
  }
  status.textContent='Reading Bluetooth device information…';
  try{
    const service=await bleDevice.gatt.getPrimaryService(0x180a);
    const modelCharacteristic=await service.getCharacteristic(0x2a24);
    const softwareCharacteristic=await service.getCharacteristic(0x2a28);
    const model=new TextDecoder().decode(await modelCharacteristic.readValue());
    const software=new TextDecoder().decode(await softwareCharacteristic.readValue());
    applyDeviceInfo(model,software);
  }catch(error){
    const manual=selectedProfile(standaloneProfile);
    status.textContent=manual
      ?`Could not read device information: ${error.message||error}. Using the ${manual==='m1'?'Handheld Edition (Thinknode M1)':'Other SoftRF devices'} profile selected on Info.`
      :`Could not read device information: ${error.message||error}. Select a profile on Info.`;
  }
}

function initializeConnectionControls(){
  const bridge=window.AppInventor;
  if(bridge&&typeof bridge.setWebViewString==='function'){
    waitingForApp=true;
    document.getElementById('read-status').textContent='';
    document.getElementById('storage-status').hidden=true;
    appReadyTimeout=setTimeout(()=>{
      if(!waitingForApp)return;
      waitingForApp=false;
      document.getElementById('read-status').textContent='Automatic read could not start. Tap Read current settings to retry.';
    },5000);
    bridge.setWebViewString('bridge:ready');
    return;
  }
  document.getElementById('pc-ble-controls').hidden=false;
  document.getElementById('usage-help').textContent='On PC, connect to read settings and send changes.';
  if(!navigator.bluetooth){
    document.getElementById('ble-status').textContent='Web Bluetooth is unavailable in this browser.';
    document.querySelector('#pc-ble-controls button').disabled=true;
  }
}

async function connectBluetooth(){
  const status=document.getElementById('ble-status');
  if(!navigator.bluetooth){
    status.textContent='Web Bluetooth is unavailable in this browser.';
    return;
  }
  status.textContent='Choose your SoftRF device…';
  let device;
  try{
    device=await navigator.bluetooth.requestDevice(softRFBluetoothOptions([0x180a]));
    const server=await device.gatt.connect();
    const {write,notify}=await softRFSerialCharacteristics(server);
    readOnlyReplies=softRFReadOnlyReplies(markReadOnly,markSendError);
    notify.addEventListener('characteristicvaluechanged',event=>{
      if(bleDevice!==device)return;
      const chunk=new TextDecoder().decode(event.target.value);
      receiveChunk(chunk);
    });
    await notify.startNotifications();
    bleDevice=device;
    bleCharacteristic=write;
    resetDeviceInfo();
    device.addEventListener('gattserverdisconnected',()=>{
      if(bleDevice!==device)return;
      stagedWriter.disconnect();
      bleDevice=null;
      bleCharacteristic=null;
      resetDeviceInfo();
      status.textContent='Disconnected.';
      updateSendButton();
    });
    status.textContent=`Connected to ${device.name||'SoftRF'}.`;
    updateSendButton();
    await requestDeviceInfo();
    await pollSettings();
  }catch(error){
    if(device?.gatt?.connected)device.gatt.disconnect();
    bleDevice=null;
    bleCharacteristic=null;
    status.textContent=`Bluetooth connection failed: ${error.message||error}`;
    updateSendButton();
  }
}

function disconnectBluetooth(){
  if(bleDevice?.gatt?.connected)bleDevice.gatt.disconnect();
  else{
    bleDevice=null;
    bleCharacteristic=null;
    resetDeviceInfo();
    document.getElementById('ble-status').textContent='Disconnected.';
  }
  updateSendButton();
}

async function sendBluetoothCommand(command,settingWrite=false){
  if(!bleCharacteristic||!bleDevice?.gatt?.connected)throw new Error('Connect to SoftRF first.');
  const bytes=new TextEncoder().encode(`${command}\n`);
  const properties=bleCharacteristic.properties;
  const writeChunk=async chunk=>{
    if(properties.writeWithoutResponse&&typeof bleCharacteristic.writeValueWithoutResponse==='function'){
      await bleCharacteristic.writeValueWithoutResponse(chunk);
    }else if(properties.write&&typeof bleCharacteristic.writeValueWithResponse==='function'){
      await bleCharacteristic.writeValueWithResponse(chunk);
    }else if((properties.write||properties.writeWithoutResponse)&&typeof bleCharacteristic.writeValue==='function'){
      await bleCharacteristic.writeValue(chunk);
    }else{
      throw new Error('The BLE characteristic does not support writes.');
    }
  };
  if(!properties.write&&!properties.writeWithoutResponse){
    throw new Error('The BLE characteristic does not support writes.');
  }
  for(let offset=0;offset<bytes.length;offset+=20){
    if(settingWrite&&(readOnly||sendError))throw new Error('Device rejected the settings transaction.');
    if(!bleDevice?.gatt?.connected)throw new Error('The BLE connection was lost while sending.');
    await writeChunk(bytes.slice(offset,offset+20));
    if(offset+20<bytes.length)await new Promise(resolve=>setTimeout(resolve,20));
  }
}

function updateSendButton(){
  const button=document.getElementById('send-settings-button');
  if(button)button.disabled=readOnly||isSending||sendCompleted||transactionNeedsRead||!bleCharacteristic||!bleDevice?.gatt?.connected||!document.getElementById('output').textContent.trim();
}

function markReadOnly(){
  readOnly=true;
  form.querySelectorAll('[data-setting]').forEach(control=>control.disabled=true);
  document.getElementById('send-status').textContent=softRFReadOnlyMessage(storageSource);
  updateOutput();
}

function markSendError(reason){
  if(!isSending&&(reading||!sendCompleted))return;
  sendError=`Device rejected the settings transaction (${reason}). Save is not confirmed; read settings again.`;
  sendCompleted=true;
  document.getElementById('send-status').textContent=sendError;
  updateSendButton();
}

async function sendSettings(){
  if(readOnly)return;
  if(transactionNeedsRead){
    document.getElementById('send-status').textContent='Read settings again before sending another transaction.';
    return;
  }
  const commands=document.getElementById('output').textContent.trim().split(/\r?\n/);
  if(commands.length<2||commands.at(-1)!=='$PSRFC,SAV*3C'){
    document.getElementById('send-status').textContent='No valid setting changes to send.';
    return;
  }
  const settingCount=commands.length-1-(transactionMode?1:0);
  if(settingCount<1||(transactionMode&&commands[0]!==sentence(`PSRFS,0,txn_count,${settingCount}`))){
    document.getElementById('send-status').textContent='Invalid settings transaction; read settings again.';
    return;
  }
  if(!window.confirm(`Send ${settingCount} setting(s) and a save command? Firmware may not support writing. Verify by reading back after reboot.`))return;
  sendError='';
  if(transactionMode)transactionNeedsRead=true;
  isSending=true;
  form.querySelectorAll('[data-setting]').forEach(control=>control.disabled=true);
  for(const key of Object.keys(maskControls))refreshMask(key);
  updateSendButton();
  const status=document.getElementById('send-status');
  try{
    for(let index=0;index<commands.length-1;index++){
      if(transactionMode)await stagedWriter.send(commands[index]);
      else await sendBluetoothCommand(commands[index],true);
      if(readOnly||sendError)break;
      if(!transactionMode||index>0)status.textContent=`Transmitted setting ${index+(transactionMode?0:1)} of ${settingCount}; not yet verified.`;
      if(!transactionMode)await new Promise(resolve=>setTimeout(resolve,50));
    }
    if(!readOnly&&!sendError){
      await sendBluetoothCommand(commands.at(-1),true);
      if(!readOnly&&!sendError){
        sendCompleted=true;
        status.textContent='Commands transmitted; device acceptance and save are not confirmed. Read settings again after reboot.';
      }
    }
  }catch(error){
    if(!readOnly&&!sendError)status.textContent=`Send failed: ${error.message||error}. Some settings may have been applied; the save/reboot command was not sent unless the failure occurred during that command.`;
  }finally{
    isSending=false;
    form.querySelectorAll('[data-setting]').forEach(control=>control.disabled=readOnly);
    for(const key of Object.keys(maskControls))refreshMask(key);
    for(const control of form.querySelectorAll('[data-setting]')){
      if(control.dataset.outputDestination||profiledControls[control.dataset.setting])control.disabled=readOnly||!outputProfile;
    }
    updateSendButton();
  }
}

async function pollSettings(){
  if(isSending){
    document.getElementById('read-status').textContent='Wait for the settings transaction to finish.';
    return;
  }
  startReadAfterInfo=false;
  waitingForApp=false;
  clearTimeout(appReadyTimeout);
  const bridge=window.AppInventor;
  const useAppBridge=bridge&&typeof bridge.setWebViewString==='function';
  if(!useAppBridge&&(!bleCharacteristic||!bleDevice?.gatt?.connected)){
    document.getElementById('read-status').textContent='Connect to SoftRF before reading settings.';
    return;
  }
  const command=sentence('PSRFS,?');
  if(useAppBridge)readOnlyReplies=softRFReadOnlyReplies(markReadOnly,markSendError);
  transactionMode=false;
  m1D1090Supported=false;
  m1LimitedTraffic=false;
  m1LimitedGnss=false;
  setOutputProfile(outputProfile);
  bridgeLength=0;
  receiveBuffer='';
  readCount=0;
  maskReadError='';
  retryReadError='';
  retryQueue=null;
  retryKey='';
  retryFailures=[];
  readGeneration++;
  storageSource='';
  reading=true;
  for(const control of form.querySelectorAll('[data-setting]')){
    control.dataset.current='';
    if(control.dataset.dirty!=='true')control.value='';
    updateProtocolReadback(control);
  }
  for(const key of Object.keys(maskControls))refreshMask(key);
  updateOutput();
  document.getElementById('storage-status').textContent='Waiting for storage source…';
  document.getElementById('read-status').textContent=useAppBridge?'':'Waiting for settings from the device…';
  clearTimeout(readTimeout);
  clearTimeout(readDeadline);
  readTimeout=setTimeout(finishRead,5000);
  readDeadline=setTimeout(finishRead,20000);
  try{
    if(useAppBridge)bridge.setWebViewString(command);
    else await sendBluetoothCommand(command);
  }catch(error){
    clearTimeout(readTimeout);
    clearTimeout(readDeadline);
    reading=false;
    invalidateMaskReadback();
    document.getElementById('read-status').textContent=`Could not send settings query: ${error.message||error}`;
    document.getElementById('storage-status').textContent='Storage source unavailable because the settings query could not be sent.';
    reportStorageSource('Unavailable');
  }
}

function invalidateMaskReadback(){
  for(const key of Object.keys(maskControls)){
    maskControls[key].control.dataset.current='';
    refreshMask(key);
  }
  updateOutput();
}

function reportStorageSource(source){
  if(window.AppInventor&&typeof window.AppInventor.setWebViewString==='function'){
    window.AppInventor.setWebViewString(`bridge:storage:${source}`);
  }
}

function settingControl(key){
  return Array.from(form.querySelectorAll('[data-setting]')).find(control=>control.dataset.setting===key);
}

function updateProtocolReadback(control){
  const readback=protocolReadbacks[control.dataset.setting];
  if(!readback)return;
  const value=control.dataset.current;
  const option=Array.from(control.options).find(item=>item.value===value);
  readback.textContent=value?`Device last reported: ${option?option.textContent:value}.`:'Device value not read.';
}

function receiveLine(line){
  line=line.trim();
  if(!line)return;
  const storageMatch=line.match(/\bsettings\s+loaded\s+from\s*:\s*([^,#\r\n]+)/i);
  if(storageMatch){
    storageSource=storageMatch[1].trim();
    document.getElementById('storage-status').textContent=storageSource
      ?`Settings loaded from: ${storageSource}`
      :'The device reported an empty storage source.';
    if(storageSource)reportStorageSource(storageSource);
    return;
  }
  let key;
  let value;
  if(line.startsWith('$PSRFS,')){
    const reply=softRFSettingReply(line);
    if(!reply)return;
    key=reply.key;
    value=reply.value;
  }else{
    const setting=line.split('#',1)[0].trim();
    const separator=setting.indexOf(',');
    if(separator<1)return;
    key=setting.slice(0,separator).trim();
    value=setting.slice(separator+1).trim();
  }
  if(key==='config_transaction'&&value==='1'){
    transactionMode=true;
    return;
  }
  if(key==='config_d1090'&&value==='1'){
    m1D1090Supported=true;
    if(outputProfile==='m1')setOutputProfile(outputProfile);
    return;
  }
  if(key==='config_m1_nmea_t'&&value==='1'){
    m1LimitedTraffic=true;
    if(outputProfile==='m1')setOutputProfile(outputProfile);
    return;
  }
  if(key==='config_m1_nmea_g'&&value==='1'){
    m1LimitedGnss=true;
    if(outputProfile==='m1')setOutputProfile(outputProfile);
    return;
  }
  if(key==='idpref')key='epdidpref';
  if(key===retryKey&&!line.startsWith('$PSRFS,'))return;
  const control=settingControl(key);
  if(!control)return;
  control.dataset.current=value;
  if(maskControls[key]){
    if(!/^[0-9a-fA-F]{1,2}$/.test(value))maskReadError=`Invalid ${key} value reported by the device. Read settings again.`;
    refreshMask(key);
  }else if(control.dataset.dirty!=='true'){
    if(control.tagName==='SELECT'&&!Array.from(control.options).some(option=>option.value===value)){
      const option=document.createElement('option');
      option.value=value;
      option.textContent=`${value} (reported by device)`;
      if((key==='protocol'||key==='altprotocol')&&value==='6'){
        option.textContent='Legacy (reported by device)';
        option.disabled=true;
        option.hidden=true;
      }
      if(control.dataset.outputDestination||profiledControls[key])option.disabled=true;
      control.append(option);
    }
    control.value=value;
  }
  updateProtocolReadback(control);
  readCount++;
  updateOutput();
}

function finishRead(){
  if(!reading)return;
  pollBridge();
  if(!reading)return;
  const pendingLine=receiveBuffer.trim();
  receiveBuffer='';
  if(pendingLine)receiveLine(pendingLine);
  if(retryQueue===null){
    retryQueue=readCount?Array.from(form.querySelectorAll('[data-setting]'))
      .filter(control=>(control.dataset.setting==='antighost'||maskControls[control.dataset.setting])&&!control.dataset.current)
      .map(control=>control.dataset.setting):[];
  }
  if(retryKey){
    const control=settingControl(retryKey);
    if(!control.dataset.current)retryFailures.push(retryKey);
    retryKey='';
  }
  while(retryQueue.length){
    const key=retryQueue.shift();
    const control=settingControl(key);
    if(control.dataset.current)continue;
    retryKey=key;
    document.getElementById('read-status').textContent=`Reading missing setting: ${key==='antighost'?'ghost removal':key}…`;
    clearTimeout(readTimeout);
    clearTimeout(readDeadline);
    readTimeout=setTimeout(finishRead,2000);
    readDeadline=setTimeout(finishRead,2000);
    const command=sentence(`PSRFS,0,${key},?`);
    const generation=readGeneration;
    const fail=error=>{
      if(!reading||readGeneration!==generation||retryKey!==key)return;
      retryReadError=`Could not read ${key==='antighost'?'ghost removal':key}: ${error.message||error}`;
      retryQueue=[];
      finishRead();
    };
    try{
      if(window.AppInventor&&typeof window.AppInventor.setWebViewString==='function'){
        window.AppInventor.setWebViewString(command);
      }else{
        sendBluetoothCommand(command).catch(fail);
      }
    }catch(error){
      fail(error);
    }
    return;
  }
  reading=false;
  retryFailures=retryFailures.filter(key=>!settingControl(key).dataset.current);
  if(retryFailures.length&&!retryReadError){
    retryReadError=`Settings not reported by the device: ${retryFailures.map(key=>key==='antighost'?'ghost removal':key).join(', ')}.`;
  }
  if(readCount&&transactionMode&&!maskReadError&&!retryReadError){
    appSettingsSender.resetAfterRead();
    transactionNeedsRead=false;
  }
  for(const key of Object.keys(maskControls))refreshMask(key);
  updateOutput();
  clearTimeout(readTimeout);
  clearTimeout(readDeadline);
  if(window.AppInventor&&typeof window.AppInventor.setWebViewString==='function'){
    window.AppInventor.setWebViewString('bridge:stop');
  }
  if(!storageSource){
    document.getElementById('storage-status').textContent='Storage source not reported by device.';
    reportStorageSource('Not reported');
  }
  document.getElementById('read-status').textContent=maskReadError||retryReadError|| (readCount
    ?(window.AppInventor&&typeof window.AppInventor.setWebViewString==='function'?'':`Received ${readCount} setting value(s).`)
    :'No settings received. Check the BLE connection and firmware.');
  if(window.AppInventor&&typeof window.AppInventor.setWebViewString==='function'){
    setTimeout(()=>{if(!reading)requestDeviceInfo();},100);
  }
}

let readOnlyReplies=softRFReadOnlyReplies(markReadOnly,markSendError);

function receiveChunk(chunk){
  readOnlyReplies(chunk);
  stagedWriter.receive(chunk);
  if(!reading)return;
  clearTimeout(readTimeout);
  readTimeout=setTimeout(finishRead,1500);
  receiveBuffer+=String(chunk).replace(/\0/g,'');
  const lines=receiveBuffer.split(/\r\n|\n|\r/);
  receiveBuffer=lines.pop();
  for(const line of lines)receiveLine(line);
  if(retryKey){
    const control=settingControl(retryKey);
    if(control.dataset.current){
      clearTimeout(readTimeout);
      readTimeout=setTimeout(finishRead,0);
    }
  }
  if(receiveBuffer.length>2048)receiveBuffer=receiveBuffer.slice(-512);
}

function pollBridge(){
  const bridge=window.AppInventor;
  if(!bridge||typeof bridge.getWebViewString!=='function')return;
  const value=String(bridge.getWebViewString()||'');
  if(appSettingsSender.poll(value))return;
  if(value.startsWith('info|')){
    if(value===lastInfoMessage)return;
    lastInfoMessage=value;
    const parts=value.split('|');
    applyDeviceInfo(parts[1]||'',parts[2]||'',parts[3]||'');
    if(startReadAfterInfo)pollSettings();
    return;
  }
  if(value==='bridge:refresh'){
    pollSettings();
    return;
  }
  if(waitingForApp&&(value==='bridge:connected'||value==='bridge:not-ready')){
    waitingForApp=false;
    clearTimeout(appReadyTimeout);
    if(value==='bridge:connected'){
      resetDeviceInfo();
      startReadAfterInfo=true;
      requestDeviceInfo();
    }
    else document.getElementById('read-status').textContent='Connect to SoftRF before reading settings.';
    return;
  }
  if(!reading)return;
  if(value==='overflow|'){
    clearTimeout(readTimeout);
    clearTimeout(readDeadline);
    reading=false;
    invalidateMaskReadback();
    document.getElementById('read-status').textContent='Too much Bluetooth data to read settings. Try again.';
    document.getElementById('storage-status').textContent='Storage source unavailable because the read was interrupted.';
    reportStorageSource('Unavailable');
    return;
  }
  if(!value.startsWith('rx|'))return;
  const data=value.slice(3);
  if(data.length<bridgeLength){
    clearTimeout(readTimeout);
    clearTimeout(readDeadline);
    reading=false;
    invalidateMaskReadback();
    bridge.setWebViewString('bridge:stop');
    document.getElementById('read-status').textContent='Settings data was interrupted. Read current settings again.';
    document.getElementById('storage-status').textContent='Storage source unavailable because the read was interrupted.';
    reportStorageSource('Unavailable');
    return;
  }
  if(data.length===bridgeLength)return;
  receiveChunk(data.slice(bridgeLength));
  bridgeLength=data.length;
}

function updateOutput(){
  const lines=[];
  let invalid=readOnly?'Device reports settings are read-only; changes cannot be sent.':'';
  if(!invalid&&settingsPage==='device'&&outputProfile==='m1'&&!reading){
    const primary=settingControl('protocol');
    const alternate=settingControl('altprotocol');
    const changed=[primary,alternate].some(control=>control.dataset.dirty==='true'&&control.value!==control.dataset.current);
    const supported={'1':['7','8'],'2':['1','5','7','8'],'5':['1','2','7','8'],'6':['7'],'7':['1','2','5','6','8'],'8':['1','7']};
    if(changed&&primary.value&&alternate.value&&alternate.value!=='0'&&
       supported[primary.value]&&!supported[primary.value].includes(alternate.value)){
      invalid='This primary and alternate radio protocol combination is not supported by Handheld Edition firmware. Choose a different combination or set the alternate to None.';
    }
  }
  for(const control of form.querySelectorAll('[data-setting]')){
    if(invalid)break;
    if(control.dataset.dirty!=='true')continue;
    if(reading){
      invalid='Wait for the settings read to finish before sending changes.';
      break;
    }
    if((transactionMode||control.dataset.setting==='gn_to_gp')&&!control.dataset.current){
      invalid=`${control.dataset.setting} was not reported by this device and cannot be changed.`;
      break;
    }
    let value=control.value.trim();
    const type=control.dataset.validation;
    if(!outputProfile&&(maskControls[control.dataset.setting]||control.dataset.outputDestination||profiledControls[control.dataset.setting])){
      invalid='Device profile not detected. Select a profile on Info before sending device-dependent settings.';
      break;
    }
    if((maskControls[control.dataset.setting]||control.dataset.outputDestination||profiledControls[control.dataset.setting]||
        control.dataset.setting==='protocol'||control.dataset.setting==='altprotocol')&&
       Array.from(control.options).some(option=>option.value===value&&option.disabled)){
      invalid=`Choose an available option for ${control.dataset.setting}.`;
      break;
    }
    if(maskControls[control.dataset.setting]&&!/^[0-9a-fA-F]{1,2}$/.test(control.dataset.current)){
      invalid=`Read ${control.dataset.setting} from the device before sending its changes.`;
      break;
    }
    if(maskControls[control.dataset.setting]&&/^[0-9a-fA-F]{1,2}$/.test(value)){
      const {bits}=maskControls[control.dataset.setting];
      value=hexByte((parseInt(control.dataset.current,16)&~bits)|parseInt(value,16));
    }
    if(!value&&!type.startsWith('text:'))continue;
    if(control.dataset.validation==='hex6'||control.dataset.validation==='team')value=value.toUpperCase();
    if(control.dataset.validation==='hex6'&&!/^[0-9a-fA-F]{6}$/.test(value)){
      invalid='Aircraft IDs must be exactly six hexadecimal digits.';
      break;
    }
    if(control.dataset.validation==='team'&&!/^[0-9a-fA-F]{6}$/.test(value)){
      invalid='Team member ID must be exactly six hexadecimal digits.';
      break;
    }
    if(control.dataset.validation==='loginterval'&&(!/^\d+$/.test(value)||Number(value)<1||Number(value)>255)){
      invalid='Log interval must be a whole number from 1 to 255.';
      break;
    }
    if(type==='hex2'||type==='hex8'){
      const length=type==='hex2'?2:8;
      if(!new RegExp(`^[0-9a-fA-F]{1,${length}}$`).test(value)){
        invalid=`${control.dataset.setting} must contain 1 to ${length} hexadecimal digits.`;
        break;
      }
      value=value.toUpperCase().padStart(length,'0');
    }
    if(type.startsWith('int:')){
      const [,min,max]=type.split(':').map(Number);
      if(!/^-?\d+$/.test(value)||Number(value)<min||Number(value)>max){
        invalid=`${control.dataset.setting} must be a whole number from ${min} to ${max}.`;
        break;
      }
    }
    if(type.startsWith('text:')&&(!/^[\x20-\x7E]*$/.test(value)||/[,$#!*]/.test(value)||value.startsWith('?')||value.length>Number(type.split(':')[1]))){
      invalid=`${control.dataset.setting} contains unsupported characters or is too long.`;
      break;
    }
    let current=control.dataset.current;
    if((type==='hex2'||type==='hex8')&&/^[0-9a-fA-F]+$/.test(current))current=current.toUpperCase().padStart(type==='hex2'?2:8,'0');
    if(value===current)continue;
    const body=`PSRFS,0,${control.dataset.setting},${value}`;
    lines.push(`$${body}*${checksum(body)}`);
  }
  const output=document.getElementById('output');
  const status=document.getElementById('status');
  const begin=transactionMode&&lines.length?`${sentence(`PSRFS,0,txn_count,${lines.length}`)}\n`:'';
  output.textContent=invalid?'':lines.length?`${begin}${lines.join('\n')}\n$PSRFC,SAV*3C`:'';
  status.textContent=invalid|| (lines.length?`${lines.length} setting(s) ready to send.`:'No changes selected.');
  updateSendButton();
}

function markChanged(event){
  if(readOnly)return;
  if(event.target.matches('[data-setting]')){
    event.target.dataset.dirty='true';
    sendCompleted=false;
    document.getElementById('send-status').textContent='';
  }
  updateOutput();
}

form.addEventListener('input',markChanged);
form.addEventListener('change',markChanged);
initializeConnectionControls();
window.addEventListener('pagehide',()=>{
  if(appSettingsSender.active())appSettingsSender.cancel();
  if(reading&&window.AppInventor&&typeof window.AppInventor.setWebViewString==='function'){
    window.AppInventor.setWebViewString('bridge:stop');
  }
});
setInterval(pollBridge,5);
