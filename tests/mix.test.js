module.exports = async (page,t) => {
  await page.evaluate(async()=>{
    const proto=AudioContext.prototype, make=proto.createDynamicsCompressor;
    proto.createDynamicsCompressor=function(){
      window.bus=make.call(this);
      return window.bus;
    };
    window.mix=await import('./js/audio.js');
    const {settings}=await import('./js/state.js');
    settings.vol=.7;settings.mute=false;
  });
  await page.keyboard.press('Shift');
  await page.waitForFunction(()=>mix.sampled('rifle') && mix.sampled('shotgun') && mix.sampled('hit_conc'),null,{timeout:15000});
  const out=await page.evaluate(async()=>{
    const {cam,stepCam}=await import('./js/rts/camera.js');
    const pos={x:57,y:1,z:48};
    function orient(yaw,d){
      Object.assign(cam,{director:false,tx:48,tz:48,gx:48,gz:48,yaw,gyaw:yaw,dist:d,gdist:d,pitch:1,gpitch:1});
      stepCam(0,0);mix.trackMix(cam);
      return mix.spatialParams(pos,.022);
    }
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    // The loudest sample of each channel is kept on the audio thread, so a main thread stalled by slow frames
    // cannot miss the shot between two reads.
    const ac=bus.context;
    await ac.audioWorklet.addModule(URL.createObjectURL(new Blob([`registerProcessor('peak',class extends AudioWorkletProcessor{
      constructor(){super();this.p=[0,0];this.port.onmessage=e=>{if(e.data==='read')this.port.postMessage(this.p);this.p=[0,0];};}
      process(ins){const c=ins[0];for(let i=0;i<2&&i<c.length;i++)for(const x of c[i])this.p[i]=Math.max(this.p[i],Math.abs(x));return true;}})`],{type:'text/javascript'})));
    const meter=new AudioWorkletNode(ac,'peak',{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:'explicit'});
    const sink=ac.createGain();sink.gain.value=0;bus.connect(meter);meter.connect(sink);sink.connect(ac.destination);
    const read=()=>new Promise(r=>{meter.port.onmessage=e=>r(e.data);meter.port.postMessage('read');});
    const until=async s=>{const t0=ac.currentTime;while(ac.currentTime<t0+s) await sleep(20);};   // audio time, not wall time
    async function channels(yaw){
      const s=orient(yaw,24);
      await read();   // clear
      mix.gunReport(pos,'rifle');
      await until(.25);
      return {...s,peaks:await read()};
    }
    const right=await channels(0); await until(.9); await read();
    const left=await channels(Math.PI);
    const far=orient(0,220);
    mix.passBy(43,1,48,10,0,0,1);
    orient(0,24);
    mix.passBy(43,1,48,10,0,0,.2);
    const missed=mix.getAudioInfo().passCount;
    mix.passBy(43,1,48,10,0,0,1);
    const crossed=mix.getAudioInfo().passCount;
    orient(0,24); mix.groundStrike(pos);
    for(let i=0;i<400;i++) mix.gunReport({x:i%96,y:1,z:i%75},'mg');
    const {voices,reportCount,strikeCount}=mix.getAudioInfo();
    await sleep(1200);
    return {left,right,far,missed,crossed,voices,reportCount,strikeCount,after:mix.getAudioInfo().voices};
  });
  t.log(JSON.stringify(out));
  t.ok(out.right.peaks[1]>out.right.peaks[0]*1.5 && out.left.peaks[0]>out.left.peaks[1]*1.5,'actual stereo signal follows camera rotation');
  t.ok(out.far.gain<out.right.gain && out.far.cutoff<out.right.cutoff,'zoom attenuates level and high frequencies');
  t.ok(!out.missed && out.crossed===1,"only an actual close crossing makes a pass sound");
  t.ok(out.reportCount>=2 && out.strikeCount>0,'recorded reports and ground impacts');
  t.ok(out.voices<=32 && out.after===0,'large volleys stay bounded and voices end');
};
