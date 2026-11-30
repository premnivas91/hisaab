import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { APP_CONFIG } from '@hisaab/config';

const SPLASH_MS = 4000;

const BEATS = [
  { at: 0, kicker: 'Customer', line: 'Purchases ₹80 chips' },
  { at: 800, kicker: 'Seller', line: 'Records the transaction' },
  { at: 1600, kicker: 'Notification', line: 'Customer receives a Hisaab alert' },
  { at: 2600, kicker: APP_CONFIG.name, line: APP_CONFIG.tagline },
] as const;

export function StartupSplash() {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      const next = Math.min(Date.now() - started, SPLASH_MS);
      setElapsed(next);
      if (next >= SPLASH_MS) clearInterval(timer);
    }, 50);
    return () => clearInterval(timer);
  }, []);

  const beat = [...BEATS].reverse().find((item) => elapsed >= item.at) ?? BEATS[0];
  const branding = elapsed >= 2600;

  return (
    <View style={styles.root}>
      <Text style={styles.kicker}>{beat.kicker}</Text>
      <Text style={styles.line}>{beat.line}</Text>
      {branding ? <Text style={styles.mark}>₹</Text> : null}
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(elapsed / SPLASH_MS) * 100}%` }]} />
      </View>
    </View>
  );
}

export const STARTUP_SPLASH_MS = SPLASH_MS;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#A50211',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  kicker: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  line: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '800',
    textAlign: 'center',
  },
  mark: {
    marginTop: 18,
    color: '#FFFFFF',
    fontSize: 42,
    fontWeight: '800',
  },
  track: {
    position: 'absolute',
    left: 28,
    right: 28,
    bottom: 48,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    backgroundColor: '#FFFFFF',
  },
});
