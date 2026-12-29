/* Collect a few render quanta together to avoid flooding the main thread. */
class MonoCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(1024);
    this.index = 0;
    this.port.onmessage = () => {
      if (this.index) this.port.postMessage(this.block.slice(0,this.index));
      this.port.postMessage(null);
    };
  }
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (samples) {
      for (let i=0;i<samples.length;i++) {
        this.block[this.index++] = samples[i];
        if (this.index === this.block.length) {
          this.port.postMessage(this.block,[this.block.buffer]);
          this.block = new Float32Array(1024);
          this.index=0;
        }
      }
    }
    return true;
  }
}
registerProcessor('echo-capture', MonoCapture);

