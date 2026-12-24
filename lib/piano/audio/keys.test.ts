import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { input } from '../input/hub';
import { midi } from '../input/midi';
import { emitNoteOn } from '../input/bus';
import { piano } from './engine';
import { ownKeys } from './keys';

describe('a keyboard with no sound of its own', () => {
  const letGo = vi.fn();
  const send = (...bytes: number[]) => midi.handleBytes(new Uint8Array(bytes), performance.now(), 'silent');
  beforeEach(() => {
    letGo.mockClear();
    vi.spyOn(piano, 'press').mockImplementation((key) => () => letGo(key));
    vi.spyOn(piano, 'setPedal').mockImplementation(() => undefined);
  });
  afterEach(() => {
    ownKeys.on = false;
    send(0xb0, 123, 0);
    vi.restoreAllMocks();
  });

  it('is sounded by the iPad, key by key, with its pedal', () => {
    ownKeys.on = true;
    send(0x90, 60, 64);
    send(0x90, 64, 127);
    expect(vi.mocked(piano.press).mock.calls).toEqual([[60, 64 / 127], [64, 1]]);
    expect(letGo).not.toHaveBeenCalled();
    send(0x80, 60, 0);
    expect(letGo.mock.calls).toEqual([[60]]);
    send(0xb0, 64, 127);
    send(0xb0, 64, 0);
    expect(vi.mocked(piano.setPedal).mock.calls).toEqual([[true], [false]]);
  });

  it('leaves the keys that turn pages silent, and those of the screen to the screen', () => {
    ownKeys.on = true;
    send(0x90, input.highKey, 80);
    send(0x80, input.highKey, 0);
    emitNoteOn(60, 0.7, 0, 'touch');
    expect(piano.press).not.toHaveBeenCalled();
  });

  it('is silent again once it is switched off, with nothing left ringing', () => {
    send(0x90, 62, 80);
    send(0x80, 62, 0);
    expect(piano.press).not.toHaveBeenCalled();
    ownKeys.on = true;
    ownKeys.on = true;
    send(0x90, 60, 80);
    expect(piano.press).toHaveBeenCalledTimes(1);
    ownKeys.on = false;
    expect(letGo.mock.calls).toEqual([[60]]);
    send(0x90, 67, 80);
    expect(piano.press).toHaveBeenCalledTimes(1);
  });
});
