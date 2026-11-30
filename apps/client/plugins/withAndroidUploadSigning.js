const { withAppBuildGradle } = require('@expo/config-plugins');

const MARKER = '// HISAAB_UPLOAD_SIGNING_GUARD';

module.exports = function withAndroidUploadSigning(config) {
  return withAppBuildGradle(config, (config) => {
    if (config.modResults.language !== 'groovy') return config;
    let source = config.modResults.contents;
    if (source.includes(MARKER)) return config;

    source = source.replace(
      'def projectRoot = rootDir.getAbsoluteFile().getParentFile().getAbsolutePath()',
      `def projectRoot = rootDir.getAbsoluteFile().getParentFile().getAbsolutePath()

${MARKER}
def uploadStoreFile = System.getenv('HISAAB_UPLOAD_STORE_FILE') ?: findProperty('MYAPP_UPLOAD_STORE_FILE')
def uploadStorePassword = System.getenv('HISAAB_UPLOAD_STORE_PASSWORD') ?: findProperty('MYAPP_UPLOAD_STORE_PASSWORD')
def uploadKeyAlias = System.getenv('HISAAB_UPLOAD_KEY_ALIAS') ?: findProperty('MYAPP_UPLOAD_KEY_ALIAS')
def uploadKeyPassword = System.getenv('HISAAB_UPLOAD_KEY_PASSWORD') ?: findProperty('MYAPP_UPLOAD_KEY_PASSWORD')
def hasUploadSigning = [uploadStoreFile, uploadStorePassword, uploadKeyAlias, uploadKeyPassword].every { it }
`
    );

    source = source.replace(
      '    signingConfigs {\n',
      `    signingConfigs {
        if (hasUploadSigning) {
            upload {
                storeFile file(uploadStoreFile)
                storePassword uploadStorePassword
                keyAlias uploadKeyAlias
                keyPassword uploadKeyPassword
            }
        }
`
    );

    source = source.replace(
      '            signingConfig signingConfigs.debug\n            def enableShrinkResources',
      `            if (hasUploadSigning) {
                signingConfig signingConfigs.upload
            } else {
                signingConfig signingConfigs.debug
            }
            def enableShrinkResources`
    );

    source += `

gradle.taskGraph.whenReady { taskGraph ->
    def releaseTaskRequested = taskGraph.allTasks.any { task ->
        task.name.toLowerCase().contains('release') && (task.name.startsWith('assemble') || task.name.startsWith('bundle'))
    }
    if (releaseTaskRequested && !hasUploadSigning) {
        throw new GradleException('Release builds require HISAAB_UPLOAD_* signing credentials or MYAPP_UPLOAD_* Gradle properties; debug signing is not allowed.')
    }
}
`;

    config.modResults.contents = source;
    return config;
  });
};
