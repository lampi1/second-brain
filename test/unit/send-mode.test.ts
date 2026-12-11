// Fast stays on, Plan is one-shot (lib/send-mode.ts, ADR 0382 Group Q point 6): Fast survives a send, a chat switch
// (a fresh input reads the setting) and a restart (the setting is in the storage); Plan resets after a send.
import { describe, expect, it } from 'vitest';
import { FAST_KEY, afterSend, readFast, startMode, toggleMode, writeFast } from '../../src/renderer/lib/send-mode';

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, m }; };

describe('Fast stays on until the user turns it off', () => {
  it('survives a send', () => {
    const on = toggleMode(startMode(false, null), 'fast');
    expect(on).toEqual({ mode: 'fast', fast: true });
    expect(afterSend(on)).toEqual({ mode: 'fast', fast: true });
    expect(afterSend(afterSend(on))).toEqual({ mode: 'fast', fast: true });
  });
  it('survives a chat switch: another chat\'s fresh input starts with it', () => {
    const store = memory();
    writeFast(store, toggleMode(startMode(readFast(store), null), 'fast').fast);
    expect(startMode(readFast(store), undefined)).toEqual({ mode: 'fast', fast: true });
  });
  it('survives a restart: the setting is in the storage', () => {
    const store = memory();
    writeFast(store, true);
    expect(store.m.get(FAST_KEY)).toBe('1');
    const restarted = { getItem: store.getItem, setItem: store.setItem, removeItem: store.removeItem };
    expect(readFast(restarted)).toBe(true);
    expect(startMode(readFast(restarted), null).mode).toBe('fast');
  });
  it('turns off only when the user clicks it again, and is forgotten then', () => {
    const store = memory();
    const off = toggleMode({ mode: 'fast', fast: true }, 'fast');
    expect(off).toEqual({ mode: null, fast: false });
    writeFast(store, true); writeFast(store, off.fast);
    expect(store.m.has(FAST_KEY)).toBe(false);
    expect(startMode(readFast(store), null).mode).toBeNull();
  });
  it('an unreadable or missing storage is Fast off, never an error', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('denied'); } };
    expect(readFast(broken)).toBe(false);
    expect(() => writeFast(broken, true)).not.toThrow();
    expect(readFast(null)).toBe(false);
  });
});

describe('Plan is one-shot', () => {
  it('resets after a send', () => {
    const plan = toggleMode(startMode(false, null), 'plan');
    expect(plan).toEqual({ mode: 'plan', fast: false });
    expect(afterSend(plan)).toEqual({ mode: null, fast: false });
  });
  it('over Fast: the next message is a plan, then Fast comes back', () => {
    const plan = toggleMode({ mode: 'fast', fast: true }, 'plan');
    expect(plan).toEqual({ mode: 'plan', fast: true });
    expect(afterSend(plan)).toEqual({ mode: 'fast', fast: true });
    expect(toggleMode(plan, 'plan')).toEqual({ mode: 'fast', fast: true });
  });
  it('ticked and not sent yet, it is still there after a remount of that chat', () => {
    expect(startMode(false, 'plan')).toEqual({ mode: 'plan', fast: false });
    expect(startMode(true, 'plan')).toEqual({ mode: 'plan', fast: true });
  });
});
