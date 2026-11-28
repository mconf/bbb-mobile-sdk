import type { MockHostController } from '../../src/testing/index.js';
import type { HostHarness } from './suite.js';

// The harness members for the hooks that only read data, on the mock host, which returns
// what a test sets.
export const mockReadMembers = (controller: MockHostController): Pick<
  HostHarness, 'setMeetingUsers' | 'setAppLanguage' | 'setJoinSettings' | 'subscriptionTotal'
> => ({
  setMeetingUsers: (users) => controller.setUsersBasicInfo({ loading: false, data: { user: users } }),
  setAppLanguage: (language) => controller.setLocale(language),
  setJoinSettings: (settings) => controller.setPluginSettings({ loading: false, data: settings }),
  subscriptionTotal: () => controller.subscriptions.length,
});
