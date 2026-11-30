const fs = require('fs');
const path = require('path');

const reanimatedAndroidDir = path.join(process.cwd(), 'node_modules', 'react-native-reanimated', 'android');
const cmakeListsPath = path.join(reanimatedAndroidDir, 'CMakeLists.txt');

let content = fs.readFileSync(cmakeListsPath, 'utf8');

const targetOld = 'set(COMMON_CPP_DIR "${CMAKE_SOURCE_DIR}/../Common/cpp")';
const targetNew = 'set(COMMON_CPP_DIR "${CMAKE_SOURCE_DIR}/src/main/cpp/CommonCpp")';

if (content.includes(targetOld)) {
  content = content.replace(targetOld, targetNew);
  fs.writeFileSync(cmakeListsPath, content, 'utf8');
  console.log('Patched COMMON_CPP_DIR in CMakeLists.txt!');
}

const src = path.join(process.cwd(), 'node_modules', 'react-native-reanimated', 'Common', 'cpp');
const dest = path.join(reanimatedAndroidDir, 'src', 'main', 'cpp', 'CommonCpp');
if (!fs.existsSync(dest)) {
  fs.cpSync(src, dest, { recursive: true });
  console.log('Copied Common/cpp to src/main/cpp/CommonCpp');
}
console.log('Patch complete!');
