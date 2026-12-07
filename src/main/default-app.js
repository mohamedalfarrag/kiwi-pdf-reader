'use strict';

// KIWI never changes the default PDF app by itself. Since Windows 10, apps
// cannot set file defaults silently: the person must choose in
// Settings > Apps > Default apps. We only open that page for them.
//
// The installer (build/installer.nsh) registers KIWI under
// "RegisteredApplications" with the name below, which lets Windows 11 open
// KIWI's own page in Default apps.
const { app, shell } = require('electron');

const REGISTERED_APP_NAME = 'KIWI PDF Reader';

async function openDefaultAppsSettings() {
  const name = encodeURIComponent(REGISTERED_APP_NAME);
  const targets = app.isPackaged
    ? [
        `ms-settings:defaultapps?registeredAppUser=${name}`,
        `ms-settings:defaultapps?registeredAppMachine=${name}`,
        'ms-settings:defaultapps',
      ]
    : ['ms-settings:defaultapps'];

  for (const url of targets) {
    try {
      await shell.openExternal(url);
      return true;
    } catch {
      // try the next, more general page
    }
  }
  return false;
}

module.exports = { openDefaultAppsSettings, REGISTERED_APP_NAME };
