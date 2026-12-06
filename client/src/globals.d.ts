declare module "*.css";

declare module "soundtouchjs" {
  export class SoundTouch {
    pitch: number;
    pitchOctaves: number;
    pitchSemitones: number;
    tempo: number;
    rate: number;
    clear(): void;
  }
  export class WebAudioBufferSource {
    constructor(buffer: AudioBuffer);
    readonly position: number;
  }
  export class SimpleFilter {
    constructor(source: WebAudioBufferSource, pipe: SoundTouch);
    readonly sourcePosition: number;
    extract(target: Float32Array, numFrames: number): number;
    clear(): void;
  }
}
