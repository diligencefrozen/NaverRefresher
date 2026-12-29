const DEFAULTS = Object.freeze({
  google: false, googleConsent: false, nrDark: false,
  homeLayout: true, news: true, ads: true, shopping: true, feed: true, widget: true,
  customEnabled: true, customCss: '', customSearchCss: '',
  customCafeCss: '', customNewsCss: '', customCommonCss: ''
});
// Keep existing storage keys so content scripts and saved preferences remain compatible.
const CLEAN_KEYS = Object.freeze(['homeLayout','news','ads','shopping','feed','widget']);
// Google preferences and consent stay on this profile.
const BACKUP_KEYS = Object.freeze([...CLEAN_KEYS,'nrDark','customEnabled','customCss','customSearchCss',
  'customCafeCss','customNewsCss','customCommonCss','nrCafe','nrNews','nrBlog','nrPlace','nrChzzk']);

// A legacy preference alone does not authorize sending a query.
function googleEnabled(settings) {
  return settings.google === true && settings.googleConsent === true;
}
