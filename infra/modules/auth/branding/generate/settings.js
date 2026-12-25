// Writes the site's values over infra/modules/auth/branding.json in place. That file
// started as Cognito's full default settings (describe-managed-login-branding
// with --return-merged-resources); set() throws on a key it doesn't already
// have, so a typo can't add a setting Cognito would reject.
const fs = require('fs');
const path = require('path');
const dest = path.join(__dirname, '..', '..', 'branding.json');
const s = JSON.parse(fs.readFileSync(dest, 'utf8'));

function set(key, value) {
  const keys = key.split('.');
  let o = s;
  for (const k of keys.slice(0, -1)) {
    if (!(k in o)) throw new Error('missing key ' + k + ' in ' + key);
    o = o[k];
  }
  const last = keys[keys.length - 1];
  if (!(last in o)) throw new Error('missing key ' + last + ' in ' + key);
  o[last] = value;
}

// web/app/globals.css, with an alpha: Cognito takes eight digits.
const paper = 'ffffffff', ink = '0a0a0fff', red = 'ff4326ff', yellow = 'ffc400ff', pale = 'dde1ffff';
const redText = 'd91e00ff', redDeep = 'c21a00ff';
const clear = 'ffffff00';

// The page: the light from the door runs on behind the header.
set('components.pageBackground.lightMode.color', paper);
for (const part of ['pageHeader', 'pageFooter']) {
  set(`components.${part}.lightMode.background.color`, clear);
  set(`components.${part}.lightMode.borderColor`, clear);
}

// The form: a white card with an ink edge, by day and by night.
set('components.form.lightMode.backgroundColor', paper);
set('components.form.lightMode.borderColor', ink);
set('components.pageText.lightMode.headingColor', ink);
set('components.pageText.lightMode.bodyColor', ink);
set('components.pageText.lightMode.descriptionColor', ink);
set('components.alert.lightMode.error.backgroundColor', paper);
set('components.alert.lightMode.error.borderColor', redDeep);

set('components.primaryButton.lightMode.defaults.backgroundColor', red);
set('components.primaryButton.lightMode.defaults.textColor', ink);
for (const state of ['hover', 'active']) {
  set(`components.primaryButton.lightMode.${state}.backgroundColor`, yellow);
  set(`components.primaryButton.lightMode.${state}.textColor`, ink);
}
for (const button of ['components.secondaryButton', 'components.idpButton.standard']) {
  for (const state of ['defaults', 'hover', 'active']) {
    set(`${button}.lightMode.${state}.backgroundColor`, state === 'defaults' ? paper : yellow);
    set(`${button}.lightMode.${state}.borderColor`, ink);
    set(`${button}.lightMode.${state}.textColor`, ink);
  }
}

set('componentClasses.input.lightMode.defaults.backgroundColor', paper);
// Lighter than the ink ring around the field in use.
set('componentClasses.input.lightMode.defaults.borderColor', '0a0a0f99');
// The site's placeholder: ink at 80% on paper.
set('componentClasses.input.lightMode.placeholderColor', '3b3b3fff');
set('componentClasses.inputDescription.lightMode.textColor', ink);
set('componentClasses.inputLabel.lightMode.textColor', ink);
set('componentClasses.focusState.lightMode.borderColor', ink);
set('componentClasses.link.lightMode.defaults.textColor', ink);
set('componentClasses.link.lightMode.hover.textColor', redText);
set('componentClasses.divider.lightMode.borderColor', ink);
set('componentClasses.optionControls.lightMode.defaults.backgroundColor', paper);
set('componentClasses.optionControls.lightMode.defaults.borderColor', ink);
set('componentClasses.optionControls.lightMode.selected.backgroundColor', ink);
set('componentClasses.optionControls.lightMode.selected.foregroundColor', paper);
set('componentClasses.dropDown.lightMode.hover.itemBackgroundColor', yellow);
set('componentClasses.dropDown.lightMode.hover.itemBorderColor', ink);
set('componentClasses.dropDown.lightMode.hover.itemTextColor', ink);
set('componentClasses.dropDown.lightMode.match.itemBackgroundColor', yellow);
set('componentClasses.dropDown.lightMode.match.itemTextColor', ink);
set('componentClasses.statusIndicator.lightMode.error.backgroundColor', paper);
set('componentClasses.statusIndicator.lightMode.error.borderColor', redDeep);
set('componentClasses.statusIndicator.lightMode.error.indicatorColor', redDeep);

// Everything sits on the white card, so night takes the day's colours. Only the page
// around the card differs. Cognito leaves a night colour that equals the day's out of its
// stylesheet, and its own dark default shows instead (#785), so each is one step of blue away.
const nudge = (hex) => {
  const blue = parseInt(hex.slice(4, 6), 16);
  return hex.slice(0, 4) + (blue ? blue - 1 : 1).toString(16).padStart(2, '0') + hex.slice(6);
};
(function nightLikeDay(o) {
  if (o === null || typeof o !== 'object') return;
  if (o.lightMode && o.darkMode) {
    o.darkMode = JSON.parse(JSON.stringify(o.lightMode), (_, v) => (/^[0-9a-f]{8}$/i.test(v) ? nudge(v) : v));
  }
  Object.values(o).forEach(nightLikeDay);
})(s);
set('components.pageBackground.darkMode.color', pale);

set('componentClasses.buttons.borderRadius', 6);
set('componentClasses.input.borderRadius', 6);
set('componentClasses.dropDown.borderRadius', 6);
set('components.form.borderRadius', 8);
set('components.alert.borderRadius', 6);

set('categories.global.colorSchemeMode', 'DYNAMIC');
set('categories.global.pageHeader.enabled', true);
set('categories.form.location.horizontal', 'START');
set('components.pageHeader.logo.enabled', true);
set('components.form.logo.enabled', true);
set('components.form.logo.location', 'START');
set('components.form.logo.formInclusion', 'IN');
set('components.favicon.enabledTypes', ['SVG']);

fs.writeFileSync(dest, JSON.stringify(s, null, 2) + '\n');
