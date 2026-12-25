// Runs on the audio thread. Collects sound into blocks and hands them to the
// page, stamped with the audio clock time of the first sample. The first
// channel is what the microphone hears. The second is what the app itself is
// playing in the same moments, so that it can be taken out again.
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 1024;
    this.mic = new Float32Array(this.size);
    this.own = new Float32Array(this.size);
    this.filled = 0;
    this.startTime = 0;
  }

  process(inputs) {
    const mic = inputs[0] && inputs[0][0];
    if (!mic) return true;
    const own = inputs[0][1];
    let offset = 0;
    while (offset < mic.length) {
      if (this.filled === 0) this.startTime = currentTime + offset / sampleRate;
      const take = Math.min(mic.length - offset, this.size - this.filled);
      this.mic.set(mic.subarray(offset, offset + take), this.filled);
      if (own) this.own.set(own.subarray(offset, offset + take), this.filled);
      else this.own.fill(0, this.filled, this.filled + take);
      this.filled += take;
      offset += take;
      if (this.filled === this.size) {
        const samples = this.mic.slice(0);
        const played = this.own.slice(0);
        this.port.postMessage({ samples, own: played, time: this.startTime }, [samples.buffer, played.buffer]);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('mc-capture', CaptureProcessor);
