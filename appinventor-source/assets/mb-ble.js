const softRFSerialProfiles=[
  {service:'6e400001-b5a3-f393-e0a9-e50e24dcca9e',write:'6e400002-b5a3-f393-e0a9-e50e24dcca9e',notify:'6e400003-b5a3-f393-e0a9-e50e24dcca9e'},
  {service:0xffe0,write:0xffe1,notify:0xffe1}
];

function softRFBluetoothOptions(optionalServices=[]){
  const serialServices=softRFSerialProfiles.map(profile=>profile.service);
  return {filters:serialServices.map(service=>({services:[service]})),optionalServices:[...serialServices,...optionalServices]};
}

async function softRFSerialCharacteristics(server){
  for(const profile of softRFSerialProfiles){
    try{
      const service=await server.getPrimaryService(profile.service);
      const write=await service.getCharacteristic(profile.write);
      const notify=profile.notify===profile.write?write:await service.getCharacteristic(profile.notify);
      if((!write.properties.write&&!write.properties.writeWithoutResponse)||
         (!notify.properties.notify&&!notify.properties.indicate))continue;
      return {write,notify};
    }catch(error){
      if(error.name!=='NotFoundError')throw error;
    }
  }
  throw new Error('No supported Bluetooth serial service with writable and notifiable characteristics was found.');
}

function softRFReadOnlyReplies(onReadOnly,onSendError){
  let buffer='';
  function check(line){
    const match=line.trim().match(/^\$((?:PSRFS|PSRFC),ERR,(READ_ONLY|INVALID|UNSUPPORTED|BUSY|STORAGE))\*([0-9a-f]{2})$/i);
    if(!match)return false;
    let sum=0;
    for(const character of match[1])sum^=character.charCodeAt(0);
    if(sum!==parseInt(match[3],16))return false;
    if(match[2].toUpperCase()==='READ_ONLY')onReadOnly();
    else onSendError(match[2].toUpperCase());
    return true;
  }
  return chunk=>{
    buffer+=String(chunk).replace(/\0/g,'');
    const lines=buffer.split(/\r\n|\n|\r/);
    buffer=lines.pop();
    for(const line of lines)check(line);
    if(check(buffer))buffer='';
    if(buffer.length>2048)buffer=buffer.slice(-512);
  };
}

function softRFSettingReply(line){
  const match=line.match(/^\$(PSRFS,0,([^,*]+),([^*]*))\*([0-9a-f]{2})$/i);
  if(!match)return null;
  let sum=0;
  for(const character of match[1])sum^=character.charCodeAt(0);
  if(sum!==parseInt(match[4],16))return null;
  return {key:match[2],value:match[3]};
}

function softRFReadOnlyMessage(source){
  const reason='Device reports settings are read-only. Changes and save are not confirmed.';
  return /^(settings\.txt|file)$/i.test(source)
    ?`${reason} On an M1, disconnect USB power and reopen this page to retry.`
    :`${reason} Reload this page to try another device.`;
}

function softRFStagedWriter(write,onAbort){
  let pending=null,buffer='';
  function finish(error){
    if(!pending)return;
    const waiting=pending;
    pending=null;
    clearTimeout(waiting.timer);
    if(error)waiting.reject(new Error(error));
    else waiting.resolve();
  }
  return {
    async send(command){
      if(pending)throw new Error('Another settings acknowledgement is pending.');
      buffer='';
      const acknowledgement=new Promise((resolve,reject)=>{
        pending={resolve,reject,timer:setTimeout(
          ()=>finish('Device did not acknowledge a setting; save was not sent.'),5000)};
      });
      try{
        await Promise.all([write(command,true),acknowledgement]);
      }catch(error){
        try{onAbort();}
        catch(failure){throw new Error(`${error.message||error} Bluetooth disconnect failed: ${failure.message||failure}.`);}
        throw error;
      }finally{
        if(pending){clearTimeout(pending.timer);pending=null;}
        buffer='';
      }
    },
    receive(chunk){
      if(!pending)return;
      buffer+=String(chunk).replace(/\0/g,'');
      const lines=buffer.split(/\r\n|\n|\r/);
      buffer=lines.pop();
      for(const line of lines){
        const match=line.trim().match(/^\$([^*]+)\*([0-9a-f]{2})$/i);
        if(!match)continue;
        let checksum=0;
        for(const character of match[1])checksum^=character.charCodeAt(0);
        if(checksum!==parseInt(match[2],16))continue;
        const body=match[1].toUpperCase();
        if(body==='PSRFS,OK,STAGED'){finish();break;}
        if(/^PSRF[SC],ERR,(READ_ONLY|INVALID|UNSUPPORTED|BUSY|STORAGE)$/.test(body)){
          finish(`Device rejected settings (${body.split(',')[2]}); save was not sent.`);
          break;
        }
      }
      if(buffer.length>2048)finish('Bluetooth response was too long; save was not sent.');
    },
    disconnect(){finish('Bluetooth disconnected; save was not sent.');}
  };
}

