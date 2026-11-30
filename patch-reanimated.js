const fs = require('fs');
const path = require('path');

const reanimatedAndroidDir = path.join(process.cwd(), 'node_modules', 'react-native-reanimated', 'android');
const cmakeListsPath = path.join(reanimatedAndroidDir, 'CMakeLists.txt');

let content = fs.readFileSync(cmakeListsPath, 'utf8');

const targetOld = 'set(NATIVEVIEW_DIR "${CMAKE_SOURCE_DIR}/../Common/NativeView")';
const targetNew = 'set(NATIVEVIEW_DIR "${CMAKE_SOURCE_DIR}/src/main/cpp/NativeView")';

if (content.includes(targetOld)) {
  content = content.replace(targetOld, targetNew);
  fs.writeFileSync(cmakeListsPath, content, 'utf8');
  console.log('Updated CMakeLists.txt successfully!');

  const src = path.join(process.cwd(), 'node_modules', 'react-native-reanimated', 'Common', 'NativeView');
  const dest = path.join(reanimatedAndroidDir, 'src', 'main', 'cpp', 'NativeView');
  fs.cpSync(src, dest, { recursive: true });
  console.log('Copied NativeView into src/main/cpp/NativeView');
} else {
  console.log('Target string already patched or not found');
}
