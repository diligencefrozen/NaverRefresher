const DEFAULTS = Object.freeze({google: true, homeLayout: true, news: true, ads: true, shopping: true, feed: true, widget: true, customEnabled: true, customCss: '', customSearchCss: ''});
// Keep existing storage keys so content scripts and saved preferences remain compatible.
const CLEAN_KEYS = Object.freeze(['homeLayout','news','ads','shopping','feed','widget']);
