import React from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';

const launch = require('../../assets/launch-screen.jpg');

export function StartupSplash() {
  const { width, height } = useWindowDimensions();

  return (
    <View style={styles.root}>
      <Image
        source={launch}
        style={{ width, height }}
        resizeMode="contain"
        accessibilityLabel="Hisaab. Simple accounts for your store."
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
