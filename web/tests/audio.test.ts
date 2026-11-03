import { afterEach, expect, it, vi } from "vitest";
import { CampAudio, FIRE_VOLUME } from "@/lib/audio";
import { timeOfDay } from "@/lib/timeOfDay";

const sources: { loop: boolean; loopStart: number; loopEnd: number }[] = [];
const gain = () => ({ gain: { value: 0, cancelScheduledValues: vi.fn(), linearRampToValueAtTime: vi.fn(), setValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() });
class Context {
  currentTime = 0;
  destination = {};
  createGain = gain;
  resume = vi.fn().mockResolvedValue(undefined);
  close = vi.fn().mockResolvedValue(undefined);
  decodeAudioData = vi.fn().mockResolvedValue({ duration: 10 });
  createBufferSource() {
    const source = { loop: false, loopStart: 0, loopEnd: 0, buffer: null, connect: vi.fn(), start: vi.fn() };
    sources.push(source);
    return source;
  }
}
afterEach(() => { vi.unstubAllGlobals(); sources.length = 0; });
it("オフでは取得せず、オンで効果音と必要な環境音だけ取得し、ループ端を内側にする", async () => {
  vi.stubGlobal("AudioContext", Context);
  const fetcher = vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) });
  vi.stubGlobal("fetch", fetcher);
  const audio = new CampAudio();
  try {
    audio.update(false, 0.6, 0.8, "ember", timeOfDay(12, 0));
    expect(fetcher).not.toHaveBeenCalled();
    await audio.enable();
    audio.update(true, 0.6, 0.8, "normal", timeOfDay(12, 0));
    await vi.waitFor(() => expect(sources).toHaveLength(2));
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(expect.arrayContaining(["/audio/fire.m4a", "/audio/birds.m4a", "/audio/start.m4a", "/audio/check.m4a", "/audio/stick.m4a", "/audio/steps.m4a", "/audio/wood.m4a"]));
    expect(fetcher).not.toHaveBeenCalledWith("/audio/owl.m4a");
    for (const source of sources) expect(source).toMatchObject({ loop: true, loopStart: 0.05, loopEnd: 9.95 });
    audio.update(true, 0.6, 0.8, "strong", timeOfDay(21, 0));
    await vi.waitFor(() => expect(sources).toHaveLength(3));
    expect(fetcher).toHaveBeenCalledWith("/audio/owl.m4a");
    expect(FIRE_VOLUME).toEqual({ ember: 0.3, weak: 0.5, normal: 0.75, strong: 1 });
  } finally { audio.dispose(); }
});
