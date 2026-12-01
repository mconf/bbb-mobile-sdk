import { AccessibilityInfo } from 'react-native';
import i18n from '../utils/locales/i18n';
import { errorInfo } from './log';
import { appNoticeStateFrom, createPluginNoticesState, spokenNotice } from './notices';

// The plugins' notices for one App instance (see notices.ts). Built before the plugin
// hosts, so a notice raised in create() waits for the activation.
export const createAppNotices = (instance, log) => createPluginNoticesState(log, {
  getActivation: () => instance.pluginActivation?.get(),
  // `queue` keeps iOS from cutting off what VoiceOver is reading; Android ignores it.
  announce: (notice) => {
    const spoken = spokenNotice(notice, (key) => i18n.t(key));
    AccessibilityInfo.announceForAccessibilityWithOptions(spoken, { queue: true });
  },
});

// Feeds the notices the app's notification bar state, the session and the activation.
// Redux and the activation call their listeners from inside the app's own calls, so a
// throw here is logged instead. Returns the function that stops the feed.
export const connectAppNotices = (instance, notices, log) => {
  const guarded = (run) => () => {
    try {
      run();
    } catch (error) {
      log(
        'error',
        { logCode: 'plugin_host_notice_failed', extraInfo: errorInfo(error) },
        'A plugin notice failed'
      );
    }
  };
  const feed = guarded(() => notices.setAppState(appNoticeStateFrom(instance.store.getState())));
  feed();
  const stopStore = instance.store.subscribe(feed);
  const stopActivation = instance.pluginActivation.subscribe(guarded(() => notices.refresh()));
  return () => {
    stopStore();
    stopActivation();
  };
};
