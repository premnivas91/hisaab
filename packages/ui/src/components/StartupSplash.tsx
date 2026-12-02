import React, { useEffect, useRef } from 'react';
import { Animated, Image, Platform, StyleSheet, Text, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';

const icon = require('../../assets/hisaab-icon.jpg');

function hideNativeSplash() {
  if (Platform.OS === 'web') return;
  SplashScreen.hideAsync().catch(() => undefined);
}

function LoadingDots() {
  const first = useRef(new Animated.Value(0.25)).current;
  const second = useRef(new Animated.Value(0.25)).current;
  const third = useRef(new Animated.Value(0.25)).current;

  useEffect(() => {
    const pulse = (value: Animated.Value) =>
      Animated.sequence([
        Animated.timing(value, { toValue: 1, duration: 280, useNativeDriver: true }),
        Animated.timing(value, { toValue: 0.25, duration: 280, useNativeDriver: true }),
      ]);

    const animation = Animated.loop(
      Animated.sequence([pulse(first), pulse(second), pulse(third)])
    );
    animation.start();
    return () => animation.stop();
  }, [first, second, third]);

  return (
    <View style={styles.dots}>
      <Animated.View style={[styles.dot, { opacity: first }]} />
      <Animated.View style={[styles.dot, { opacity: second }]} />
      <Animated.View style={[styles.dot, { opacity: third }]} />
    </View>
  );
}

export function StartupSplash() {
  return (
    <View style={styles.root} onLayout={hideNativeSplash} accessibilityLabel="Hisaab is loading">
      <View style={styles.center}>
        <Image source={icon} style={styles.icon} resizeMode="contain" accessibilityLabel="Hisaab" />
        <Text style={styles.brand}>Hisaab</Text>
        <Text style={styles.tagline}>Simple accounts for your store.</Text>
        <Text style={styles.loading}>Loading</Text>
        <LoadingDots />
      </View>
      <Text style={styles.powered}>Powered by Hitasoft Technology Solutions Pvt Ltd</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    width: 96,
    height: 96,
    borderRadius: 22,
  },
  brand: {
    marginTop: 18,
    fontSize: 32,
    fontWeight: '700',
    color: '#A40010',
  },
  tagline: {
    marginTop: 6,
    fontSize: 16,
    color: '#3F3F46',
    textAlign: 'center',
  },
  loading: {
    marginTop: 28,
    fontSize: 14,
    fontWeight: '600',
    color: '#A40010',
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    height: 12,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginHorizontal: 5,
    backgroundColor: '#A40010',
  },
  powered: {
    position: 'absolute',
    bottom: 36,
    left: 24,
    right: 24,
    textAlign: 'center',
    fontSize: 12,
    color: '#52525B',
  },
});
