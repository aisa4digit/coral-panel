// Main-process side of the interface language. The text table lives in ui/i18n.mjs and is shared with the screen.
const { translate } = require('../ui/i18n.mjs');

let language = 'en';
exports.setLanguage = value => { language = value === 'tr' ? 'tr' : 'en'; };
exports.t = (text, vars) => translate(language, text, vars);