function softRFAppTransaction(bridge,onStatus,onDone){
  let state='',commands=[],index=0,offset=0,buffer='',timer;
  const stop=(message,error='')=>{
    if(!state)return;
    clearTimeout(timer);
    state='';
    try{bridge.setWebViewString('bridge:send-stop');}
    catch(failure){message+=` Bridge cleanup failed: ${failure.message||failure}.`;}
    onStatus(message);
    onDone(error);
  };
  const timeout=message=>{
    clearTimeout(timer);
    timer=setTimeout(()=>stop(message),5000);
  };
  const next=()=>{
    const command=commands[index++];
    state=index===commands.length?'saving':'staging';
    try{bridge.setWebViewString(command);}
    catch(failure){
      stop(`Bluetooth bridge write failed: ${failure.message||failure}. Save is not confirmed.`);
      return;
    }
    if(state==='saving'){
      onStatus('Save requested; device acceptance is not confirmed. Reconnect and read settings.');
      timeout('Save requested; device acceptance is not confirmed. Reconnect and read settings.');
    }else{
      onStatus(`Waiting for device acknowledgement ${index} of ${commands.length-1}.`);
      timeout('Device did not acknowledge a setting. Save was not sent; read settings again.');
    }
  };
  const lineReceived=(line,acknowledged)=>{
    const match=line.trim().match(/^\$([^*]+)\*([0-9a-f]{2})$/i);
    if(!match)return;
    let checksum=0;
    for(const character of match[1])checksum^=character.charCodeAt(0);
    if(checksum!==parseInt(match[2],16))return;
    const body=match[1].toUpperCase();
    const error=body.match(/^PSRF[SC],ERR,(READ_ONLY|INVALID|UNSUPPORTED|BUSY|STORAGE)$/);
    if(error){
      stop(`Device rejected settings (${error[1]}). Save is not confirmed; read settings again.`,error[1]);
    }else if(!acknowledged&&state==='staging'&&body==='PSRFS,OK,STAGED'){
      next();
      return true;
    }
    return false;
  };
  return {
    start(value){
      if(state||!Array.isArray(value)||value.length<3)return false;
      commands=value.slice(); index=0; offset=0; buffer=''; state='starting';
      onStatus('Preparing Bluetooth settings transaction.');
      timeout('Bluetooth settings bridge did not respond. Save was not sent.');
      try{bridge.setWebViewString('bridge:send-start');}
      catch(failure){stop(`Bluetooth bridge failed: ${failure.message||failure}. Save was not sent.`);}
      return true;
    },
    active(){return !!state;},
    poll(value){
      if(!state)return false;
      if(value==='send:disconnected'){
        stop(state==='saving'?
          'Device disconnected after the save request. Reconnect and read settings to verify.':
          'Device disconnected before all settings were acknowledged. Save was not sent.');
        return true;
      }
      if(value==='overflow|'){
        stop(state==='saving'?
          'Bluetooth response overflowed after the save request. Read settings again.':
          'Bluetooth response overflowed. Save was not sent; read settings again.');
        return true;
      }
      if(state==='starting'&&value==='send:ready'){
        next();
        return true;
      }
      if(!value.startsWith('rx|'))return true;
      const received=value.slice(3);
      if(received.length<offset){
        stop(state==='saving'?
          'Bluetooth response was interrupted after the save request. Read settings again.':
          'Bluetooth response was interrupted. Save was not sent; read settings again.');
        return true;
      }
      buffer+=received.slice(offset).replace(/\0/g,'');
      offset=received.length;
      const lines=buffer.split(/\r\n|\n|\r/);
      buffer=lines.pop();
      let acknowledged=false;
      for(const line of lines){
        if(!state)break;
        acknowledged=lineReceived(line,acknowledged)||acknowledged;
      }
      if(buffer.length>2048)stop('Bluetooth response was too long. Read settings again.');
      return true;
    },
    cancel(){stop('Settings transaction interrupted. Read settings again.');}
  };
}

function softRFAppSettingsSender(options){
  const bridge=window.AppInventor;
  let needsRead=false;
  const transaction=bridge&&softRFAppTransaction(bridge,options.status,error=>{
    needsRead=true;
    options.done(error);
  });
  return {
    start(){
      if(!transaction||transaction.active()||options.blocked()){
        options.status('Settings are unavailable or another operation is in progress.');
        return;
      }
      if(needsRead){
        options.status('Read settings again before sending another transaction.');
        return;
      }
      const output=options.output().trim();
      if(!output){
        options.status('No valid setting changes to send.');
        return;
      }
      if(!options.transaction()){
        bridge.setWebViewString(output);
        return;
      }
      const commands=output.split(/\r?\n/);
      const count=commands.length-2;
      if(count<1||commands[0]!==options.sentence(`PSRFS,0,txn_count,${count}`)||
         commands[commands.length-1]!=='$PSRFC,SAV*3C'){
        options.status('Invalid settings transaction; read settings again.');
        return;
      }
      if(!window.confirm(`Send ${count} setting(s) and request a save? Read them back after reboot.`))return;
      options.sending();
      transaction.start(commands);
    },
    poll(value){return transaction?transaction.poll(value):false;},
    active(){return !!transaction&&transaction.active();},
    resetAfterRead(){if(!this.active())needsRead=false;},
    cancel(){if(transaction)transaction.cancel();}
  };
}
