import type { FireState } from "./tasks";

export type Sound = "start" | "check" | "stick" | "steps" | "wood";
const EFFECTS: Sound[] = ["start", "check", "stick", "steps", "wood"];
// iPhone の Safari は、マナーモードだと Web Audio を鳴らさない（Safari 17 以降で変えられる）。
// 音をオンにしている間だけ「再生」として扱ってもらい、オフにしたら元に戻す
type AudioSessionType = "playback" | "auto";
function setAudioSession(type: AudioSessionType) {
  const session = (globalThis.navigator as (Navigator & { audioSession?: { type: string } }) | undefined)?.audioSession;
  if (!session) return;
  try { session.type = type; } catch { /* 対応していない端末では今まで通り */ }
}

export const FIRE_VOLUME: Record<FireState, number> = { ember: 0.3, weak: 0.5, normal: 0.75, strong: 1 };

export class CampAudio {
  private context = new AudioContext();
  private ambient = this.context.createGain();
  private sfx = this.context.createGain();
  private channels = { fire: this.context.createGain() };
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private loops = new Set<string>();
  private disposed = false;
  private enabled = false;
  private fire = 0.3;
  private boostedUntil = 0;
  private timer: ReturnType<typeof setInterval>;

  constructor() {
    this.ambient.gain.value = 0;
    this.sfx.gain.value = 0;
    this.ambient.connect(this.context.destination);
    this.sfx.connect(this.context.destination);
    Object.values(this.channels).forEach((gain) => { gain.gain.value = 0; gain.connect(this.ambient); });
    this.timer = setInterval(() => this.changeFire(), 3500);
  }

  private ramp(node: GainNode, value: number, seconds = 0.15) {
    // Firefox には cancelAndHoldAtTime がないので、今の値を置き直してから変える
    const now = this.context.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setValueAtTime(node.gain.value, now);
    node.gain.linearRampToValueAtTime(value, now + seconds);
  }

  private load(name: string) {
    let buffer = this.buffers.get(name);
    if (!buffer) {
      buffer = fetch(`/audio/${name}.m4a`).then((response) => {
        if (!response.ok) throw new Error("音源を読み込めませんでした");
        return response.arrayBuffer();
      }).then((data) => this.context.decodeAudioData(data));
      this.buffers.set(name, buffer);
      void buffer.catch(() => this.buffers.delete(name));
    }
    return buffer;
  }

  private async loop(name: keyof CampAudio["channels"]) {
    if (this.loops.has(name)) return;
    this.loops.add(name);
    try {
      const buffer = await this.load(name);
      if (this.disposed) return;
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = 0.05;
      source.loopEnd = buffer.duration - 0.05;
      source.connect(this.channels[name]);
      source.start(0, 0.05);
    } catch { this.loops.delete(name); }
  }

  async enable() {
    setAudioSession("playback");
    await this.context.resume();
    if (this.disposed) return;

  }

  update(enabled: boolean, ambient: number, sfx: number, state: FireState) {
    this.enabled = enabled;
    this.ramp(this.ambient, enabled ? ambient : 0);
    this.ramp(this.sfx, enabled ? sfx : 0);
    this.fire = FIRE_VOLUME[state];
    this.changeFire();
    if (!enabled) {
      setAudioSession("auto");
      return;
    }
    EFFECTS.forEach((sound) => { void this.load(sound).catch(() => {}); });
    void this.loop("fire");
  }

  private changeFire() {
    const boost = this.context.currentTime < this.boostedUntil ? 1.15 : 1;
    this.ramp(this.channels.fire, this.fire * (0.92 + Math.random() * 0.16) * boost, 3);
  }

  boost() {
    if (!this.enabled) return;
    const now = this.context.currentTime;
    this.boostedUntil = now + 1.5;
    this.ramp(this.channels.fire, this.fire * 1.15, 0.15);
    this.channels.fire.gain.linearRampToValueAtTime(this.fire, now + 1.5);
  }

  play(sound: Sound) {
    if (!this.enabled) return;
    const pending = this.buffers.get(sound);
    if (!pending) return;
    void pending.then((buffer) => {
      if (!this.enabled || this.disposed) return;
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      const envelope = this.context.createGain();
      const now = this.context.currentTime;
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(1, now + 0.005);
      envelope.gain.setValueAtTime(1, now + Math.max(0.005, buffer.duration - 0.02));
      envelope.gain.linearRampToValueAtTime(0, now + buffer.duration);
      source.connect(envelope).connect(this.sfx);
      source.onended = () => { source.disconnect(); envelope.disconnect(); };
      source.start();
    }).catch(() => {});
  }

  dispose() {
    this.disposed = true;
    this.enabled = false;
    clearInterval(this.timer);
    setAudioSession("auto");
    void this.context.close();
  }
}
