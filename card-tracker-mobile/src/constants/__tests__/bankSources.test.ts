import { BANK_NAMES_TEXT, BANK_SOURCES, MESSAGING_APPS, MESSAGING_APPS_TEXT, unverifiedValues } from '../bankSenders';
import { formatSources, formatSourcesA11y, orderSources, sourceLabel, sourceSpoken } from '../sources';

describe('bank sources (AC4)', () => {
  it('lists the five banks and both Messages apps by display name', () => {
    expect(BANK_SOURCES.map((b) => b.id)).toEqual(['bdo', 'bpi', 'metrobank', 'security-bank', 'unionbank']);
    expect(BANK_NAMES_TEXT).toBe('BDO, BPI, Metrobank, Security Bank and UnionBank');
    expect(MESSAGING_APPS_TEXT).toBe('Google Messages and Samsung Messages');
    for (const bank of BANK_SOURCES) {
      expect(bank.appPackages.length).toBeGreaterThan(0);
      expect(bank.smsSenders.length).toBeGreaterThan(0);
    }
  });

  // The filter itself is native (IntakeFilter.kt) and tested on the JVM (IntakeFilterTest.kt),
  // on this same file. Here: the file's data can't make it ambiguous.
  it('gives every package and sender to one bank only', () => {
    const packages = [...MESSAGING_APPS.map((a) => a.package), ...BANK_SOURCES.flatMap((b) => b.appPackages.map((p) => p.package))];
    expect(new Set(packages).size).toBe(packages.length);
    const key = (sender: string) => sender.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const senders = BANK_SOURCES.flatMap((b) => b.smsSenders.map((s) => key(s.sender)));
    expect(new Set(senders).size).toBe(senders.length);
    for (const sender of senders) {
      expect(sender.length).toBeGreaterThan(0);
      expect(sender.length).toBeLessThanOrEqual(40);
    }
  });

  it('lists the values still to confirm before release', () => {
    expect(unverifiedValues()).toContain('package com.samsung.android.messaging');
    expect(unverifiedValues().some((v) => v.startsWith('BDO sender '))).toBe(true);
  });
});

describe('charge sources (AC17)', () => {
  it('labels SMS first, in a fixed order, without repeats', () => {
    expect(sourceLabel('sms-notification')).toBe('From SMS');
    expect(orderSources(['pasted-text', 'sms-notification', 'pasted-text'])).toEqual(['sms-notification', 'pasted-text']);
    expect(formatSources(['shared-text', 'sms-notification'])).toBe('From SMS · Shared text');
  });

  it('speaks SMS so a screen reader spells it, after "from"', () => {
    expect(sourceSpoken('sms-notification')).toBe('SMS');
    expect(formatSourcesA11y(['shared-text', 'sms-notification'])).toBe('SMS and shared text');
    expect(formatSourcesA11y(['pasted-text', 'shared-text', 'sms-notification'])).toBe('SMS, shared text and pasted text');
  });
});
