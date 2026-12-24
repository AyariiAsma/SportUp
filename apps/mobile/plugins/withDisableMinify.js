const { withGradleProperties } = require('expo/config-plugins');

/**
 * Disables R8/ProGuard minification in Android release builds so native
 * modules (Reanimated, Worklets, Google Sign-In, Expo modules) are not stripped.
 */
module.exports = function withDisableMinify(config) {
  return withGradleProperties(config, (mod) => {
    mod.modResults = mod.modResults.filter(
      (item) =>
        !(
          item.type === 'property' &&
          (item.key === 'android.enableMinifyInReleaseBuilds' ||
            item.key === 'android.enableShrinkResourcesInReleaseBuilds')
        )
    );
    mod.modResults.push(
      {
        type: 'property',
        key: 'android.enableMinifyInReleaseBuilds',
        value: 'false',
      },
      {
        type: 'property',
        key: 'android.enableShrinkResourcesInReleaseBuilds',
        value: 'false',
      }
    );
    return mod;
  });
};
