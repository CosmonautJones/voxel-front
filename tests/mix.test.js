module.exports = async (page,t) => {
  await page.evaluate(async()=>{
    const proto=AudioContext.prototype, make=proto.createDynamicsCompressor;
    proto.createDynamicsCompressor=function(){
      const bus=make.call(this), split=this.createChannelSplitter(2);
      bus.connect(split);
      window.meters=[0,1].map(i=>{const a=this.createAnalyser();a.fftSize=8192;split.connect(a,i);return a;});
      return bus;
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
    async function channels(yaw){
      const s=orient(yaw,24);
      mix.gunReport(pos,'rifle');
      let peaks=[0,0];
      for(let n=0;n<6;n++){
        await sleep(35);
        meters.forEach((m,i)=>{const a=new Float32Array(m.fftSize);m.getFloatTimeDomainData(a);
          for(const x of a) peaks[i]=Math.max(peaks[i],Math.abs(x));});
      }
      return {...s,peaks};
    }
    const right=await channels(0); await sleep(850);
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
