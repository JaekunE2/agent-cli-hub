'use strict';
module.exports=function mockSR(){
  window.voice={instances:[],sent:[],work:false};
  const mock=class {
    start(){voice.instances.push(this);this.onstart()}
    finish(text){this.onresult({results:[{isFinal:true,0:{transcript:text}}]});this.onend()}
    stop(){this.onend()}
    abort(){this.onend()}
  };
  window.webkitSpeechRecognition=window.SpeechRecognition=mock;
};
